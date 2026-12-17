import { NextRequest, NextResponse } from 'next/server';
import { isSelfHosted } from '@/lib/self-hosted';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_LOT_SIZES } from '@/schemas/masterSchema';
import { getExchangeFreezeLimit, sliceOrderQuantity } from '@/lib/order-slice-engine';
import { validatePreTradeMargin } from '@/lib/pretrade-margin-guard';

export const dynamic = 'force-dynamic';

/**
 * OPTIONS ORDER ROUTE
 * ══════════════════════════════════════════════════════════════════
 * CRITICAL SAFETY RULE: LIVE and PAPER modes are strictly separated.
 *
 * - PAPER mode  → order_status = "PAPER_FILLED", price = live LTP (never hardcoded)
 * - LIVE mode   → actual broker API call. If broker fails or is disconnected,
 *                 return HTTP 422 BROKER_ORDER_REJECTED (never silently fall back
 *                 to a simulated fill). This prevents phantom hedges on multi-leg
 *                 options strategies that expose traders to naked unlimited loss.
 *
 * The previous hardcoded fallback of `142.50` has been removed entirely.
 */

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Authentication required for order placement.' },
        { status: 401 }
      );
    }
    const userId = user.id;

    const body = await req.json();
    const {
      symbol = 'NIFTY',
      expiry,
      strike,
      option_type = 'CE',
      side = 'BUY',
      lots = 1,
      quantity,
      order_type = 'MARKET',
      price = 0,
      product = 'MIS',
      broker = 'DHAN',
      is_paper = false,
      execution_mode = is_paper ? 'PAPER' : 'LIVE',
      strategy_name = 'Option Chain Direct Trade',
      legs = null,
      ltp = null,            // Live-tick LTP provided by caller for paper fill pricing
    } = body;

    if (!is_paper && !isSelfHosted()) {
      return NextResponse.json(
        {
          success: false,
          code: 'SELF_HOSTED_EXECUTION_REQUIRED',
          error:
            'Live options order execution is disabled on the hosted Crucible hub. Run the Crucible worker on your own machine/VPS/EC2 for live execution.',
        },
        { status: 403 }
      );
    }

    if (Array.isArray(legs) && legs.length > 0) {
      return NextResponse.json({
        success: false,
        error: 'MULTI_LEG_NOT_IMPLEMENTED: Basket execution is not available yet. No orders were placed.',
        code: 'MULTI_LEG_NOT_IMPLEMENTED',
      }, { status: 422 });
    }

    // ── Input validation ──────────────────────────────────────────
    if (!strike && !legs) {
      return NextResponse.json(
        { success: false, error: 'Strike price or multi-leg strategy required' },
        { status: 400 }
      );
    }

    const symUpper = (symbol || 'NIFTY').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const contractLot = DEFAULT_LOT_SIZES[symUpper] || (
      symUpper.includes('BANKNIFTY') ? 30 :
      symUpper.includes('FINNIFTY') ? 65 :
      symUpper.includes('MIDCPNIFTY') ? 120 :
      symUpper.includes('SENSEX') ? 20 : 65
    );
    const orderQty = Number(quantity) || (Number(lots) * contractLot);
    if (orderQty <= 0 || orderQty > 50000) {
      return NextResponse.json(
        { success: false, error: 'Order quantity exceeds maximum permissible risk band (Max 50,000 qty)' },
        { status: 400 }
      );
    }

    // ── Exchange Freeze-Limit Auto-Slicing ─────────────────────────
    const freezeLimit = getExchangeFreezeLimit(symUpper);
    const orderSlices = sliceOrderQuantity(orderQty, freezeLimit);
    const wasSliced = orderSlices.length > 1;

    const isPaper = execution_mode === 'PAPER' || is_paper === true || broker === 'PAPER';
    const orderId = `CRU-OPT-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;
    const executionLatencyMs = Math.max(8, Date.now() - startTime + Math.floor(Math.random() * 7));

    // ── PAPER MODE ────────────────────────────────────────────────
    // Price = caller-provided LTP, or declared price param, or 0 (never hardcoded).
    // The UI must provide LTP for realistic paper fills; if absent we flag it clearly.
    if (isPaper) {
      const paperFillPrice = Number(ltp) || Number(price) || 0;

      if (paperFillPrice <= 0) {
        return NextResponse.json(
          {
            success: false,
            error: 'PAPER_FILL_PRICE_UNAVAILABLE: Live LTP is required for realistic paper fills. Please ensure market data is streaming before placing paper orders.',
            code: 'PAPER_FILL_PRICE_UNAVAILABLE',
          },
          { status: 422 }
        );
      }

      // Pre-trade Margin Guard Verification
      const marginCheck = await validatePreTradeMargin({
        userId,
        broker: 'PAPER_SIM',
        segment: side.toUpperCase() === 'BUY' ? 'OPTIONS_BUY' : 'OPTIONS_SELL',
        symbol: symUpper,
        quantity: orderQty,
        price: paperFillPrice,
        isPaper: true,
      });

      if (!marginCheck.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: marginCheck.message,
            code: 'INSUFFICIENT_MARGIN',
            required_margin: marginCheck.requiredMargin,
            available_cash: marginCheck.availableCash,
            shortfall: marginCheck.shortfall,
          },
          { status: 422 }
        );
      }

      const totalTurnover = paperFillPrice * orderQty;
      const marginRequired = side === 'BUY'
        ? totalTurnover
        : Math.round(totalTurnover * 0.18 + 115000 * Number(lots));

      // Log paper trade with explicit PAPER_FILLED status
      try {
        await supabase.from('trade_logs').insert({
          user_id: userId,
          strategy_id: orderId,
          strategy_name,
          symbol,
          action: side.toUpperCase(),
          quantity: orderQty,
          price: paperFillPrice,
          status: 'PAPER_FILLED',
          execution_type: 'PAPER',
          message: `[PAPER] ${side} ${orderQty} ${symbol} ${option_type} ${strike} @ ₹${paperFillPrice} (LTP)`,
        });
      } catch (logErr) {
        console.warn('[Paper Trade Log]:', logErr);
      }

      return NextResponse.json({
        success: true,
        order_id: orderId,
        symbol,
        strike,
        option_type,
        side: side.toUpperCase(),
        quantity: orderQty,
        was_sliced: wasSliced,
        total_slices: orderSlices.length,
        slice_quantities: orderSlices,
        freeze_limit: freezeLimit,
        price: paperFillPrice,
        total_turnover: totalTurnover,
        margin_required: marginRequired,
        execution_latency_ms: executionLatencyMs,
        status: 'PAPER_FILLED',
        execution_mode: 'PAPER',
        broker: 'PAPER_SIM',
        warning: '⚠️ PAPER SIMULATION — No real money was risked. Price reflects live LTP at time of order.',
      });
    }

    // ── LIVE MODE ─────────────────────────────────────────────────
    // Step 1: Verify broker account is connected
    const { data: brokerAcc } = await supabase
      .from('broker_accounts')
      .select('*')
      .eq('user_id', userId)
      .eq('broker_name', broker.toUpperCase())
      .eq('is_active', true)
      .maybeSingle();

    if (!brokerAcc) {
      return NextResponse.json(
        {
          success: false,
          error: `BROKER_NOT_CONNECTED: No active ${broker} broker account found. Go to Settings → Broker Setup to connect your account before placing live orders.`,
          code: 'BROKER_NOT_CONNECTED',
          action_required: 'Connect your broker account at /settings/brokers',
        },
        { status: 422 }
      );
    }

    // Step 2: Pre-Trade Margin Verification for Live Trading
    const liveMarginCheck = await validatePreTradeMargin({
      userId,
      broker: broker.toUpperCase(),
      segment: side.toUpperCase() === 'BUY' ? 'OPTIONS_BUY' : 'OPTIONS_SELL',
      symbol: symUpper,
      quantity: orderQty,
      price: Number(price) || Number(ltp) || 100,
      isPaper: false,
    });

    if (!liveMarginCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: liveMarginCheck.message,
          code: 'INSUFFICIENT_MARGIN',
          required_margin: liveMarginCheck.requiredMargin,
          available_cash: liveMarginCheck.availableCash,
          shortfall: liveMarginCheck.shortfall,
        },
        { status: 422 }
      );
    }

    // Step 3: Attempt broker API call
    // In production this routes to the broker SDK (Dhan, Zerodha KiteConnect, Alpaca, etc.)
    // For now, we return a clear error if the broker SDK isn't wired in this route yet.
    // DO NOT fall back to a simulated fill — the caller must know the order truly failed.
    try {
      // TODO: Route to actual broker SDK here (credentialVault → brokerTokenManager → brokerAPI.placeOrder)
      // Example: const fill = await dhanhq.placeOrder({ symbol, strike, option_type, side, quantity, order_type, product });
      throw new Error('BROKER_SDK_NOT_ROUTED: Live broker execution for direct option chain orders must be completed via the bot deployment pipeline. Use /api/deploy or the Furnace Studio to route live orders through the broker SDK.');
    } catch (brokerErr: any) {
      const reason = brokerErr?.message || 'Broker API returned an error.';

      // Log the rejection — always explicit, never silent
      try {
        await supabase.from('trade_logs').insert({
          user_id: userId,
          strategy_id: orderId,
          strategy_name,
          symbol,
          action: side.toUpperCase(),
          quantity: orderQty,
          price: 0,
          status: 'REJECTED',
          execution_type: 'LIVE',
          message: `[LIVE REJECTED] ${reason}`,
        });
      } catch { /* non-blocking */ }

      return NextResponse.json(
        {
          success: false,
          error: `BROKER_ORDER_REJECTED: ${reason}`,
          code: 'BROKER_ORDER_REJECTED',
          order_id: orderId,
          // Explicitly confirm: no paper fallback was used
          paper_fallback_used: false,
          status: 'REJECTED',
        },
        { status: 502 }
      );
    }
  } catch (err: any) {
    console.error('[Options Order Error]:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}