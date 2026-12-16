import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { isFounder } from '@/config/founder-config';
import { secureLog } from '@/lib/secure-logger';

export const dynamic = 'force-dynamic';

async function verifySuperAdmin(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return { isAuthorized: false, user: null };
    }

    const email = user.email?.toLowerCase() || '';

    // ONLY check against admin_users table and explicit founder config
    // user_metadata.role is NOT trusted for authorization
    if (isFounder(email)) {
      return { isAuthorized: true, user };
    }

    // Secondary check against admin_users table (service_role-managed)
    const { data: adminRecord } = await supabase
      .from('admin_users')
      .select('role, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (adminRecord && ['superadmin'].includes(adminRecord.role)) {
      return { isAuthorized: true, user };
    }

    return { isAuthorized: false, user };
  } catch (err) {
    console.error('[Admin Auth Check Error]:', err);
    return { isAuthorized: false, user: null };
  }
}

// GET /api/admin/payments — Fetch all pending & settled UTR transactions
export async function GET(req: NextRequest) {
  const { isAuthorized, user } = await verifySuperAdmin(req);
  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'Unauthorized. Superadmin credentials required to access banking reconciliation ledger.' },
      { status: 403 }
    );
  }

  try {
    const serviceClient = createServiceClient();

    const { data: payments } = await serviceClient
      .from('payment_ledger')
      .select('id, user_id, payment_id, utr_number, license_key, plan_key, amount_inr, settlement_status, created_at, updated_at, settled_at')
      .order('created_at', { ascending: false })
      .limit(100);

    const userIds = [...new Set((payments || []).map((p: any) => p.user_id))];
    const subscriptions = userIds.length > 0
      ? (await serviceClient
          .from('subscriptions')
          .select('user_id, strategy_id, status, execution_mode, updated_at')
          .in('user_id', userIds))
          .data || []
      : [];

    const subMap = new Map<string, any[]>();
    for (const s of subscriptions) {
      const existing = subMap.get(s.user_id) || [];
      existing.push(s);
      subMap.set(s.user_id, existing);
    }

    const enriched = (payments || []).map((p: any) => ({
      ...p,
      subscription: subMap.get(p.user_id) || [],
    }));

    return NextResponse.json({ success: true, data: enriched, admin: user?.email });
  } catch (err: any) {
    console.error('[Admin Payments GET Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}

// POST /api/admin/payments — Approve (SETTLE) or Revoke (BAN) a payment
export async function POST(req: NextRequest) {
  const { isAuthorized, user: adminUser } = await verifySuperAdmin(req);
  if (!isAuthorized) {
    return NextResponse.json(
      { error: 'Unauthorized. Superadmin privileges required.' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { payment_ledger_id, user_id, action, utr_number } = body;

    if (!action || !['CONFIRM', 'REVOKE'].includes(action)) {
      return NextResponse.json(
        { error: 'Invalid action. Expected "CONFIRM" or "REVOKE".' },
        { status: 400 }
      );
    }

    const serviceClient = createServiceClient();
    const nowIso = new Date().toISOString();

    if (action === 'CONFIRM') {
      // 1. Mark payment_ledger as confirmed
      if (payment_ledger_id) {
        await serviceClient
          .from('payment_ledger')
          .update({
            settlement_status: 'confirmed',
            settled_at: nowIso,
            admin_user_id: adminUser?.id,
            updated_at: nowIso,
          })
          .eq('id', payment_ledger_id);
      }

      // 2. Fetch the payment ledger row to get plan_key and license_key
      const { data: ledgerRow } = payment_ledger_id
        ? await serviceClient
            .from('payment_ledger')
            .select('*')
            .eq('id', payment_ledger_id)
            .single()
        : { data: null };

      const planKey = ledgerRow?.plan_key || 'pro';
      const licenseKey = ledgerRow?.license_key || `CRUCIBLE-${planKey.toUpperCase()}-CONFIRMED`;

      // 3. Upsert subscription as active (service_role only)
      if (user_id) {
        await serviceClient
          .from('subscriptions')
          .upsert({
            user_id,
            strategy_id: `plan_${planKey}`,
            status: 'active',
            execution_mode: 'LIVE_AUTO',
            multiplier: 1.0,
            updated_at: nowIso,
          }, { onConflict: 'user_id,strategy_id' });

        // 4. Sync auth metadata for display only (NOT for authorization)
        try {
          await serviceClient.auth.admin.updateUserById(user_id, {
            user_metadata: {
              tier: planKey,
              license_key: licenseKey,
              tier_updated_at: nowIso,
            },
          });
        } catch (adminAuthErr) {
          console.warn('[Admin Confirm Auth Notice]:', adminAuthErr);
        }
      }

      // 5. Record deployment license if not already present
      if (ledgerRow?.payment_id) {
        const { data: existingDep } = await serviceClient
          .from('deployments')
          .select('id')
          .eq('payment_id', ledgerRow.payment_id)
          .maybeSingle();

        if (!existingDep) {
          await serviceClient
            .from('deployments')
            .insert({
              user_id: user_id || ledgerRow.user_id,
              payment_id: ledgerRow.payment_id,
              license_key: licenseKey,
              status: 'ACTIVE',
            });
        }
      }

      return NextResponse.json({
        success: true,
        message: `Settlement confirmed for UTR ${utr_number || payment_ledger_id}. Account permanently activated.`,
        status: 'SETTLED',
        plan_key: planKey,
        license_key: licenseKey,
      });
    }

    if (action === 'REVOKE') {
      // 1. Mark payment_ledger as rejected
      if (payment_ledger_id) {
        await serviceClient
          .from('payment_ledger')
          .update({
            settlement_status: 'rejected',
            admin_user_id: adminUser?.id,
            updated_at: nowIso,
          })
          .eq('id', payment_ledger_id);
      }

      // 2. Downgrade subscription and revoke access
      if (user_id) {
        await serviceClient
          .from('subscriptions')
          .update({ status: 'inactive', updated_at: nowIso })
          .eq('user_id', user_id);

        // Reset auth metadata tier to starter
        try {
          await serviceClient.auth.admin.updateUserById(user_id, {
            user_metadata: { tier: 'starter', status: 'SUSPENDED' },
          });
        } catch (adminAuthErr) {
          console.warn('[Admin Revoke Auth Notice]:', adminAuthErr);
        }
      }

      return NextResponse.json({
        success: true,
        message: `Payment reference ${utr_number || payment_ledger_id} revoked. User access downgraded to Starter and execution suspended.`,
        status: 'REVOKED',
      });
    }
  } catch (err: any) {
    console.error('[Admin Payments POST Error]:', err);
    return NextResponse.json({ error: err.message || 'Action failed' }, { status: 500 });
  }
}