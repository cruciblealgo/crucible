'use client';

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Layers,
  Sparkles,
  TrendingUp,
  RotateCcw,
  Sliders,
  Table as TableIcon,
  LineChart,
  CheckSquare,
  Square,
  Plus,
  Minus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Calendar,
  DollarSign,
  ShieldAlert,
  Info,
  ArrowRight,
  Activity,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import {
  resolveOptionsPayoff,
  OptionsPayoffPayload,
  OptionLeg,
  getStandardLotSize,
  getStrikeStep,
  blackScholes,
  getUpcomingOptionExpiries,
  calculateDteFromExpiry,
  OptionExpiryItem,
  detectOptionStrategyName,
} from '@/lib/options-payoff-calculator';
import { calculateBlack76Price } from '@/lib/black-scholes';
import { generateExchangeOptionChain, OptionStrikeData } from '@/lib/angelone-market-data';

export interface OptionsPayoffChartProps {
  initialData?: OptionsPayoffPayload | any;
  strategy?: any;
  onStrategyUpdated?: (updatedStrategy: any) => void;
  className?: string;
  userId?: string;
}

export function OptionsPayoffChart({
  initialData,
  strategy,
  onStrategyUpdated,
  className = '',
  userId,
}: OptionsPayoffChartProps) {
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(userId || null);
  // Base raw resolution from strategy (Bug #4 Fix: Improved error state management)
  const [resolutionError, setResolutionError] = useState<string | null>(null);

  const rawSym = strategy?.market?.symbol || strategy?.symbol || strategy?.asset || initialData?.underlying_symbol || 'NIFTY50';
  const symbol = String(rawSym).toUpperCase().trim();
  const cleanSym = symbol.replace(/^(NSE:|BSE:|NFO:|BFO:)/i, '').trim();
  const isUs = cleanSym === 'SPY' || cleanSym === 'QQQ' || cleanSym === 'AAPL' || cleanSym === 'NVDA' || cleanSym.startsWith('US:');
  const currSym = isUs ? '$' : '₹';
  const standardLotSize = getStandardLotSize(cleanSym);

  // Available upcoming authentic option expiries
  const upcomingExpiries = useMemo(() => getUpcomingOptionExpiries(cleanSym), [cleanSym]);
  const [selectedExpiry, setSelectedExpiry] = useState<string>(() => {
    return initialData?.expiry_date || strategy?.expiry || strategy?.expiry_date || upcomingExpiries[0]?.expiryDate || '';
  });

  const defaultFallbackSpot = isUs ? 585 : (cleanSym.includes('BANK') ? 51900 : cleanSym.includes('SENSEX') ? 77100 : cleanSym.includes('FIN') ? 24200 : 23850);
  const initialResolvedSpot = Number(strategy?.underlying_spot || strategy?.spot_price) || defaultFallbackSpot;

  const baseData = useMemo(() => {
    try {
      setResolutionError(null);
      if (initialData?.payoff_curve && initialData?.legs) {
        return initialData as OptionsPayoffPayload;
      }
      return resolveOptionsPayoff(strategy, initialResolvedSpot, 0, 0, undefined, selectedExpiry);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to resolve payoff data';
      console.warn('[OptionsPayoffChart fallback]:', err);
      setResolutionError(errorMessage);
      return resolveOptionsPayoff(undefined, initialResolvedSpot, 0, 0, undefined, selectedExpiry);
    }
  }, [initialData, strategy, initialResolvedSpot, selectedExpiry]);

  // Sync selectedExpiry if symbol changes
  React.useEffect(() => {
    if (upcomingExpiries.length > 0 && !upcomingExpiries.some(e => e.expiryDate === selectedExpiry)) {
      setSelectedExpiry(upcomingExpiries[0]?.expiryDate || '');
    }
  }, [upcomingExpiries, selectedExpiry]);

  // Real-time dynamic live quote & option chain polling
  const [liveSpot, setLiveSpot] = useState<number | null>(null);
  const [liveChainData, setLiveChainData] = useState<any | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(false);

  // BUGFIX #1 & #10: Use useRef for stable dependencies to prevent infinite loops
  const resolvedUserIdRef = useRef(resolvedUserId);
  resolvedUserIdRef.current = resolvedUserId;
  
  // BUGFIX #10: Use separate state for option chain spot to avoid race condition
  const [chainSpot, setChainSpot] = useState<number | null>(null);
  
  // BUGFIX #10: Prefer option chain spot over quote spot (more accurate)
  const effectiveLiveSpot = chainSpot || liveSpot;
  
  // Reset spot cache when underlying symbol changes
  React.useEffect(() => {
    setLiveSpot(null);
    setChainSpot(null);
    setIsLiveConnected(false);
  }, [cleanSym]);

  // Poll live real-time market spot quote (every 3 seconds for low delay)
  React.useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();
    
    const fetchLiveSpot = async () => {
      try {
        const seg = isUs ? 'US' : 'INDIAN';
        const res = await fetch(`/api/market-intelligence?endpoint=snapshot&symbol=${encodeURIComponent(cleanSym)}&segment=${seg}`, {
          signal: abortController.signal,
        });
        if (res.ok) {
          const data = await res.json();
          const spot = data?.spot_price || data?.snapshot?.spot_price;
          if (spot && spot > 0 && isMounted) {
            // Guard against corrupted legacy bond tick (e.g. NIFTY < 15000)
            const isNifty = cleanSym.includes('NIFTY') && !cleanSym.includes('BANK') && !cleanSym.includes('FIN') && !cleanSym.includes('MID');
            if (isNifty && (spot < 15000 || spot > 40000)) return;
            
            // BUGFIX #10: Only update liveSpot, not used if chainSpot is available
            setLiveSpot(spot);
            setIsLiveConnected(true);
          }
        }
      } catch (err) {
        // Silently ignore abort errors
        if ((err as Error).name === 'AbortError') return;
        // Fall back gracefully
      }
    };
    fetchLiveSpot();
    const interval = setInterval(fetchLiveSpot, 3000);
    return () => {
      isMounted = false;
      abortController.abort();
      clearInterval(interval);
    };
  }, [cleanSym, isUs]);

  // BUGFIX #10: Use effectiveLiveSpot (prefers chain spot over quote spot)
  const rawUnderlyingSpot = effectiveLiveSpot || baseData.underlying_spot || defaultFallbackSpot;
  const isNiftySymbol = cleanSym.includes('NIFTY') && !cleanSym.includes('BANK') && !cleanSym.includes('FIN') && !cleanSym.includes('MID');
  const underlyingSpot = (isNiftySymbol && (rawUnderlyingSpot < 15000 || rawUnderlyingSpot > 40000)) ? defaultFallbackSpot : rawUnderlyingSpot;
  
  // Calculate dynamic authentic calendar DTE based on selected expiry
  const totalDte = useMemo(() => {
    if (selectedExpiry) {
      return calculateDteFromExpiry(selectedExpiry);
    }
    return baseData.dte || 3.0;
  }, [selectedExpiry, baseData.dte]);

  // Dynamic step size according to instrument class & spot level
  const stepSize = useMemo(() => {
    return getStrikeStep(cleanSym, underlyingSpot);
  }, [cleanSym, underlyingSpot]);

  // Synchronize legs when underlying symbol changes or has cross-index mismatch
  React.useEffect(() => {
    const newSpot = isUs ? 585 : cleanSym.includes('SENSEX') ? 77100 : cleanSym.includes('BANK') ? 51900 : cleanSym.includes('FIN') ? 24200 : 23850;
    const step = getStrikeStep(cleanSym, newSpot);
    const newAtm = Math.round(newSpot / step) * step;
    const lotSize = getStandardLotSize(cleanSym);

    setLegsState(prevLegs => {
      const isMismatched = prevLegs.some(l => Math.abs(l.strike - newSpot) / newSpot > 0.20);
      if (!isMismatched || prevLegs.length === 0) return prevLegs;

      // Calculate the approximate center/ATM of previous strikes to preserve wing structure
      const prevAtm = prevLegs.reduce((acc, l) => acc + (l.strike || 0), 0) / prevLegs.length;
      const prevRatio = prevAtm > 0 ? newSpot / prevAtm : 1.0;

      return prevLegs.map(l => {
        const isCall = l.type === 'CALL' || String(l.type || '').includes('C');
        const tYears = Math.max(0.003, totalDte / 365);
        // Scale strike proportionally to the new underlying spot level, rounded to valid strike step
        const deltaFromPrevAtm = (l.strike || prevAtm) - prevAtm;
        const scaledDelta = deltaFromPrevAtm * prevRatio;
        const targetStrike = newAtm + scaledDelta;
        const adjustedStrike = Math.round(targetStrike / step) * step;

        const theo = calculateBlack76Price(newSpot, adjustedStrike, tYears, isUs ? 0.045 : 0.065, (l.iv || 14.5) / 100, isCall);
        return {
          ...l,
          strike: adjustedStrike,
          premium: Math.max(isUs ? 0.05 : 0.5, +theo.toFixed(2)),
          lot_size: lotSize,
          qty: (l.lots || 1) * lotSize,
        };
      });
    });
  }, [cleanSym, isUs, totalDte]);

  // Helper to compute authentic theoretical premium: prioritizes live market LTP from chain, then Black-76 on true spot
  const resolveLegPremium = useCallback((l: any, spot: number, dteDays: number) => {
    const isCall = String(l?.type || l?.instrument_type || 'CALL').toUpperCase().includes('CALL') || l?.type === 'CE' || l?.instrument_type === 'CE';
    let strike = Number(l?.strike) || spot;

    // Cross-index strike mismatch detection:
    if (spot > 0 && Math.abs(strike - spot) / spot > 0.20) {
      const step = getStrikeStep(cleanSym, spot);
      strike = Math.round(spot / step) * step;
    }

    // 1. Prioritize live option chain market quotes
    const strikesList = liveChainData?.strikes;
    if (strikesList && Array.isArray(strikesList)) {
      const match = strikesList.find((s: any) => Math.abs(s.strike - strike) < 0.5);
      if (match) {
        const chainLtp = isCall ? match.ce_ltp : match.pe_ltp;
        if (typeof chainLtp === 'number' && chainLtp > 0) {
          return chainLtp;
        }
      }
    }

    const rawPrem = Number(l?.premium || l?.price);
    const r = isUs ? 0.045 : 0.065;
    const tYears = Math.max(0.003, dteDays / 365);
    const sigma = (Number(l?.iv) || (isUs ? 22 : 14.5)) / 100;
    const theoPrice = calculateBlack76Price(spot, strike, tYears, r, sigma, isCall);

    // Realistic bounds check for the current asset and strike
    const minRealistic = Math.max(0.5, theoPrice * 0.35);
    const maxRealistic = Math.max(10, theoPrice * 2.8);

    if (rawPrem && rawPrem > 0 && rawPrem !== 85 && rawPrem >= minRealistic && rawPrem <= maxRealistic) {
      return rawPrem;
    }

    return Math.max(isUs ? 0.05 : 0.5, +theoPrice.toFixed(2));
  }, [isUs, cleanSym, liveChainData]);

  // Active legs state with authentic Black-76 theoretical premiums
  const [legsState, setLegsState] = useState<OptionLeg[]>(() => {
    const rawLegs = baseData.legs || [];
    return rawLegs.map((l, idx) => ({
      ...l,
      id: l.id || `leg-${Date.now()}-${idx}`,
      enabled: l.enabled !== false,
      lots: l.lots || 1,
      lot_size: l.lot_size || standardLotSize,
      qty: (l.lots || 1) * (l.lot_size || standardLotSize),
      premium: resolveLegPremium(l, underlyingSpot, totalDte),
    }));
  });

  // Global lot multiplier (Kotak Neo pattern)
  const [globalLotMultiplier, setGlobalLotMultiplier] = useState<number>(1);

  // Kotak Neo Dedicated Sub-Tab Navigation: 'legs' | 'payoff' | 'simulate' | 'greeks'
  const [activeSubTab, setActiveSubTab] = useState<'legs' | 'payoff' | 'simulate' | 'greeks'>('legs');

  // Track strategy identity to prevent destructive reset loops
  const lastSyncedStrategyIdRef = useRef<string>(
    `${cleanSym}-${strategy?.strategy_id || strategy?.id || strategy?.name || strategy?.strategyName || ''}-${(baseData.legs || []).map((l: any) => `${l.strike}-${l.type}`).join(',')}`
  );
  const currentStrategyIdentity = `${cleanSym}-${strategy?.strategy_id || strategy?.id || strategy?.name || strategy?.strategyName || ''}-${(baseData.legs || []).map((l: any) => `${l.strike}-${l.type}`).join(',')}`;

  // Keep legs in sync ONLY when strategy changes externally
  React.useEffect(() => {
    if (baseData.legs && baseData.legs.length > 0 && lastSyncedStrategyIdRef.current !== currentStrategyIdentity) {
      lastSyncedStrategyIdRef.current = currentStrategyIdentity;
      setLegsState(
        baseData.legs.map((l, idx) => ({
          ...l,
          id: l.id || `leg-${Date.now()}-${idx}`,
          enabled: l.enabled !== false,
          lots: l.lots || 1,
          lot_size: l.lot_size || standardLotSize,
          qty: (l.lots || 1) * (l.lot_size || standardLotSize),
          premium: resolveLegPremium(l, underlyingSpot, totalDte),
        }))
      );
    }
  }, [currentStrategyIdentity, baseData.legs, standardLotSize, resolveLegPremium, underlyingSpot, totalDte]);

  // Simulation Sliders / Steppers
  const [targetDaysHeld, setTargetDaysHeld] = useState<number>(0); // 0 = today, totalDte = expiry
  const [targetSpotPrice, setTargetSpotPrice] = useState<number>(underlyingSpot);

  // Sync targetSpotPrice whenever underlyingSpot or cleanSym changes
  React.useEffect(() => {
    setTargetSpotPrice(underlyingSpot);
  }, [cleanSym, underlyingSpot]);
  const [ivShiftPct, setIvShiftPct] = useState<number>(0); // -15% to +15%
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [showOptionChain, setShowOptionChain] = useState<boolean>(false);
  const chainContainerRef = React.useRef<HTMLDivElement>(null);
  const atmRowRef = React.useRef<HTMLTableRowElement>(null);
  
  // Debounced state for expensive recalculations (Bug #1 Fix)
  const [debouncedTargetSpot, setDebouncedTargetSpot] = useState<number>(underlyingSpot);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  // Debounce rapid spot price changes to prevent excessive recalculations
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      setDebouncedTargetSpot(targetSpotPrice);
    }, 150); // 150ms debounce for smoother UX
    
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [targetSpotPrice]);

  // Fetch authentic live option chain with real-time polling and leg LTP sync
  // BUGFIX #1: Remove resolvedUserId from dependencies, use ref instead
  React.useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();
    
    const fetchChain = async () => {
      try {
        const seg = isUs ? 'US' : 'INDIAN';
        const expParam = selectedExpiry ? `&expiry=${encodeURIComponent(selectedExpiry)}` : '';
        // BUGFIX #1: Use ref to get user ID (prevents unnecessary interval recreation)
        const userParam = resolvedUserIdRef.current ? `&user_id=${encodeURIComponent(resolvedUserIdRef.current)}` : '';
        const res = await fetch(`/api/market-intelligence?endpoint=option-chain&symbol=${encodeURIComponent(cleanSym)}${expParam}&strikes_count=60&segment=${seg}${userParam}`, {
          signal: abortController.signal,
          credentials: 'include',
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.strikes && data.strikes.length > 0 && isMounted) {
            const spotPrice = data.spot_price || data.spotPrice;
            const isNifty = cleanSym.includes('NIFTY') && !cleanSym.includes('BANK') && !cleanSym.includes('FIN') && !cleanSym.includes('MID');
            if (!isNifty || (spotPrice >= 15000 && spotPrice <= 40000)) {
              setLiveChainData(data);
              setIsLiveConnected(true);
              
              // BUGFIX #10: Update chainSpot separately to avoid race condition
              if (spotPrice > 0) setChainSpot(spotPrice);

              // Dynamically map live market LTPs into strategy legs with ATM alignment
              setLegsState((prevLegs) => {
                let hasChanged = false;
                const chainAtm = data.atm_strike || data.atmStrike || Math.round(underlyingSpot / stepSize) * stepSize;
                const nextLegs = prevLegs.map((leg) => {
                  const isCall = leg.type === 'CALL' || String(leg.type || '').includes('C');
                  const isAtmMode = (leg as any).strike_selection?.mode === 'ATM' || (leg as any).strike_selection?.mode === 'ATM_POINT_OFFSET';
                  const isStaleAtm = isAtmMode && Number((leg as any).strike_selection?.offset_points || 0) === 0 && chainAtm && Math.abs(leg.strike - chainAtm) >= stepSize;

                  // Cross-index strike mismatch detection (e.g. NIFTY 23800 strike on SENSEX 77100):
                  const isMismatched = chainAtm > 0 && Math.abs(leg.strike - chainAtm) / chainAtm > 0.20;
                  const targetStrike = (isStaleAtm || isMismatched) ? chainAtm : leg.strike;

                  const match = data.strikes.find((s: any) => Math.abs(s.strike - targetStrike) < 0.5);
                  if (match) {
                    const marketLtp = isCall ? match.ce_ltp : match.pe_ltp;
                    if (marketLtp && marketLtp > 0 && (Math.abs(marketLtp - leg.premium) > 0.05 || isStaleAtm || isMismatched)) {
                      hasChanged = true;
                      return {
                        ...leg,
                        strike: targetStrike,
                        premium: marketLtp,
                        iv: isCall ? (match.ce_iv || leg.iv) : (match.pe_iv || leg.iv),
                        delta: isCall ? (match.ce_delta ?? leg.delta) : (match.pe_delta ?? leg.delta),
                        lot_size: standardLotSize,
                        qty: (leg.lots || 1) * standardLotSize,
                      };
                    }
                  } else if (isMismatched && chainAtm > 0) {
                    const tYears = Math.max(0.003, totalDte / 365);
                    const theo = calculateBlack76Price(underlyingSpot, chainAtm, tYears, isUs ? 0.045 : 0.065, (leg.iv || 14.5) / 100, isCall);
                    hasChanged = true;
                    return {
                      ...leg,
                      strike: chainAtm,
                      premium: Math.max(isUs ? 0.05 : 0.5, +theo.toFixed(2)),
                      lot_size: standardLotSize,
                      qty: (leg.lots || 1) * standardLotSize,
                    };
                  }
                  return leg;
                });
                return hasChanged ? nextLegs : prevLegs;
              });
            }
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      }
    };

    fetchChain();
    const interval = setInterval(fetchChain, showOptionChain ? 3000 : 8000);
    
    return () => {
      isMounted = false;
      abortController.abort();
      clearInterval(interval);
    };
  }, [cleanSym, isUs, selectedExpiry, showOptionChain]);
  const [showSecondaryMetrics, setShowSecondaryMetrics] = useState<boolean>(false);
  const [showOiBars, setShowOiBars] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Sync target spot default if underlying changes
  React.useEffect(() => {
    if (underlyingSpot > 0) {
      setTargetSpotPrice(underlyingSpot);
    }
  }, [underlyingSpot]);

  // BUGFIX #7: Store refs for values used in callback to eliminate stale closure bugs
  const strategyRef = useRef(strategy);
  strategyRef.current = strategy;
  
  const underlyingSpotRef = useRef(underlyingSpot);
  underlyingSpotRef.current = underlyingSpot;
  
  const isUsRef = useRef(isUs);
  isUsRef.current = isUs;
  
  const symbolRef = useRef(symbol);
  symbolRef.current = symbol;

  const selectedExpiryRef = useRef(selectedExpiry);
  selectedExpiryRef.current = selectedExpiry;

  // Two-way synchronization with parent strategy reading live ref values
  const syncToParentStrategy = useCallback(
    (newLegs: OptionLeg[]) => {
      const currentStrategy = strategyRef.current;
      const currentSpot = underlyingSpotRef.current;
      const currentIsUs = isUsRef.current;
      const currentSymbol = symbolRef.current;
      const currentExpiry = selectedExpiryRef.current;

      if (!onStrategyUpdated || !currentStrategy) return;
      try {
        const cloned = JSON.parse(JSON.stringify(currentStrategy));
        const activeLegs = newLegs.filter((l) => l.enabled !== false);

        cloned.underlying_spot = currentSpot;
        cloned.spot_price = currentSpot;
        cloned.expiry = currentExpiry;
        cloned.expiry_date = currentExpiry;

        cloned.execution_legs = activeLegs.map((l, i) => ({
          leg_id: `L${i + 1}`,
          instrument_type: l.type === 'CALL' ? 'CE' : 'PE',
          action: l.action,
          side: l.action,
          strike: l.strike,
          strike_selection: {
            mode: Math.abs(l.strike - currentSpot) < (currentIsUs ? 2 : 30) ? 'ATM' : 'FIXED_OFFSET',
            strike: l.strike,
            offset_points: l.strike - currentSpot,
          },
          premium: l.premium,
          expiry_preference: 'CURRENT_WEEKLY',
          lot_multiplier: l.lots || 1,
          lots: l.lots || 1,
          qty: l.qty,
          order_type: 'MARKET',
          margin_sequence_priority: l.action === 'BUY' ? 1 : 2,
        }));

        cloned.legs = cloned.execution_legs;

        // Auto-detect integrated strategy name
        const sym = cloned.market?.symbol || cloned.symbol || currentSymbol;
        const detectedName = detectOptionStrategyName(activeLegs, sym);
        if (detectedName && detectedName !== 'Custom Multi-Leg') {
          cloned.strategy_name = detectedName;
          cloned.strategyName = detectedName;
          cloned.name = detectedName;
          cloned.structure = detectedName;
          cloned.strategy_structure = detectedName;
        }

        // Update leg summaries
        const legSummaries = activeLegs.map(
          (l) => `${l.action} ${l.lots || 1}x ${l.strike} ${l.type === 'CALL' ? 'CE' : 'PE'}`
        );
        cloned.leg_structure_summary = legSummaries.join(', ');
        if (legSummaries.length > 0) {
          cloned.plain_english_summary = `Options strategy on ${currentSymbol}: ${legSummaries.join(' + ')}.`;
        }

        // Keep lastSyncedStrategyIdRef aligned to avoid echo reset
        const updatedIdentity = `${cleanSym}-${cloned.strategy_id || cloned.id || cloned.name || cloned.strategyName || ''}-${activeLegs.map(l => `${l.strike}-${l.type}`).join(',')}`;
        lastSyncedStrategyIdRef.current = updatedIdentity;

        onStrategyUpdated(cloned);
      } catch (err) {
        console.warn('[Sync to Strategy error]:', err);
      }
    },
    [onStrategyUpdated]
  );

  // Recalculate full payload dynamically based on active legs, target date, and IV shock
  const computedData: OptionsPayoffPayload = useMemo(() => {
    return resolveOptionsPayoff(
      strategy,
      underlyingSpot,
      targetDaysHeld,
      ivShiftPct,
      legsState,
      selectedExpiry
    );
  }, [strategy, underlyingSpot, targetDaysHeld, ivShiftPct, legsState, selectedExpiry]);

  const {
    strategy_structure,
    max_profit,
    max_profit_points,
    max_loss,
    max_loss_points,
    risk_reward_ratio,
    lower_breakeven,
    upper_breakeven,
    pop,
    net_premium,
    net_premium_points,
    estimated_margin,
    net_delta,
    net_theta,
    net_gamma,
    net_vega,
    legs,
    payoff_curve,
  } = computedData;

  const effectiveLotSize = standardLotSize || (isUs ? 1 : 75);
  const effectiveMaxProfitPts = React.useMemo(() => {
    if (max_profit_points !== undefined && max_profit_points !== 'UNLIMITED' && max_profit_points !== null) {
      return max_profit_points;
    }
    if (typeof max_profit === 'number' && effectiveLotSize > 0) {
      return Math.round((max_profit / effectiveLotSize) * 10) / 10;
    }
    return null;
  }, [max_profit_points, max_profit, effectiveLotSize]);

  const effectiveMaxLossPts = React.useMemo(() => {
    if (max_loss_points !== undefined && max_loss_points !== 'UNLIMITED' && max_loss_points !== null) {
      return max_loss_points;
    }
    if (typeof max_loss === 'number' && effectiveLotSize > 0) {
      return Math.round((max_loss / effectiveLotSize) * 10) / 10;
    }
    return null;
  }, [max_loss_points, max_loss, effectiveLotSize]);

  const effectiveNetPremiumPts = React.useMemo(() => {
    if (net_premium_points != null && net_premium_points !== 0) {
      return net_premium_points;
    }
    if (typeof net_premium === 'number' && net_premium !== 0 && effectiveLotSize > 0) {
      return Math.round((net_premium / effectiveLotSize) * 10) / 10;
    }
    return null;
  }, [net_premium_points, net_premium, effectiveLotSize]);

  const formatCurr = useCallback(
    (val: number | string) => {
      if (typeof val === 'string') return val;
      if (isUs) {
        return `${val < 0 ? '-' : ''}$${Math.abs(val).toLocaleString('en-US', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        })}`;
      }
      return `${val < 0 ? '-' : ''}${formatINR(Math.abs(val))}`;
    },
    [isUs]
  );

  // ── Leg Actions: Toggle, Stepper, Add, Remove ──
  const toggleLeg = (idx: number) => {
    const updated = legsState.map((l, i) => (i === idx ? { ...l, enabled: !l.enabled } : l));
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const updateLegLots = (idx: number, deltaLots: number) => {
    const updated = legsState.map((l, i) => {
      if (i !== idx) return l;
      const currentLots = l.lots || 1;
      const newLots = Math.max(1, Math.min(50, currentLots + deltaLots));
      const newQty = newLots * (l.lot_size || standardLotSize);
      return { ...l, lots: newLots, qty: newQty };
    });
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const applyGlobalLotMultiplier = (delta: number) => {
    const nextMult = Math.max(1, Math.min(20, globalLotMultiplier + delta));
    if (nextMult === globalLotMultiplier) return;

    const ratio = nextMult / globalLotMultiplier;
    const updated = legsState.map((l) => {
      const nextLots = Math.max(1, Math.round((l.lots || 1) * ratio));
      return {
        ...l,
        lots: nextLots,
        qty: nextLots * (l.lot_size || standardLotSize),
      };
    });
    setGlobalLotMultiplier(nextMult);
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const removeLeg = (idx: number) => {
    const updated = legsState.filter((_, i) => i !== idx);
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const addLeg = (
    type: 'CALL' | 'PUT' = 'CALL',
    action: 'BUY' | 'SELL' = 'BUY',
    explicitStrike?: number,
    explicitPremium?: number
  ) => {
    const step = stepSize;
    const strike = explicitStrike != null ? explicitStrike : Math.round(underlyingSpot / step) * step;
    let premium = explicitPremium;
    if (premium == null) {
      const strikesList = liveChainData?.strikes;
      if (strikesList && Array.isArray(strikesList)) {
        const match = strikesList.find((s: any) => Math.abs(s.strike - strike) < 0.5);
        if (match) {
          const mkt = type === 'CALL' ? match.ce_ltp : match.pe_ltp;
          if (typeof mkt === 'number' && mkt > 0) premium = mkt;
        }
      }
    }
    if (premium == null) {
      const r = isUs ? 0.045 : 0.0682;
      const sigma = (isUs ? 22 : 14.5) / 100;
      const tYears = Math.max(0.003, totalDte / 365);
      const bsPrice = calculateBlack76Price(underlyingSpot, strike, tYears, r, sigma, type === 'CALL');
      premium = Math.max(isUs ? 0.05 : 0.5, +bsPrice.toFixed(2));
    }

    const newLeg: OptionLeg = {
      id: `leg-${Date.now()}-${legsState.length + 1}`,
      type,
      action,
      strike,
      premium,
      lots: 1,
      lot_size: standardLotSize,
      qty: standardLotSize,
      iv: isUs ? 22 : 14.5,
      enabled: true,
    };

    const updated = [...legsState, newLeg];
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const applyPreset = (presetType: 'ratio_1_4' | 'ratio_1_2' | 'straddle' | 'strangle' | 'iron_condor') => {
    const step = stepSize;
    const atm = Math.round(underlyingSpot / step) * step;
    const r = isUs ? 0.045 : 0.0682;
    const tYears = Math.max(0.003, totalDte / 365);
    const getPrem = (strk: number, t: 'CALL' | 'PUT', iv: number) => {
      const strikesList = liveChainData?.strikes;
      if (strikesList && Array.isArray(strikesList)) {
        const match = strikesList.find((s: any) => Math.abs(s.strike - strk) < 0.5);
        if (match) {
          const mkt = t === 'CALL' ? match.ce_ltp : match.pe_ltp;
          if (typeof mkt === 'number' && mkt > 0) return mkt;
        }
      }
      const p = calculateBlack76Price(underlyingSpot, strk, tYears, r, iv / 100, t === 'CALL');
      return Math.max(isUs ? 0.05 : 0.5, +p.toFixed(2));
    };

    let newLegs: OptionLeg[] = [];

    if (presetType === 'ratio_1_4') {
      const premBuy = getPrem(atm, 'CALL', isUs ? 22 : 14.5);
      const premSell = getPrem(atm + step, 'CALL', isUs ? 20 : 13.8);
      newLegs = [
        {
          id: `leg-${Date.now()}-1`,
          type: 'CALL',
          action: 'BUY',
          strike: atm,
          premium: premBuy,
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-2`,
          type: 'CALL',
          action: 'SELL',
          strike: atm + step,
          premium: premSell,
          lots: 4,
          lot_size: standardLotSize,
          qty: 4 * standardLotSize,
          enabled: true,
        },
      ];
    } else if (presetType === 'ratio_1_2') {
      const premBuy = getPrem(atm, 'CALL', isUs ? 22 : 14.5);
      const premSell = getPrem(atm + step, 'CALL', isUs ? 20 : 13.8);
      newLegs = [
        {
          id: `leg-${Date.now()}-1`,
          type: 'CALL',
          action: 'BUY',
          strike: atm,
          premium: premBuy,
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-2`,
          type: 'CALL',
          action: 'SELL',
          strike: atm + step,
          premium: premSell,
          lots: 2,
          lot_size: standardLotSize,
          qty: 2 * standardLotSize,
          enabled: true,
        },
      ];
    } else if (presetType === 'straddle') {
      const premCall = getPrem(atm, 'CALL', isUs ? 22 : 14.5);
      const premPut = getPrem(atm, 'PUT', isUs ? 23 : 15.0);
      newLegs = [
        {
          id: `leg-${Date.now()}-1`,
          type: 'CALL',
          action: 'SELL',
          strike: atm,
          premium: premCall,
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-2`,
          type: 'PUT',
          action: 'SELL',
          strike: atm,
          premium: premPut,
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
      ];
    } else if (presetType === 'strangle') {
      const otmOffset = Math.max(step, Math.round((underlyingSpot * (isUs ? 0.03 : 0.015)) / step) * step);
      const shortCall = atm + otmOffset;
      const shortPut = atm - otmOffset;
      newLegs = [
        {
          id: `leg-${Date.now()}-1`,
          type: 'CALL',
          action: 'SELL',
          strike: shortCall,
          premium: getPrem(shortCall, 'CALL', isUs ? 21 : 14.0),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-2`,
          type: 'PUT',
          action: 'SELL',
          strike: shortPut,
          premium: getPrem(shortPut, 'PUT', isUs ? 22 : 14.5),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
      ];
    } else if (presetType === 'iron_condor') {
      const innerOffset = Math.max(step, Math.round((underlyingSpot * (isUs ? 0.02 : 0.01)) / step) * step);
      const outerOffset = Math.max(step * 2, Math.round((underlyingSpot * (isUs ? 0.04 : 0.02)) / step) * step);
      newLegs = [
        {
          id: `leg-${Date.now()}-1`,
          type: 'PUT',
          action: 'BUY',
          strike: atm - outerOffset,
          premium: getPrem(atm - outerOffset, 'PUT', isUs ? 24 : 15.2),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-2`,
          type: 'PUT',
          action: 'SELL',
          strike: atm - innerOffset,
          premium: getPrem(atm - innerOffset, 'PUT', isUs ? 22 : 14.5),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-3`,
          type: 'CALL',
          action: 'SELL',
          strike: atm + innerOffset,
          premium: getPrem(atm + innerOffset, 'CALL', isUs ? 21 : 14.0),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
        {
          id: `leg-${Date.now()}-4`,
          type: 'CALL',
          action: 'BUY',
          strike: atm + outerOffset,
          premium: getPrem(atm + outerOffset, 'CALL', isUs ? 19 : 13.5),
          lots: 1,
          lot_size: standardLotSize,
          qty: 1 * standardLotSize,
          enabled: true,
        },
      ];
    }

    setLegsState(newLegs);
    setGlobalLotMultiplier(1);
    syncToParentStrategy(newLegs);
  };

  const updateLegStrike = (idx: number, newStrike: number) => {
    const isCall = legsState[idx]?.type === 'CALL';
    let calculatedPrem: number | null = null;
    const strikesList = liveChainData?.strikes;
    if (strikesList && Array.isArray(strikesList)) {
      const match = strikesList.find((s: any) => Math.abs(s.strike - newStrike) < 0.5);
      if (match) {
        const mkt = isCall ? match.ce_ltp : match.pe_ltp;
        if (typeof mkt === 'number' && mkt > 0) calculatedPrem = mkt;
      }
    }

    if (calculatedPrem == null) {
      const r = isUs ? 0.045 : 0.0682;
      const tYears = Math.max(0.003, totalDte / 365);
      const sigma = (legsState[idx]?.iv || (isUs ? 22 : 14.5)) / 100;
      const bsPrice = calculateBlack76Price(underlyingSpot, newStrike, tYears, r, sigma, isCall);
      calculatedPrem = Math.max(isUs ? 0.05 : 0.5, +bsPrice.toFixed(2));
    }

    const updated = legsState.map((l, i) => {
      if (i !== idx) return l;
      return { ...l, strike: newStrike, premium: calculatedPrem!, strike_selection: { mode: 'FIXED_OFFSET', strike: newStrike } };
    });
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const updateLegType = (idx: number, newType: 'CALL' | 'PUT') => {
    const isCall = newType === 'CALL';
    const strike = legsState[idx]?.strike || underlyingSpot;
    let calculatedPrem: number | null = null;
    const strikesList = liveChainData?.strikes;
    if (strikesList && Array.isArray(strikesList)) {
      const match = strikesList.find((s: any) => Math.abs(s.strike - strike) < 0.5);
      if (match) {
        const mkt = isCall ? match.ce_ltp : match.pe_ltp;
        if (typeof mkt === 'number' && mkt > 0) calculatedPrem = mkt;
      }
    }

    if (calculatedPrem == null) {
      const r = isUs ? 0.045 : 0.0682;
      const tYears = Math.max(0.003, totalDte / 365);
      const sigma = (legsState[idx]?.iv || (isUs ? 22 : 14.5)) / 100;
      const bsPrice = calculateBlack76Price(underlyingSpot, strike, tYears, r, sigma, isCall);
      calculatedPrem = Math.max(isUs ? 0.05 : 0.5, +bsPrice.toFixed(2));
    }

    const updated = legsState.map((l, i) => {
      if (i !== idx) return l;
      return { ...l, type: newType, premium: calculatedPrem! };
    });
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const updateLegAction = (idx: number, newAction: 'BUY' | 'SELL') => {
    const updated = legsState.map((l, i) => (i === idx ? { ...l, action: newAction } : l));
    setLegsState(updated);
    syncToParentStrategy(updated);
  };

  const resetAllLegs = () => {
    if (baseData.legs) {
      const reset = baseData.legs.map((l, idx) => ({
        ...l,
        id: l.id || `leg-${Date.now()}-${idx}`,
        enabled: true,
        lots: 1,
        lot_size: standardLotSize,
        qty: standardLotSize,
      }));
      setLegsState(reset);
      syncToParentStrategy(reset);
    }
    setGlobalLotMultiplier(1);
    setTargetDaysHeld(0);
    setTargetSpotPrice(underlyingSpot);
    setIvShiftPct(0);
  };

  // ── Authentic Option Chain with Dynamic Strike Expansion (60 strikes: 21k - 26k+ on NIFTY) ──
  const optionChainData = useMemo(() => {
    if (liveChainData && liveChainData.strikes && liveChainData.strikes.length > 0) {
      const chainSpot = liveChainData.spot_price || liveChainData.spotPrice || underlyingSpot;
      const isNifty = cleanSym.includes('NIFTY') && !cleanSym.includes('BANK') && !cleanSym.includes('FIN') && !cleanSym.includes('MID');
      const validStrikesCount = liveChainData.strikes.filter((s: any) => (s.ce_ltp > 0 || s.pe_ltp > 0)).length;
      if (validStrikesCount > 0 && (!isNifty || (chainSpot >= 15000 && chainSpot <= 40000))) {
        return {
          strikes: liveChainData.strikes,
          atmStrike: liveChainData.atm_strike || liveChainData.atmStrike,
          spotPrice: chainSpot,
          totalCeOi: liveChainData.total_ce_oi || liveChainData.totalCeOi || 0,
          totalPeOi: liveChainData.total_pe_oi || liveChainData.totalPeOi || 0,
          pcr: liveChainData.pcr || 1.05,
          expiry: liveChainData.expiry || liveChainData.expiry_date || selectedExpiry || '',
          allExpiries: liveChainData.allExpiries || [],
          lotSize: liveChainData.lotSize || liveChainData.lot_size || standardLotSize,
          straddlePrice: liveChainData.straddlePrice || 0,
        };
      }
    }
    try {
      return generateExchangeOptionChain(cleanSym, underlyingSpot, 60, selectedExpiry);
    } catch {
      return null;
    }
  }, [liveChainData, cleanSym, underlyingSpot, selectedExpiry, standardLotSize]);

  // Auto-center ATM strike in the middle of scroll view on open or spot update
  React.useEffect(() => {
    if (showOptionChain && atmRowRef.current && chainContainerRef.current) {
      const timer = setTimeout(() => {
        if (!atmRowRef.current || !chainContainerRef.current) return;
        const container = chainContainerRef.current;
        const atmEl = atmRowRef.current;
        const targetScrollTop = atmEl.offsetTop - container.clientHeight / 2 + atmEl.clientHeight / 2;
        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: 'smooth',
        });
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showOptionChain, optionChainData?.atmStrike]);

  // Find data point corresponding to Target Spot Price (Bug #1 Fix: Use debounced value)
  const targetPoint = useMemo(() => {
    if (!payoff_curve || payoff_curve.length === 0) return null;
    let closest = payoff_curve[0];
    let minDiff = Math.abs(closest.spot_price - debouncedTargetSpot);
    for (const pt of payoff_curve) {
      const diff = Math.abs(pt.spot_price - debouncedTargetSpot);
      if (diff < minDiff) {
        minDiff = diff;
        closest = pt;
      }
    }
    return closest;
  }, [payoff_curve, debouncedTargetSpot]);

  const activePoint = hoveredIndex !== null ? payoff_curve[hoveredIndex] : targetPoint;

  // SVG Chart Geometry
  const svgWidth = 720;
  const svgHeight = 320;
  const padding = { top: 25, bottom: 35, left: 24, right: 24 };
  const plotWidth = svgWidth - padding.left - padding.right;
  const plotHeight = svgHeight - padding.top - padding.bottom;

  const minPrice = payoff_curve[0]?.spot_price ?? underlyingSpot * 0.92;
  const maxPrice = payoff_curve[payoff_curve.length - 1]?.spot_price ?? underlyingSpot * 1.08;
  const denomPrice = maxPrice - minPrice || 1;

  const maxAbsPnl = useMemo(() => {
    if (!payoff_curve.length) return isUs ? 100 : 5000;
    const vals = payoff_curve.flatMap((p) => [Math.abs(p.expiry_pnl), Math.abs(p.target_pnl)]);
    return Math.max(...vals, isUs ? 100 : 5000);
  }, [payoff_curve, isUs]);

  const denomPnl = maxAbsPnl || 1;

  const getX = useCallback(
    (price: number) => {
      const norm = (price - minPrice) / denomPrice;
      return padding.left + (norm || 0) * plotWidth;
    },
    [minPrice, denomPrice, padding.left, plotWidth]
  );

  const getY = useCallback(
    (pnl: number) => {
      const zeroY = padding.top + plotHeight / 2;
      const offset = ((pnl || 0) / denomPnl) * (plotHeight / 2);
      return zeroY - (offset || 0);
    },
    [padding.top, plotHeight, denomPnl]
  );

  const zeroY = getY(0);

  // SVG Paths (Bug #1 Fix: Memoized to prevent recalculation on every render)
  const expiryPathD = useMemo(() => {
    if (!payoff_curve.length) return '';
    return payoff_curve
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(p.spot_price).toFixed(1)} ${getY(p.expiry_pnl).toFixed(1)}`)
      .join(' ');
  }, [payoff_curve, getX, getY]);

  const targetPathD = useMemo(() => {
    if (!payoff_curve.length) return '';
    return payoff_curve
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(p.spot_price).toFixed(1)} ${getY(p.target_pnl).toFixed(1)}`)
      .join(' ');
  }, [payoff_curve, getX, getY]);
  
  // Memoize expensive point calculations for chart hover interactions (Bug #1 Fix)
  const chartPoints = useMemo(() => {
    if (!payoff_curve.length) return [];
    return payoff_curve.map((pt, i) => ({
      index: i,
      cx: getX(pt.spot_price),
      cyExpiry: getY(pt.expiry_pnl),
      cyTarget: getY(pt.target_pnl),
      spot_price: pt.spot_price,
      expiry_pnl: pt.expiry_pnl,
      target_pnl: pt.target_pnl,
    }));
  }, [payoff_curve, getX, getY]);

  const targetDateLabel = useMemo(() => {
    if (targetDaysHeld === 0) return 'Today (T+0)';
    if (targetDaysHeld >= totalDte) return `Expiry (${totalDte}D)`;
    return `T+${targetDaysHeld}D`;
  }, [targetDaysHeld, totalDte]);

  // Available strikes list for dropdown (spanning 21k - 26k+ for NIFTY, ±20% for all assets)
  const strikeOptions = useMemo(() => {
    const step = stepSize;
    const atm = Math.round(underlyingSpot / step) * step;
    const count = Math.max(55, Math.ceil((underlyingSpot * 0.18) / step));
    const list: number[] = [];
    for (let i = -count; i <= count; i++) {
      list.push(+(atm + i * step).toFixed(2));
    }
    return list;
  }, [underlyingSpot, stepSize]);

  return (
    <div className={`flex flex-col space-y-3 font-sans select-none ${className}`}>
      {/* Bug #4 Fix: User-facing error display instead of console.warn */}
      {resolutionError && (
        <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10">
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-medium text-amber-400">Strategy Resolution Warning</p>
              <p className="text-[11px] text-amber-300/80 mt-0.5">{resolutionError}</p>
              <p className="text-[10px] text-amber-200/60 mt-1">Using fallback strategy configuration.</p>
            </div>
          </div>
        </div>
      )}
      {/* ─────────────────────────────────────────────────────────────
          1. CLEAN INSTITUTIONAL TOP BAR
          ───────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[var(--qp-border)] flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight">
              Crucible Strategy Builder
            </h3>
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--qp-bg)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-sans font-medium">
              {strategy_structure || 'Ratio Spread'}
            </span>
          </div>
          <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans flex items-center gap-2 flex-wrap">
            <span>{symbol} &bull; Spot: <span className="font-bold text-[var(--qp-text)]">{currSym}{underlyingSpot.toLocaleString()}</span></span>
            {isLiveConnected && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-sans">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Feed
              </span>
            )}
          </p>
        </div>

        {/* Expiry Selector & Reset */}
        <div className="flex items-center gap-2">
          {upcomingExpiries.length > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs">
              <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div className="flex flex-col">
                <label className="text-[9px] uppercase tracking-wider text-[var(--qp-text-dim)] font-sans -mb-0.5">Expiry</label>
                <select
                  value={selectedExpiry}
                  onChange={(e) => setSelectedExpiry(e.target.value)}
                  className="bg-transparent text-xs font-sans font-bold text-[var(--qp-text)] focus:outline-none cursor-pointer pr-1"
                >
                  {upcomingExpiries.map((exp) => (
                    <option key={exp.expiryDate} value={exp.expiryDate} className="bg-zinc-900 text-zinc-100">
                      {exp.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={resetAllLegs}
            title="Reset strategy"
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs transition cursor-pointer active:scale-95 shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          2. KOTAK NEO STRATEGY OVERVIEW BAR (4-ITEM INLINE ROW)
          ───────────────────────────────────────────────────────────── */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[var(--qp-text-muted)] tracking-wider uppercase font-sans">
            Strategy Overview
          </span>
          <button
            type="button"
            onClick={() => setShowSecondaryMetrics(!showSecondaryMetrics)}
            className="flex items-center gap-1 text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer font-medium transition"
          >
            <span>{showSecondaryMetrics ? 'Hide Details' : 'Analyze'}</span>
            {showSecondaryMetrics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* 4 Primary Inline Metrics */}
        <div className="grid grid-cols-4 gap-2 text-center sm:text-left py-1">
          <div className="space-y-0.5">
            <span className="text-[10px] sm:text-xs text-[var(--qp-text-dim)] block font-medium">Max. profit</span>
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 flex-wrap">
              <span className="text-xs sm:text-base font-bold text-emerald-400 font-sans truncate">
                {max_profit === 'UNLIMITED' ? 'Unlimited' : `+${formatCurr(max_profit)}`}
              </span>
              {max_profit !== 'UNLIMITED' && effectiveMaxProfitPts !== null && (
                <span className="text-[10px] sm:text-xs text-emerald-400/80 font-sans font-medium">
                  (+{effectiveMaxProfitPts} pts)
                </span>
              )}
            </div>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] sm:text-xs text-[var(--qp-text-dim)] block font-medium">Max. loss</span>
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5 flex-wrap">
              <span className="text-xs sm:text-base font-bold text-rose-400 font-sans truncate">
                {max_loss === 'UNLIMITED' ? 'Unlimited' : formatCurr(max_loss)}
              </span>
              {max_loss !== 'UNLIMITED' && effectiveMaxLossPts !== null && (
                <span className="text-[10px] sm:text-xs text-rose-400/80 font-sans font-medium">
                  ({effectiveMaxLossPts > 0 ? '+' : ''}{effectiveMaxLossPts} pts)
                </span>
              )}
            </div>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] sm:text-xs text-[var(--qp-text-dim)] block font-medium">Breakevens</span>
            <span className="text-xs sm:text-base font-bold text-[var(--qp-text)] block font-sans truncate">
              {lower_breakeven ? `${lower_breakeven.toLocaleString()}` : '—'}
              {upper_breakeven ? ` - ${upper_breakeven.toLocaleString()}` : ''}
            </span>
          </div>

          <div className="space-y-0.5">
            <span className="text-[10px] sm:text-xs text-[var(--qp-text-dim)] block font-medium">POP</span>
            <span className="text-xs sm:text-base font-bold text-[var(--qp-text)] block font-sans">
              {pop}%
            </span>
          </div>
        </div>

        {/* Secondary Accordion */}
        {showSecondaryMetrics && (
          <div className="pt-2.5 border-t border-[var(--qp-border)] grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-sans animate-fadeIn">
            <div>
              <span className="text-[10px] text-[var(--qp-text-dim)] block">Risk / Reward</span>
              <span className="font-bold text-[var(--qp-text)]">{risk_reward_ratio}</span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-dim)] block">Net Premium</span>
              <span className={`font-bold ${net_premium >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {net_premium >= 0 ? `+${formatCurr(net_premium)}` : formatCurr(net_premium)}
                {effectiveNetPremiumPts != null && (
                  <span className="text-[10px] font-normal text-[var(--qp-text-dim)] ml-1">
                    ({effectiveNetPremiumPts > 0 ? '+' : ''}{effectiveNetPremiumPts} pts {net_premium >= 0 ? 'Credit' : 'Debit'})
                  </span>
                )}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-dim)] block">Required Margin</span>
              <span className="font-bold text-amber-400">{formatCurr(estimated_margin)}</span>
            </div>
            <div>
              <span className="text-[10px] text-[var(--qp-text-dim)] block">Net Greeks (Δ / Θ)</span>
              <span className="font-bold text-[var(--qp-text)]">
                Δ {net_delta > 0 ? `+${net_delta}` : net_delta} &bull; Θ {net_theta >= 0 ? `+${formatCurr(net_theta)}/d` : `${formatCurr(net_theta)}/d`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          3. KOTAK NEO SEGMENTED CONTROL TAB BAR
          ───────────────────────────────────────────────────────────── */}
      <div className="flex items-center rounded-xl bg-[var(--qp-bg)] p-1 border border-[var(--qp-border)] text-[11px] sm:text-xs font-semibold gap-1">
        <button
          type="button"
          onClick={() => setActiveSubTab('legs')}
          className={`flex-1 py-2 rounded-lg transition-all text-center cursor-pointer active:scale-95 ${
            activeSubTab === 'legs'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)] font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
          }`}
        >
          <span className="hidden xs:inline">Strategy Legs</span>
          <span className="xs:hidden">Legs</span> ({legs.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('payoff')}
          className={`flex-1 py-2 rounded-lg transition-all text-center cursor-pointer active:scale-95 ${
            activeSubTab === 'payoff'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)] font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
          }`}
        >
          <span className="hidden xs:inline">Payoff Chart</span>
          <span className="xs:hidden">Payoff</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('simulate')}
          className={`flex-1 py-2 rounded-lg transition-all text-center cursor-pointer active:scale-95 ${
            activeSubTab === 'simulate'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)] font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
          }`}
        >
          Simulate
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('greeks')}
          className={`flex-1 py-2 rounded-lg transition-all text-center cursor-pointer active:scale-95 ${
            activeSubTab === 'greeks'
              ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-xs border border-[var(--qp-border)] font-bold'
              : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border border-transparent'
          }`}
        >
          Greeks
        </button>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 1: STRATEGY LEGS BUILDER (KOTAK NEO SCREENSHOT 1)
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'legs' && (
        <div className="space-y-3 animate-fadeIn">
          {/* Header Controls: Add Leg + Option Chain Toggle + Multiplier */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addLeg('CALL', 'BUY')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-bold active:scale-95 cursor-pointer transition shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Leg</span>
              </button>

              <button
                type="button"
                onClick={() => setShowOptionChain(!showOptionChain)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer border ${
                  showOptionChain
                    ? 'bg-[var(--qp-surface-hover)] border-[var(--qp-border-hover)] text-[var(--qp-text)] font-bold'
                    : 'bg-[var(--qp-surface)] border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Option Chain</span>
                {showOptionChain ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {/* Kotak Neo Global Lot Multiplier Stepper */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--qp-text-dim)] font-medium hidden xs:inline">Lot multiplier</span>
              <div className="flex items-center bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl h-9 px-1">
                <button
                  type="button"
                  disabled={globalLotMultiplier <= 1}
                  onClick={() => applyGlobalLotMultiplier(-1)}
                  className="w-8 h-8 flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-30 cursor-pointer active:scale-95"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 font-bold font-sans text-xs text-[var(--qp-text)] min-w-[32px] text-center">
                  {globalLotMultiplier}x
                </span>
                <button
                  type="button"
                  onClick={() => applyGlobalLotMultiplier(+1)}
                  className="w-8 h-8 flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Strategy Presets Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <span className="text-[10px] text-[var(--qp-text-dim)] uppercase font-sans shrink-0">Presets:</span>
            {[
              { id: 'ratio_1_4', label: '1:4 Ratio Call' },
              { id: 'ratio_1_2', label: '1:2 Ratio Call' },
              { id: 'straddle', label: 'Short Straddle' },
              { id: 'strangle', label: 'Short Strangle' },
              { id: 'iron_condor', label: 'Iron Condor' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as any)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-[11px] font-sans shrink-0 cursor-pointer transition active:scale-95"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Option Chain Drawer (if opened) */}
          {showOptionChain && optionChainData && (
            <div className="p-3.5 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[var(--qp-text)]">{symbol} Strike Matrix</span>
                  <span className="text-[11px] text-[var(--qp-text-muted)]">
                    Expiry: {selectedExpiry || optionChainData.expiry || 'Loading...'}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-sans">
                  <span className="text-[11px] text-[var(--qp-text-muted)]">Spot: <strong className="text-[var(--qp-text)]">{currSym}{underlyingSpot.toLocaleString()}</strong></span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] font-bold">ATM: {optionChainData.atmStrike}</span>
                </div>
              </div>
              <div ref={chainContainerRef} className="max-h-72 overflow-y-auto text-[11px] font-sans border border-[var(--qp-border)] rounded-xl relative scroll-smooth">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20 bg-[var(--qp-bg)] shadow-xs border-b border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 text-left">Call Action</th>
                      <th className="py-2.5 px-3 text-right">Call LTP</th>
                      <th className="py-2.5 px-4 text-center bg-[var(--qp-surface-hover)] text-[var(--qp-text)] font-bold">Strike</th>
                      <th className="py-2.5 px-3 text-left">Put LTP</th>
                      <th className="py-2.5 px-3 text-right">Put Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--qp-border)]/60">
                    {optionChainData.strikes.map((s: OptionStrikeData) => {
                      const isAtm = s.strike === optionChainData.atmStrike;
                      const isCallItm = s.strike < optionChainData.atmStrike;
                      const isPutItm = s.strike > optionChainData.atmStrike;
                      return (
                        <tr
                          key={s.strike}
                          ref={isAtm ? atmRowRef : undefined}
                          className={`transition-colors ${
                            isAtm
                              ? 'bg-amber-500/20 font-bold border-y-2 border-amber-500/50 shadow-inner'
                              : 'hover:bg-[var(--qp-surface-hover)]'
                          }`}
                        >
                          <td className={`py-1.5 px-3 ${isCallItm && !isAtm ? 'bg-emerald-500/[0.04]' : ''}`}>
                            <button
                              type="button"
                              onClick={() => addLeg('CALL', 'BUY', s.strike, s.ce_ltp)}
                              className="px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold cursor-pointer hover:bg-emerald-500/30 mr-1 active:scale-95 transition"
                            >
                              +B
                            </button>
                            <button
                              type="button"
                              onClick={() => addLeg('CALL', 'SELL', s.strike, s.ce_ltp)}
                              className="px-2 py-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold cursor-pointer hover:bg-amber-500/30 active:scale-95 transition"
                            >
                              +S
                            </button>
                          </td>
                          <td className={`py-1.5 px-3 text-right text-emerald-400 font-bold ${isCallItm && !isAtm ? 'bg-emerald-500/[0.04]' : ''}`}>
                            {currSym}{s.ce_ltp.toFixed(2)}
                          </td>
                          <td className={`py-1.5 px-4 text-center font-bold ${
                            isAtm 
                              ? 'bg-amber-500 text-black shadow-md' 
                              : 'bg-[var(--qp-bg)] text-[var(--qp-text)]'
                          }`}>
                            {isAtm ? (
                              <div className="flex items-center justify-center gap-1.5">
                                <span className="px-1 py-0.5 rounded text-[9px] bg-black text-amber-400 font-black tracking-wider uppercase">ATM</span>
                                <span>{s.strike}</span>
                              </div>
                            ) : (
                              <span>{s.strike}</span>
                            )}
                          </td>
                          <td className={`py-1.5 px-3 text-left text-rose-400 font-bold ${isPutItm && !isAtm ? 'bg-rose-500/[0.04]' : ''}`}>
                            {currSym}{s.pe_ltp.toFixed(2)}
                          </td>
                          <td className={`py-1.5 px-3 text-right ${isPutItm && !isAtm ? 'bg-rose-500/[0.04]' : ''}`}>
                            <button
                              type="button"
                              onClick={() => addLeg('PUT', 'BUY', s.strike, s.pe_ltp)}
                              className="px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold cursor-pointer hover:bg-emerald-500/30 mr-1 active:scale-95 transition"
                            >
                              +B
                            </button>
                            <button
                              type="button"
                              onClick={() => addLeg('PUT', 'SELL', s.strike, s.pe_ltp)}
                              className="px-2 py-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold cursor-pointer hover:bg-amber-500/30 active:scale-95 transition"
                            >
                              +S
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Stacked Kotak Neo Leg Cards */}
          <div className="space-y-2.5">
            {legs.map((leg, idx) => {
              const isEnabled = leg.enabled !== false;
              const isCall = leg.type === 'CALL';
              const isBuy = leg.action === 'BUY';

              return (
                <div
                  key={leg.id || idx}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
                    isEnabled
                      ? 'bg-[var(--qp-surface)] border-[var(--qp-border)] shadow-xs'
                      : 'bg-[var(--qp-bg)]/40 border-[var(--qp-border)]/40 opacity-40'
                  }`}
                >
                  {/* Top Row: Symbol + Strike Pill + Expiry Pill + LTP */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => toggleLeg(idx)}
                        className="cursor-pointer text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition"
                      >
                        {isEnabled ? <CheckSquare className="w-4 h-4 text-emerald-400" /> : <Square className="w-4 h-4 text-[var(--qp-text-dim)]" />}
                      </button>

                      <span className="font-bold text-[var(--qp-text)] text-sm">{symbol}</span>

                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-bold font-sans border ${
                          isCall
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                        }`}
                      >
                        {leg.strike} {isCall ? 'CE' : 'PE'}
                      </span>

                      <span className="px-2 py-0.5 rounded-md text-[10px] bg-[var(--qp-bg)] text-[var(--qp-text-muted)] border border-[var(--qp-border)] font-sans">
                        {selectedExpiry ? `${selectedExpiry.split('-').slice(1).reverse().join('/')} · ` : ''}{totalDte}D EXP
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-sm sm:text-base font-bold text-[var(--qp-text)] font-sans">
                        {currSym}{leg.premium?.toFixed(2) || '0.00'}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: [B|S] Toggle, Stepper [- X Lots +], Strike Dropdown, Trash */}
                  <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-[var(--qp-border)] flex-wrap">
                    <div className="flex items-center gap-2">
                      {/* Segmented Buy / Sell Toggle with 40px touch height */}
                      <div className="flex rounded-xl bg-[var(--qp-bg)] p-0.5 border border-[var(--qp-border)]">
                        <button
                          type="button"
                          disabled={!isEnabled}
                          onClick={() => updateLegAction(idx, 'BUY')}
                          className={`h-10 px-3.5 rounded-lg text-xs font-bold transition cursor-pointer active:scale-95 border ${
                            isBuy
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-xs'
                              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border-transparent'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          disabled={!isEnabled}
                          onClick={() => updateLegAction(idx, 'SELL')}
                          className={`h-10 px-3.5 rounded-lg text-xs font-bold transition cursor-pointer active:scale-95 border ${
                            !isBuy
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-xs'
                              : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] border-transparent'
                          }`}
                        >
                          S
                        </button>
                      </div>

                      {/* Lot Stepper with wide 40px touch targets */}
                      <div className="flex items-center bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl h-10 px-1">
                        <button
                          type="button"
                          disabled={!isEnabled || (leg.lots || 1) <= 1}
                          onClick={() => updateLegLots(idx, -1)}
                          className="w-8 h-8 flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-20 cursor-pointer active:scale-95"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-bold font-sans text-xs text-[var(--qp-text)] min-w-[55px] text-center">
                          {leg.lots || 1} Lots
                        </span>
                        <button
                          type="button"
                          disabled={!isEnabled}
                          onClick={() => updateLegLots(idx, +1)}
                          className="w-8 h-8 flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] disabled:opacity-20 cursor-pointer active:scale-95"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Strike Selector Dropdown & Delete */}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <select
                        value={leg.type}
                        disabled={!isEnabled}
                        onChange={(e) => updateLegType(idx, e.target.value as 'CALL' | 'PUT')}
                        className="h-10 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] px-2.5 text-[16px] sm:text-xs font-bold text-[var(--qp-text)] cursor-pointer focus:outline-none focus:border-[var(--qp-border-hover)]"
                      >
                        <option value="CALL">CE</option>
                        <option value="PUT">PE</option>
                      </select>

                      <select
                        value={leg.strike}
                        disabled={!isEnabled}
                        onChange={(e) => updateLegStrike(idx, Number(e.target.value))}
                        className="h-10 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] px-2.5 text-[16px] sm:text-xs font-sans font-bold text-[var(--qp-text)] cursor-pointer focus:outline-none focus:border-[var(--qp-border-hover)]"
                      >
                        {strikeOptions.map((s) => {
                          const atm = Math.round(underlyingSpot / stepSize) * stepSize;
                          const isAtm = Math.abs(s - atm) < (stepSize / 2);
                          return (
                            <option key={s} value={s}>
                              {s} {isAtm ? '★ ATM' : ''}
                            </option>
                          );
                        })}
                      </select>

                      <button
                        type="button"
                        onClick={() => removeLeg(idx)}
                        className="w-10 h-10 flex items-center justify-center rounded-xl text-[var(--qp-text-dim)] hover:text-rose-400 hover:bg-rose-500/10 active:scale-95 cursor-pointer transition"
                        title="Delete Leg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Per-Leg Greeks Sub-bar */}
                  {isEnabled && (
                    <div className="mt-2.5 pt-2 border-t border-[var(--qp-border)]/60 flex items-center justify-between text-[11px] text-[var(--qp-text-muted)] font-sans">
                      <span>Δ: <span className="font-bold text-[var(--qp-text)]">{leg.delta ?? '—'}</span></span>
                      <span>Θ: <span className="font-bold text-emerald-400">{leg.theta ? `${formatCurr(leg.theta)}/d` : '—'}</span></span>
                      <span>ν: <span className="font-bold text-[var(--qp-text)]">{leg.vega ? `${formatCurr(leg.vega)}` : '—'}</span></span>
                      <span>Qty: <span className="font-bold text-[var(--qp-text)]">{leg.qty}</span></span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Quick Action Navigation to Payoff View */}
          <div className="pt-2 flex items-center justify-between">
            <span className="text-xs text-[var(--qp-text-muted)] font-sans">
              Net Premium: <span className="font-bold text-[var(--qp-text)]">{net_premium >= 0 ? `+${formatCurr(net_premium)}` : formatCurr(net_premium)}</span>
              {effectiveNetPremiumPts != null && (
                <span className="text-[11px] text-[var(--qp-text-dim)] font-normal ml-1">
                  ({effectiveNetPremiumPts > 0 ? '+' : ''}{effectiveNetPremiumPts} pts {net_premium >= 0 ? 'Credit' : 'Debit'})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={() => setActiveSubTab('payoff')}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-xs font-bold cursor-pointer transition border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] active:scale-95 shadow-xs"
            >
              <span>View Payoff Graph</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 2: PAYOFF CHART (KOTAK NEO SCREENSHOT 2 & 3)
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'payoff' && (
        <div className={`p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3 animate-fadeIn ${isFullscreen ? 'fixed inset-3 z-50 overflow-y-auto bg-[var(--qp-bg)]' : ''}`}>
          {/* Sub-toggles: Chart/Table, OI Bar & Fullscreen */}
          <div className="flex items-center justify-between text-xs text-[var(--qp-text-muted)] font-sans flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <span className="w-3 h-0.5 bg-emerald-400 inline-block rounded-full"></span>
                <span>On Expiry</span>
              </span>
              <span className="flex items-center gap-1.5 text-amber-400 font-medium">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block"></span>
                <span>On Target ({targetDateLabel})</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center bg-[var(--qp-bg)] border border-[var(--qp-border)] rounded-xl p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('chart')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition cursor-pointer ${
                    viewMode === 'chart' ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs' : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Chart
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition cursor-pointer ${
                    viewMode === 'table' ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-semibold shadow-xs' : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
                  }`}
                >
                  Table
                </button>
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-[var(--qp-text-muted)] cursor-pointer ml-2">
                <input
                  type="checkbox"
                  checked={showOiBars}
                  onChange={(e) => setShowOiBars(e.target.checked)}
                  className="rounded bg-[var(--qp-bg)] border-[var(--qp-border)] text-emerald-500 focus:ring-0 cursor-pointer"
                />
                <span>OI Bar</span>
              </label>

              <button
                type="button"
                onClick={() => setIsFullscreen(!isFullscreen)}
                className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Interactive Tooltip Card on Touch/Hover (Kotak Neo Screenshot 3) */}
          {activePoint && (
            <div className="p-3 rounded-2xl bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-between text-xs font-sans flex-wrap gap-2 shadow-xs">
              <div>
                <span className="text-[var(--qp-text-dim)] text-[10px] block">When price is at:</span>
                <span className="font-bold text-[var(--qp-text)] text-sm">
                  {currSym}{activePoint.spot_price.toLocaleString()}{' '}
                  <span className={`text-[11px] font-normal ${activePoint.spot_diff_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    ({activePoint.spot_diff_pct >= 0 ? '+' : ''}{activePoint.spot_diff_pct}%)
                  </span>
                </span>
              </div>
              <div className="text-right">
                <span className="text-[var(--qp-text-dim)] text-[10px] block">Expected P&amp;L (Target / Expiry):</span>
                <span className="space-x-2">
                  <span className={`font-bold ${activePoint.target_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    Target: {activePoint.target_pnl >= 0 ? '+' : ''}{formatCurr(activePoint.target_pnl)}
                  </span>
                  <span className="text-[var(--qp-text-dim)]">&bull;</span>
                  <span className={`font-bold ${activePoint.expiry_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    Expiry: {activePoint.expiry_pnl >= 0 ? '+' : ''}{formatCurr(activePoint.expiry_pnl)}
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* SVG Canvas (Spacious, Un-scrunched Layout) */}
          {viewMode === 'chart' ? (
            <div className="relative w-full h-[320px] sm:h-[380px] md:h-[420px] rounded-2xl overflow-hidden bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-full overflow-visible"
                preserveAspectRatio="none"
              >
                {/* Subtle Zero P&L Gridline */}
                <line
                  x1={padding.left}
                  y1={zeroY}
                  x2={svgWidth - padding.right}
                  y2={zeroY}
                  stroke="rgba(255, 255, 255, 0.10)"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />

                {/* Open Interest Background Bars (Kotak Neo Screenshot 3) */}
                {showOiBars && optionChainData?.strikes && (
                  <g opacity="0.32">
                    {optionChainData.strikes.map((s: OptionStrikeData, idx: number) => {
                      const cx = getX(s.strike);
                      if (cx < padding.left || cx > svgWidth - padding.right) return null;
                      const maxOi = 4000000;
                      const callH = Math.min(plotHeight * 0.45, ((s.ce_oi || 1000000) / maxOi) * (plotHeight * 0.45));
                      const putH = Math.min(plotHeight * 0.45, ((s.pe_oi || 1200000) / maxOi) * (plotHeight * 0.45));

                      return (
                        <g key={idx}>
                          <rect x={cx - 6} y={zeroY - callH} width={5} height={callH} fill="#10b981" rx={1.5} />
                          <rect x={cx + 1} y={zeroY} width={5} height={putH} fill="#f43f5e" rx={1.5} />
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Current Spot Vertical Guide */}
                <line
                  x1={getX(underlyingSpot)}
                  y1={padding.top}
                  x2={getX(underlyingSpot)}
                  y2={svgHeight - padding.bottom}
                  stroke="#6b7280"
                  strokeDasharray="2 2"
                  strokeWidth="1.2"
                />
                <text
                  x={getX(underlyingSpot)}
                  y={padding.top - 8}
                  fill="#9ca3af"
                  fontSize="9"
                  textAnchor="middle"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  Spot {currSym}{underlyingSpot.toLocaleString()}
                </text>

                {/* Target Spot Vertical Guide */}
                {targetSpotPrice !== underlyingSpot && (
                  <>
                    <line
                      x1={getX(targetSpotPrice)}
                      y1={padding.top}
                      x2={getX(targetSpotPrice)}
                      y2={svgHeight - padding.bottom}
                      stroke="#d97706"
                      strokeDasharray="3 3"
                      strokeWidth="1.5"
                    />
                    <text
                      x={getX(targetSpotPrice)}
                      y={padding.top - 8}
                      fill="#d97706"
                      fontSize="9"
                      textAnchor="middle"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      Target {currSym}{targetSpotPrice.toLocaleString()}
                    </text>
                  </>
                )}

                {/* Breakeven Guides */}
                {lower_breakeven && (
                  <g>
                    <line x1={getX(lower_breakeven)} y1={zeroY - 12} x2={getX(lower_breakeven)} y2={zeroY + 12} stroke="#9ca3af" strokeWidth="1.5" />
                    <text x={getX(lower_breakeven)} y={zeroY + 22} fill="#9ca3af" fontSize="8" textAnchor="middle" fontFamily="monospace">
                      BE {lower_breakeven.toLocaleString()}
                    </text>
                  </g>
                )}
                {upper_breakeven && (
                  <g>
                    <line x1={getX(upper_breakeven)} y1={zeroY - 12} x2={getX(upper_breakeven)} y2={zeroY + 12} stroke="#9ca3af" strokeWidth="1.5" />
                    <text x={getX(upper_breakeven)} y={zeroY + 22} fill="#9ca3af" fontSize="8" textAnchor="middle" fontFamily="monospace">
                      BE {upper_breakeven.toLocaleString()}
                    </text>
                  </g>
                )}

                {/* Expiry Payoff Path */}
                <path d={expiryPathD} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

                {/* Target Date Payoff Path */}
                <path d={targetPathD} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round" />

                {/* Interactive Touch Hit Zones (Bug #1 Fix: Use memoized chartPoints) */}
                {chartPoints.map((pt) => {
                  const isHovered = hoveredIndex === pt.index;

                  return (
                    <g key={pt.index}>
                      {isHovered && (
                        <>
                          <line x1={pt.cx} y1={padding.top} x2={pt.cx} y2={svgHeight - padding.bottom} stroke="rgba(255, 255, 255, 0.4)" strokeWidth="1" />
                          <circle cx={pt.cx} cy={pt.cyExpiry} r={5} fill="#10b981" />
                          <circle cx={pt.cx} cy={pt.cyTarget} r={5} fill="#d97706" />
                        </>
                      )}
                      <rect
                        x={pt.cx - 10}
                        y={padding.top}
                        width={20}
                        height={plotHeight}
                        fill="transparent"
                        className="cursor-pointer"
                        onTouchStart={() => {
                          setHoveredIndex(pt.index);
                          setTargetSpotPrice(pt.spot_price);
                        }}
                        onMouseEnter={() => setHoveredIndex(pt.index)}
                        onMouseLeave={() => setHoveredIndex(null)}
                        onClick={() => setTargetSpotPrice(pt.spot_price)}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden shadow-xs">
              <div className="max-h-72 overflow-y-auto font-sans text-xs no-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-[var(--qp-bg)] border-b border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Spot</th>
                      <th className="py-2.5 px-2">% Chg</th>
                      <th className="py-2.5 px-3 text-right">Target P&amp;L</th>
                      <th className="py-2.5 px-3 text-right">Expiry P&amp;L</th>
                      <th className="py-2.5 px-3 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--qp-border)]/60">
                    {payoff_curve.map((pt, i) => {
                      const isCurrent = Math.abs(pt.spot_price - underlyingSpot) < (underlyingSpot * 0.003);
                      return (
                        <tr
                          key={i}
                          onClick={() => setTargetSpotPrice(pt.spot_price)}
                          className={`hover:bg-[var(--qp-surface-hover)] cursor-pointer transition ${isCurrent ? 'bg-amber-500/10 font-bold' : ''}`}
                        >
                          <td className="py-2 px-3 text-[var(--qp-text)]">{currSym}{pt.spot_price.toLocaleString()}</td>
                          <td className="py-2 px-2 text-[var(--qp-text-muted)]">{pt.spot_diff_pct >= 0 ? `+${pt.spot_diff_pct}%` : `${pt.spot_diff_pct}%`}</td>
                          <td className={`py-2 px-3 text-right font-bold ${pt.target_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {pt.target_pnl >= 0 ? `+${formatCurr(pt.target_pnl)}` : formatCurr(pt.target_pnl)}
                          </td>
                          <td className={`py-2 px-3 text-right font-bold ${pt.expiry_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {pt.expiry_pnl >= 0 ? `+${formatCurr(pt.expiry_pnl)}` : formatCurr(pt.expiry_pnl)}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--qp-text-muted)]">{pt.delta !== undefined ? (pt.delta > 0 ? `+${pt.delta}` : pt.delta) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] font-sans text-[var(--qp-text-muted)] pt-1 border-t border-[var(--qp-border)]">
            <span>{currSym}{minPrice.toLocaleString()} (-8%)</span>
            <span className="text-emerald-400">&bull; Profit Zone</span>
            <span className="text-rose-400">&bull; Loss Zone</span>
            <span>{currSym}{maxPrice.toLocaleString()} (+8%)</span>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 3: SCENARIO SIMULATION (KOTAK NEO SCREENSHOT 4)
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'simulate' && (
        <div className="space-y-3 animate-fadeIn">
          {/* Active Result Banner */}
          {activePoint && (
            <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between shadow-xs">
              <div>
                <span className="text-xs text-[var(--qp-text-muted)] font-sans block">Simulated Outcome at Target Spot:</span>
                <span className="font-bold text-[var(--qp-text)] text-sm font-sans">
                  {currSym}{targetSpotPrice.toLocaleString()} ({targetDateLabel})
                </span>
              </div>
              <div className="text-right font-sans">
                <span className="text-xs text-[var(--qp-text-muted)] block">Expected Return:</span>
                <span className={`text-base font-bold ${activePoint.target_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {activePoint.target_pnl >= 0 ? `+${formatCurr(activePoint.target_pnl)}` : formatCurr(activePoint.target_pnl)}
                </span>
              </div>
            </div>
          )}

          {/* 3 Dedicated Stepper Cards */}
          <div className="space-y-3">
            {/* Target Spot Stepper */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--qp-text)] font-bold">Underlying Target Price</span>
                <button
                  type="button"
                  onClick={() => setTargetSpotPrice(underlyingSpot)}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-sans cursor-pointer transition"
                >
                  RESET
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setTargetSpotPrice((p) => Math.max(Math.round(underlyingSpot * 0.90), p - stepSize))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white cursor-pointer active:scale-95"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="text-center font-sans">
                  <span className="text-base font-bold text-[var(--qp-text)] block">
                    {currSym}{targetSpotPrice.toLocaleString()}
                  </span>
                  <span className="text-xs text-[var(--qp-text-muted)]">
                    {(((targetSpotPrice - underlyingSpot) / underlyingSpot) * 100).toFixed(1)}% from spot
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTargetSpotPrice((p) => Math.min(Math.round(underlyingSpot * 1.10), p + stepSize))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <input
                type="range"
                min={Math.round(underlyingSpot * 0.92)}
                max={Math.round(underlyingSpot * 1.08)}
                step={stepSize}
                value={targetSpotPrice}
                onChange={(e) => setTargetSpotPrice(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer h-2 bg-[var(--qp-bg)] rounded-lg appearance-none mt-2"
              />
            </div>

            {/* Target Date Stepper */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--qp-text)] font-bold">Target Date &amp; Time ({totalDte}D to Expiry)</span>
                <button
                  type="button"
                  onClick={() => setTargetDaysHeld(0)}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-sans cursor-pointer transition"
                >
                  RESET
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={targetDaysHeld <= 0}
                  onClick={() => setTargetDaysHeld((d) => Math.max(0, d - 1))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white disabled:opacity-30 cursor-pointer active:scale-95"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="text-center font-sans">
                  <span className="text-base font-bold text-emerald-400 block">{targetDateLabel}</span>
                  <span className="text-xs text-[var(--qp-text-muted)]">{targetDaysHeld === 0 ? 'Today (0 days theta decay)' : `${targetDaysHeld} days theta decay`}</span>
                </div>
                <button
                  type="button"
                  disabled={targetDaysHeld >= totalDte}
                  onClick={() => setTargetDaysHeld((d) => Math.min(totalDte, d + 1))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white disabled:opacity-30 cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <input
                type="range"
                min={0}
                max={totalDte}
                step={1}
                value={targetDaysHeld}
                onChange={(e) => setTargetDaysHeld(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer h-2 bg-[var(--qp-bg)] rounded-lg appearance-none mt-2"
              />
            </div>

            {/* IV Offset Stepper */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--qp-text)] font-bold">Implied Volatility (IV) Offset</span>
                <button
                  type="button"
                  onClick={() => setIvShiftPct(0)}
                  className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-sans cursor-pointer transition"
                >
                  RESET
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIvShiftPct((iv) => Math.max(-15, iv - 1))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white cursor-pointer active:scale-95"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="text-center font-sans">
                  <span className="text-base font-bold text-[var(--qp-text)] block">
                    {ivShiftPct > 0 ? `+${ivShiftPct}%` : `${ivShiftPct}%`}
                  </span>
                  <span className="text-xs text-[var(--qp-text-muted)]">{ivShiftPct === 0 ? 'Baseline Implied Vol' : ivShiftPct > 0 ? 'Vega Spike' : 'Vega Crush'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIvShiftPct((iv) => Math.min(15, iv + 1))}
                  className="w-11 h-11 flex items-center justify-center rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[var(--qp-text)] hover:text-white cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <input
                type="range"
                min={-15}
                max={15}
                step={1}
                value={ivShiftPct}
                onChange={(e) => setIvShiftPct(Number(e.target.value))}
                className="w-full accent-zinc-400 cursor-pointer h-2 bg-[var(--qp-bg)] rounded-lg appearance-none mt-2"
              />
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          SUB-TAB 4: GREEKS MATRIX
          ───────────────────────────────────────────────────────────── */}
      {activeSubTab === 'greeks' && (
        <div className="space-y-3 animate-fadeIn">
          {/* 4 Net Greeks Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 shadow-xs">
              <span className="text-[10px] text-[var(--qp-text-dim)] block font-sans">Net Delta</span>
              <span className={`text-base font-bold font-sans ${net_delta > 0.1 ? 'text-emerald-400' : net_delta < -0.1 ? 'text-rose-400' : 'text-[var(--qp-text)]'}`}>
                {net_delta > 0 ? `+${net_delta}` : net_delta}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 shadow-xs">
              <span className="text-[10px] text-[var(--qp-text-dim)] block font-sans">Net Theta</span>
              <span className={`text-base font-bold font-sans ${net_theta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {net_theta >= 0 ? `+${formatCurr(net_theta)}/d` : `${formatCurr(net_theta)}/d`}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 shadow-xs">
              <span className="text-[10px] text-[var(--qp-text-dim)] block font-sans">Net Vega</span>
              <span className="text-base font-bold font-sans text-[var(--qp-text)]">
                {net_vega >= 0 ? `+${formatCurr(net_vega)}` : formatCurr(net_vega)}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 shadow-xs">
              <span className="text-[10px] text-[var(--qp-text-dim)] block font-sans">Net Gamma</span>
              <span className="text-base font-bold font-sans text-[var(--qp-text)]">
                {net_gamma > 0 ? `+${net_gamma}` : net_gamma}
              </span>
            </div>
          </div>

          {/* Per-Leg Detailed Breakdown */}
          <div className="rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] overflow-hidden shadow-xs">
            <div className="p-3.5 border-b border-[var(--qp-border)] text-xs font-bold text-[var(--qp-text)]">
              Leg-Level Risk Breakdown
            </div>
            <div className="overflow-x-auto no-scrollbar font-sans text-xs">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--qp-bg)] border-b border-[var(--qp-border)] text-[10px] text-[var(--qp-text-muted)] uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Leg</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3 text-right">Delta</th>
                    <th className="py-2.5 px-3 text-right">Theta/d</th>
                    <th className="py-2.5 px-3 text-right">Vega</th>
                    <th className="py-2.5 px-3 text-right">IV%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--qp-border)]/60">
                  {legs.map((l, i) => (
                    <tr key={l.id || i} className="hover:bg-[var(--qp-surface-hover)] transition">
                      <td className="py-2.5 px-3 font-bold text-[var(--qp-text)]">{l.strike}</td>
                      <td className="py-2.5 px-3 text-[var(--qp-text-muted)]">{l.type === 'CALL' ? 'CE' : 'PE'}</td>
                      <td className={`py-2.5 px-3 font-bold ${l.action === 'BUY' ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {l.action} {l.lots}L
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--qp-text)]">{l.delta ?? '—'}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-400">{l.theta ? `${formatCurr(l.theta)}` : '—'}</td>
                      <td className="py-2.5 px-3 text-right text-[var(--qp-text)]">{l.vega ? `${formatCurr(l.vega)}` : '—'}</td>
                      <td className="py-2.5 px-3 text-right text-[var(--qp-text-muted)]">{l.iv || 15}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          8. BOTTOM STICKY STRATEGY BAR
          ───────────────────────────────────────────────────────────── */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-between flex-wrap gap-2 text-xs shadow-xs">
        <div>
          <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">Strategy LTP:</span>
          <span className="text-sm sm:text-base font-bold text-[var(--qp-text)] font-sans">
            {net_premium >= 0 ? `+${formatCurr(net_premium)}` : formatCurr(net_premium)}{' '}
            <span className="text-[10px] sm:text-xs text-[var(--qp-text-dim)] font-normal">
              ({effectiveNetPremiumPts != null ? `${effectiveNetPremiumPts > 0 ? '+' : ''}${effectiveNetPremiumPts} pts ` : ''}{net_premium >= 0 ? 'Net Credit' : 'Net Debit'})
            </span>
          </span>
        </div>

        <div className="text-right">
          <span className="text-[10px] text-[var(--qp-text-muted)] block font-sans">Estimated Margin:</span>
          <span className="text-sm sm:text-base font-bold text-amber-400 font-sans">
            {formatCurr(estimated_margin)}
          </span>
        </div>
      </div>
    </div>
  );
}

export default OptionsPayoffChart;
