/** Same-expiry option-structure pricing; values are modelled, never chain quotes. */
import { getUsRegularSessionUtc } from './market-hours';
export interface OptionLegDefinition {
  legId: string;
  instrumentType: 'CE' | 'PE';
  action: 'BUY' | 'SELL';
  strike: number;
  expiry: string;
  lotMultiplier: number;
  strikeMode: string;
  strikeOffsetPoints: number;
}
export type OptionStructure = 'SINGLE_OPTION' | 'VERTICAL' | 'STRADDLE' | 'STRANGLE' | 'IRON_CONDOR' | 'IRON_BUTTERFLY';
export interface OptionPosition {
  symbol: string;
  structure: OptionStructure;
  legs: OptionLegDefinition[];
  iv: number;
  rate: number;
  entryDteDays: number;
  /** First instant at which the modelled contract must be settled. */
  expiryTimestampMs: number;
  entryTimestampMs: number;
  entrySpot: number;
  entryPremiums: number[];
  entryDebit: number;
  entryCredit: number;
  entryCostToClose: number;
  netPositionType: 'CREDIT' | 'DEBIT';
}
export class UnsupportedExecutionStructureError extends Error {
  readonly status = 422;
  readonly statusCode = 422;
  constructor(message: string) { super(message); this.name = 'UnsupportedExecutionStructureError'; }
}
export type PriceOption = (spot: number, strike: number, dteDays: number, iv: number, optionType: 'CE' | 'PE', rate: number) => number;
const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
};
export const executionLegType = (leg: any): string => {
  const value = String(leg?.instrument_type || leg?.option_type || leg?.type || '').toUpperCase();
  return ['CE', 'CALL', 'CALL_OPTION'].includes(value) ? 'CE' : ['PE', 'PUT', 'PUT_OPTION'].includes(value) ? 'PE' : value;
};
const action = (leg: any): string => String(leg?.action || leg?.side || leg?.position || '').toUpperCase();
export const configuredExecutionLegs = (spec: any): any[] => Array.isArray(spec?.execution_legs) && spec.execution_legs.length ? spec.execution_legs : Array.isArray(spec?.legs) ? spec.legs : [];
const description = (spec: any): string => [spec?.meta?.archetype, spec?.meta?.name, spec?.meta?.description, spec?.description, spec?.meta?.prompt, spec?.prompt, spec?.strategyType].filter(Boolean).join(' ').toUpperCase();
export const optionLegExpiry = (leg: any): string => String(leg?.expiry ?? leg?.expiration ?? leg?.expiry_date ?? leg?.expiration_date ?? leg?.expiryDate ?? leg?.expirationDate ?? leg?.expiry_preference ?? 'DEFAULT').toUpperCase();
function canonicalExpiry(leg: any): string {
  return optionLegExpiry(leg);
}

export function assertSupportedExecutionSpec(spec: any): void {
  const text = description(spec);
  const assetClass = String(spec?.market?.asset_class || spec?.asset_class || spec?.market?.instrument_type || '').toUpperCase();
  const symbols = Array.isArray(spec?.market?.symbols) ? [...new Set(spec.market.symbols.map((s: unknown) => String(s).trim().toUpperCase()).filter(Boolean))] : [];
  const unsupported: Array<[RegExp, string]> = [
    [/CALENDAR|DIAGONAL/, 'Calendar/diagonal structures are unsupported; every option leg must share one expiry.'],
    [/COVERED[_ ]CALL|COVERED[_ ]COMBO|COVERED[_ ]PUT/, 'Covered stock/option combinations are unsupported in the single-underlying local backtest.'],
    [/PROTECTIVE[_ ]COLLAR|\bCOLLAR\b/, 'Collar structures are unsupported in the local backtest.'],
    [/CASH[_ ]SECURED|\bWHEEL\b/, 'Cash-secured assignment and wheel strategies are unsupported in the local backtest.'],
    [/PAIRS?_TRADING|STATISTICAL_PAIRS|CASH[_ ]FUTURES|BASIS_(?:ARB|CARRY)|ARBITRAGE/, 'Multi-instrument arbitrage is unsupported by the single-candle-series local backtest.'],
    [/RATIO[_ ]SPREAD|JADE[_ ]LIZARD|BROKEN[_ ]WING/, 'Unbalanced/ratio option structures are unsupported.'],
  ];
  for (const [pattern, message] of unsupported) if (pattern.test(text) || pattern.test(assetClass)) throw new UnsupportedExecutionStructureError(message);
  if (symbols.length > 1 || /ROTATION|MULTI[_ ]ASSET|PORTFOLIO/.test(assetClass) || /RISK[_ ]PARITY|ETF[_ ]ROTATION/.test(text)) throw new UnsupportedExecutionStructureError('Multi-asset/portfolio strategies are unsupported by the single-candle-series local backtest.');
  const legs = configuredExecutionLegs(spec);
  if (/\bIRON[_ ]CONDOR\b|\bIRON[_ ]BUTTERFLY\b|\bIRON[_ ]FLY\b/.test(text) && !(legs.length === 4 && legs.every(leg => ['CE', 'PE'].includes(executionLegType(leg))))) {
    throw new UnsupportedExecutionStructureError('Iron condor/butterfly execution requires exactly four explicit option legs (2 CE + 2 PE).');
  }
  const isIronStructure = /\bIRON[_ ]CONDOR\b|\bIRON[_ ]BUTTERFLY\b|\bIRON[_ ]FLY\b/.test(text);
  if (/VERTICAL|BULL[_ ]CALL|BEAR[_ ]CALL|BULL[_ ]PUT|BEAR[_ ]PUT|CREDIT[_ ]SPREAD|DEBIT[_ ]SPREAD/.test(text) && !isIronStructure && !(legs.length === 2 && legs.every(leg => ['CE', 'PE'].includes(executionLegType(leg))))) {
    throw new UnsupportedExecutionStructureError('Vertical/credit/debit spread execution requires exactly two same-type option legs.');
  }
  if (!legs.length) {
    if (/OPTIONS|STRADDLE|STRANGLE|CONDOR|BUTTERFLY|CREDIT[_ ]SPREAD|DEBIT[_ ]SPREAD/.test(assetClass) || /STRADDLE|STRANGLE|CONDOR|BUTTERFLY|CREDIT[_ ]SPREAD|DEBIT[_ ]SPREAD/.test(text)) {
      throw new UnsupportedExecutionStructureError('Option execution requires explicit option legs; refusing to fabricate a missing structure.');
    }
    return;
  }
  if (legs.length > 4) throw new UnsupportedExecutionStructureError(`Unsupported ${legs.length}-leg execution structure.`);
  const types = legs.map(executionLegType);
  const nonOptions = types.filter(type => !['CE', 'PE'].includes(type));
  if (nonOptions.length) {
    if (legs.length !== 1 || !['EQUITY', 'SPOT', 'FUTURES', 'FUT', 'PERPETUAL'].includes(nonOptions[0])) throw new UnsupportedExecutionStructureError('Mixed equity/future/option or multi-asset structures are unsupported.');
    if (!['BUY', 'SELL'].includes(action(legs[0]))) throw new UnsupportedExecutionStructureError('Underlying leg action must be BUY or SELL.');
    const multiplier = num(legs[0]?.lot_multiplier ?? legs[0]?.lots ?? 1);
    if (multiplier === null || multiplier <= 0) throw new UnsupportedExecutionStructureError('Underlying leg lot multiplier must be finite and positive.');
    return;
  }
  if (legs.some(leg => !['BUY', 'SELL'].includes(action(leg)))) throw new UnsupportedExecutionStructureError('Every option leg must explicitly specify BUY or SELL.');
  const expiries = new Set(legs.map(canonicalExpiry));
  if (expiries.size > 1) throw new UnsupportedExecutionStructureError(`Calendar/mismatched-expiry structures are unsupported; found ${[...expiries].join(', ')}.`);
  const dtes = new Set(legs.map(leg => leg?.dte_days ?? leg?.days_to_expiry ?? leg?.expiry_dte ?? leg?.expiry_selection?.dte_days).filter(value => value !== null && value !== undefined && value !== '').map(String));
  if (dtes.size > 1) throw new UnsupportedExecutionStructureError(`Calendar/mismatched-expiry DTE values are unsupported; found ${[...dtes].join(', ')}.`);
  const multipliers = legs.map(leg => num(leg?.lot_multiplier ?? leg?.lots ?? 1));
  if (multipliers.some(value => value === null || value <= 0 || !Number.isInteger(value))) throw new UnsupportedExecutionStructureError('Option leg lot multipliers must be positive integers.');
  if (new Set(multipliers).size > 1) throw new UnsupportedExecutionStructureError('Unbalanced option-leg lot multipliers are unsupported.');
  classifyOptionStructure(legs);
}

function classifyOptionStructure(legs: any[]): OptionStructure {
  const types = legs.map(executionLegType);
  const actions = legs.map(action);
  const ce = types.filter(type => type === 'CE').length;
  const pe = types.filter(type => type === 'PE').length;
  const buys = actions.filter(side => side === 'BUY').length;
  const sells = actions.filter(side => side === 'SELL').length;
  if (legs.length === 1 && ce + pe === 1) return 'SINGLE_OPTION';
  if (legs.length === 2 && ((ce === 2 || pe === 2) && buys === 1 && sells === 1)) return 'VERTICAL';
  if (legs.length === 2 && ce === 1 && pe === 1 && (buys === 2 || sells === 2)) return 'STRADDLE';
  if (legs.length === 4 && ce === 2 && pe === 2 && buys === 2 && sells === 2) return 'IRON_CONDOR';
  if (legs.length === 2 && ce === 2 || legs.length === 2 && pe === 2) throw new UnsupportedExecutionStructureError('Two same-type option legs must have opposite BUY/SELL actions to form a vertical.');
  if (legs.length === 2 && ce === 1 && pe === 1) throw new UnsupportedExecutionStructureError('A two-leg CE+PE structure must be a same-action straddle or strangle.');
  if (legs.length === 4) throw new UnsupportedExecutionStructureError('Four-leg structures require 2 CE + 2 PE with two buys and two sells (iron condor/butterfly).');
  throw new UnsupportedExecutionStructureError(`Unsupported ${legs.length}-leg option structure; expected a single option, vertical, straddle/strangle, or iron condor/butterfly.`);
}

function resolveUsMonthlyExpiryTimestamp(timestampMs: number, additionalMonths: number): number {
  const session = getUsRegularSessionUtc(new Date(timestampMs)).openUtc;
  let remainingMonths = additionalMonths;
  for (let monthsAhead = 0; monthsAhead < 14; monthsAhead++) {
    const targetMonth = new Date(Date.UTC(session.getUTCFullYear(), session.getUTCMonth() + monthsAhead, 1));
    const thirdFriday = new Date(Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), 15));
    thirdFriday.setUTCDate(15 + (5 - thirdFriday.getUTCDay() + 7) % 7);
    const expiry = getUsRegularSessionUtc(new Date(Date.UTC(thirdFriday.getUTCFullYear(), thirdFriday.getUTCMonth(), thirdFriday.getUTCDate(), 12))).closeUtc;
    if (expiry.getTime() < timestampMs) continue;
    if (remainingMonths-- > 0) continue;
    return expiry.getTime();
  }
  throw new UnsupportedExecutionStructureError('Unable to resolve a future US monthly option expiry.');
}

function expiryTimestampOverride(spec: any, legs: any[], timestampMs: number, isUs: boolean): number | null {
  const leg = legs[0] || {};
  const explicitExpiry = leg?.expiry ?? leg?.expiration ?? leg?.expiry_date ?? leg?.expiration_date ?? leg?.expiryDate ?? leg?.expirationDate ?? spec?.timeframe?.expiry_date;
  if (explicitExpiry && /^\d{4}-\d{2}-\d{2}$/.test(String(explicitExpiry))) {
    const text = String(explicitExpiry);
    const dateMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dateMatch) throw new UnsupportedExecutionStructureError(`Invalid option expiry "${text}"; use YYYY-MM-DD or a supported expiry preference.`);
    const expiryMs = isUs
      ? getUsRegularSessionUtc(new Date(Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), 12))).closeUtc.getTime()
      : Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]), 23, 59, 59);
    const parsed = new Date(Date.UTC(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3])));
    if (parsed.getUTCFullYear() !== Number(dateMatch[1]) || parsed.getUTCMonth() !== Number(dateMatch[2]) - 1 || parsed.getUTCDate() !== Number(dateMatch[3])) throw new UnsupportedExecutionStructureError(`Invalid option expiry date "${text}".`);
    return expiryMs;
  }
  if (isUs && explicitExpiry === 'CURRENT_MONTHLY') return resolveUsMonthlyExpiryTimestamp(timestampMs, 0);
  if (isUs && explicitExpiry === 'NEXT_MONTHLY') return resolveUsMonthlyExpiryTimestamp(timestampMs, 1);
  for (const candidate of [leg.dte_days, leg.days_to_expiry, leg.expiry_dte, leg.expiry_selection?.dte_days, spec?.timeframe?.dte_target, spec?.timeframe?.dte_days, spec?.market?.dte_target, spec?.expiry?.dte_days, spec?.expiry?.dte_target]) {
    const value = num(candidate);
    if (value !== null) {
      // A calendar DTE of zero means the current US session, not zero time
      // value at entry. The live remaining fraction is used for pricing.
      if (value === 0 && isUs) return getUsRegularSessionUtc(new Date(timestampMs)).closeUtc.getTime();
      return isUs ? timestampMs + value * 86400000 : value;
    }
  }
  return null;
}

function strikeOffset(leg: any, type: 'CE' | 'PE', mode: string): number {
  const selection = leg?.strike_selection || leg?.strikeSelection || {};
  const baseMode = mode.replace(/\d+$/, '');
  const level = mode.match(/(\d+)$/);
  const step = num(selection.strike_step ?? leg?.strike_step) ?? 1;
  let offset = num(selection.offset_points ?? selection.offset ?? selection.points ?? leg?.offset_points ?? leg?.strike_offset_points) ?? 0;
  if (level && ['OTM', 'ITM'].includes(baseMode) && num(selection.offset_points ?? leg?.offset_points) === null) offset = Number(level[1]) * step;
  if (baseMode === 'ATM') return 0;
  if (num(selection.offset_pct ?? selection.offset_percent ?? leg?.offset_pct) !== null) {
    const rawPercent = num(selection.offset_pct ?? selection.offset_percent ?? leg?.offset_pct)!;
    const pct = Math.abs(rawPercent) / 100;
    const unsigned = baseMode === 'OTM' || baseMode === 'ITM';
    const direction = rawPercent < 0 ? -1 : 1;
    if (baseMode === 'OTM') return (type === 'CE' ? 1 : -1) * pct;
    if (baseMode === 'ITM') return (type === 'CE' ? -1 : 1) * pct;
    if (baseMode === 'OFFSET_PCT') return direction * pct;
    return unsigned ? pct : offset;
  }
  if (baseMode === 'OTM') return type === 'CE' ? Math.abs(offset) : -Math.abs(offset);
  if (baseMode === 'ITM') return type === 'CE' ? -Math.abs(offset) : Math.abs(offset);
  if (['OFFSET_POINTS', 'FIXED_OFFSET', 'OFFSET_PCT'].includes(baseMode)) return offset;
  if (baseMode === 'DELTA_TARGET') {
    if (num(selection.offset_points ?? selection.offset ?? leg?.offset_points) === null) throw new UnsupportedExecutionStructureError('DELTA_TARGET requires an explicit strike or offset_points; no option chain/volatility surface is available to solve delta strikes.');
    return offset;
  }
  throw new UnsupportedExecutionStructureError(`Unsupported strike-selection mode "${mode}"; use an explicit strike or ATM/OTM/ITM point offset.`);
}
function resolveStrike(leg: any, spot: number, step: number): { strike: number; mode: string; offset: number } {
  const selection = leg?.strike_selection || leg?.strikeSelection || {};
  const explicit = num(leg?.strike ?? leg?.strike_price ?? leg?.strikePrice ?? selection.strike ?? selection.strike_price);
  if (explicit !== null) {
    if (explicit <= 0) throw new UnsupportedExecutionStructureError('Option strikes must be finite and positive.');
    return { strike: explicit, mode: 'EXPLICIT', offset: 0 };
  }
  const mode = String(selection.mode || leg?.strike_mode || 'ATM').toUpperCase();
  let offset = strikeOffset(leg, executionLegType(leg) as 'CE' | 'PE', mode);
  if (mode.replace(/\d+$/, '') === 'OFFSET_PCT' || num(selection.offset_pct ?? selection.offset_percent ?? leg?.offset_pct) !== null) {
    const pct = num(selection.offset_pct ?? selection.offset_percent ?? leg?.offset_pct);
    if (pct !== null) offset = mode.includes('OTM') || mode.includes('ITM') ? offset : pct / 100;
    offset *= spot;
  }
  const raw = Math.round(spot / step) * step + offset;
  return { strike: Math.max(step, Math.round(raw / step) * step), mode, offset };
}

export function createOptionPosition(spec: any, symbol: string, entrySpot: number, timestampMs: number, baseDteDays: number, isUs: boolean, priceOption: PriceOption): OptionPosition {
  const rawLegs = configuredExecutionLegs(spec);
  if (isUs) {
    const { openUtc, closeUtc } = getUsRegularSessionUtc(new Date(timestampMs));
    if (timestampMs < openUtc.getTime() || timestampMs >= closeUtc.getTime()) {
      throw new UnsupportedExecutionStructureError('US option entry must be inside the regular session, before its actual close (including early-close days).');
    }
  }
  if (!rawLegs.length) throw new UnsupportedExecutionStructureError('Option execution requires explicit legs; refusing to invent a default option or condor.');
  assertSupportedExecutionSpec(spec);
  let structure = classifyOptionStructure(rawLegs);
  const step = num(spec?.market?.strike_step ?? spec?.strike_step) ?? (/BANKNIFTY|SENSEX|BANKEX/.test(symbol.toUpperCase()) ? 100 : isUs ? 1 : 50);
  const iv = num(spec?.market?.iv ?? spec?.market?.implied_volatility ?? spec?.option_model?.iv ?? spec?.iv) ?? (/BANKNIFTY/.test(symbol.toUpperCase()) ? 0.15 : /SENSEX/.test(symbol.toUpperCase()) ? 0.13 : isUs ? 0.20 : 0.135);
  if (iv <= 0 || iv > 5) throw new UnsupportedExecutionStructureError('Option-model IV must be a positive annualized decimal no greater than 5.');
  const archetype = String(spec?.meta?.archetype || spec?.meta?.name || '').toUpperCase();
  const zeroDte = /0DTE|SAME[_ ]DAY/.test(archetype) || String(spec?.timeframe?.dte_target) === '0';
  const expiryPreference = canonicalExpiry(rawLegs[0]);
  const dteFromPreference = expiryPreference === 'CURRENT_MONTHLY' ? 30 : expiryPreference === 'NEXT_MONTHLY' ? 60 : expiryPreference === 'NEXT_WEEKLY' ? baseDteDays + 7 : baseDteDays;
  if (zeroDte && isUs) spec = { ...spec, timeframe: { ...spec.timeframe, dte_target: 0 } };
  const expiryTimestampMs = expiryTimestampOverride(spec, rawLegs, timestampMs, isUs) ?? (isUs && expiryPreference === 'CURRENT_MONTHLY' ? resolveUsMonthlyExpiryTimestamp(timestampMs, 0) : isUs && expiryPreference === 'NEXT_MONTHLY' ? resolveUsMonthlyExpiryTimestamp(timestampMs, 1) : timestampMs + dteFromPreference * 86400000);
  const entryDteDays = Math.max(0, (expiryTimestampMs - timestampMs) / 86400000);
  if (isUs && expiryTimestampMs <= timestampMs) throw new UnsupportedExecutionStructureError('The selected option expiry is not later than the entry timestamp.');
  if (!Number.isFinite(entryDteDays) || entryDteDays < 0) throw new UnsupportedExecutionStructureError('Option expiry DTE must be finite and non-negative.');
  const legs: OptionLegDefinition[] = rawLegs.map((leg, index) => {
    const resolved = resolveStrike(leg, entrySpot, step);
    // The option model values one multiplier-weighted structure. The outer
    // engine applies global position lots and the exchange multiplier once.
    return { legId: String(leg.leg_id || `L${index + 1}`), instrumentType: executionLegType(leg) as 'CE' | 'PE', action: action(leg) as 'BUY' | 'SELL', strike: resolved.strike, expiry: optionLegExpiry(leg), lotMultiplier: Number(leg.lot_multiplier ?? leg.lots ?? 1), strikeMode: resolved.mode, strikeOffsetPoints: resolved.offset };
  });
  if (structure === 'STRADDLE' && (legs[0].strike !== legs[1].strike || legs.some(leg => !['ATM', 'EXPLICIT'].includes(leg.strikeMode)))) structure = 'STRANGLE';
  if (structure === 'VERTICAL') {
    if (legs[0].strike === legs[1].strike) throw new UnsupportedExecutionStructureError('A vertical requires two different strikes at one expiry.');
    const width = Math.abs(legs[0].strike - legs[1].strike);
    if (Math.abs(legs[0].lotMultiplier) !== Math.abs(legs[1].lotMultiplier)) throw new UnsupportedExecutionStructureError('Vertical legs must have equal lot multipliers.');
    if (width <= 0) throw new UnsupportedExecutionStructureError('Vertical strike width must be positive.');
  }
  if (structure === 'IRON_CONDOR') {
    const shorts = legs.filter(leg => leg.action === 'SELL');
    if (shorts[0].strike === shorts[1].strike) structure = 'IRON_BUTTERFLY';
    for (const type of ['CE', 'PE'] as const) {
      const typed = legs.filter(leg => leg.instrumentType === type);
      if (typed[0].action === typed[1].action || typed[0].strike === typed[1].strike) throw new UnsupportedExecutionStructureError(`Iron ${type} legs must form a two-strike vertical with opposite actions.`);
      const bought = typed.find(leg => leg.action === 'BUY')!;
      const sold = typed.find(leg => leg.action === 'SELL')!;
      if (type === 'CE' && bought.strike < sold.strike || type === 'PE' && bought.strike > sold.strike) throw new UnsupportedExecutionStructureError(`Iron condor/butterfly ${type} long wing must protect the short strike, not create a ratio/backspread.`);
    }
  }
  const position: OptionPosition = { symbol, structure, legs, iv, rate: num(spec?.option_model?.risk_free_rate) ?? (isUs ? 0.045 : 0.065), entryDteDays, expiryTimestampMs, entryTimestampMs: timestampMs, entrySpot, entryPremiums: [], entryDebit: 0, entryCredit: 0, entryCostToClose: 0, netPositionType: 'DEBIT' };
  const entry = priceOptionLegs(position, entrySpot, timestampMs, priceOption);
  position.entryPremiums = entry.premiums;
  position.entryDebit = entry.debit;
  position.entryCredit = entry.credit;
  position.entryCostToClose = optionMarkToClose(position, entry.premiums);
  position.netPositionType = entry.credit > entry.debit ? 'CREDIT' : 'DEBIT';
  if (Math.abs(entry.credit - entry.debit) < 0.000001) throw new UnsupportedExecutionStructureError('Option structure has zero net model premium at entry; no executable credit/debit exists.');
  if (['IRON_CONDOR', 'IRON_BUTTERFLY'].includes(position.structure)) {
    const widths = (['CE', 'PE'] as const).map(type => {
      const strikes = legs.filter(leg => leg.instrumentType === type).map(leg => leg.strike);
      return Math.abs(strikes[0] - strikes[1]) * legs[0].lotMultiplier;
    });
    if (position.netPositionType === 'CREDIT' && position.entryCredit - position.entryDebit >= Math.max(...widths)) throw new UnsupportedExecutionStructureError('The iron structure credit exceeds its widest wing; check strike direction and offsets.');
  }
  return position;
}
export const currentOptionDte = (position: OptionPosition, timestampMs: number): number => Math.max(0, (position.expiryTimestampMs - timestampMs) / 86400000);
/** Signed premium cash flow using each leg's configured action: SELL +, BUY -. */
export function optionLiquidationCashFlow(position: OptionPosition, premiums: number[]): number {
  return position.legs.reduce((sum, leg, index) => sum + (leg.action === 'SELL' ? 1 : -1) * premiums[index] * leg.lotMultiplier, 0);
}
/** Cost to close: repurchasing shorts costs premium; selling longs returns premium. */
export function optionMarkToClose(position: OptionPosition, premiums: number[]): number {
  return optionLiquidationCashFlow(position, premiums);
}
/** Exact aggregate leg P&L: BUY current-entry; SELL entry-current. */
export function optionPositionPnl(position: OptionPosition, currentPremiums: number[]): number {
  return optionLiquidationCashFlow(position, position.entryPremiums) - optionLiquidationCashFlow(position, currentPremiums);
}
export function priceOptionLegs(position: OptionPosition, spot: number, timestampMs: number, priceOption: PriceOption): { premiums: number[]; costToClose: number; debit: number; credit: number; signedPnl: number; dteDays: number } {
  const dteDays = currentOptionDte(position, timestampMs);
  const premiums = position.legs.map(leg => {
    const intrinsic = leg.instrumentType === 'CE' ? Math.max(0, spot - leg.strike) : Math.max(0, leg.strike - spot);
    const premium = dteDays <= 0 ? intrinsic : priceOption(spot, leg.strike, dteDays, position.iv, leg.instrumentType, position.rate);
    if (!Number.isFinite(premium) || premium < 0) throw new Error('Black-Scholes model returned an invalid option premium.');
    return premium;
  });
  let debit = 0, credit = 0;
  position.legs.forEach((leg, index) => {
    if (leg.action === 'BUY') debit += premiums[index] * leg.lotMultiplier; else credit += premiums[index] * leg.lotMultiplier;
  });
  return { premiums, costToClose: optionMarkToClose(position, premiums), debit, credit, signedPnl: optionPositionPnl(position, premiums), dteDays };
}
export function optionPayoffBounds(position: OptionPosition): { maxProfitPerLot: number | null; maxLossPerLot: number | null } {
  if (position.structure === 'VERTICAL') {
    const width = Math.abs(position.legs[0].strike - position.legs[1].strike) * position.legs[0].lotMultiplier;
    const credit = Math.max(0, position.entryCredit - position.entryDebit);
    const debit = Math.max(0, position.entryDebit - position.entryCredit);
    return position.netPositionType === 'CREDIT' ? { maxProfitPerLot: credit, maxLossPerLot: Math.max(0, width - credit) } : { maxProfitPerLot: Math.max(0, width - debit), maxLossPerLot: debit };
  }
  if (['IRON_CONDOR', 'IRON_BUTTERFLY'].includes(position.structure)) {
    const widths = (['CE', 'PE'] as const).map(type => { const strikes = position.legs.filter(leg => leg.instrumentType === type).map(leg => leg.strike); return Math.abs(strikes[0] - strikes[1]) * position.legs[0].lotMultiplier; });
    const credit = Math.max(0, position.entryCredit - position.entryDebit);
    const debit = Math.max(0, position.entryDebit - position.entryCredit);
    if (position.netPositionType === 'CREDIT') return { maxProfitPerLot: credit, maxLossPerLot: Math.max(0, Math.max(...widths) - credit) };
    if (widths[0] !== widths[1]) return { maxProfitPerLot: null, maxLossPerLot: null };
    return { maxProfitPerLot: Math.max(0, widths[0] - debit), maxLossPerLot: debit };
  }
  if (position.legs.every(leg => leg.action === 'BUY')) {
    const debit = position.entryPremiums.reduce((sum, premium, index) => sum + premium * position.legs[index].lotMultiplier, 0);
    return { maxProfitPerLot: position.legs.some(leg => leg.instrumentType === 'CE') ? null : Math.max(0, Math.min(...position.legs.map(leg => leg.strike)) * position.legs[0].lotMultiplier - debit), maxLossPerLot: debit };
  }
  return { maxProfitPerLot: null, maxLossPerLot: null };
}
