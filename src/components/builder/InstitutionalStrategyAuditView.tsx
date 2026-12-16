'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { isAzureAuditEnabled, getInstitutionalTierConfig } from '@/lib/institutional-tier';

type JsonObject = Record<string, unknown>;
type CheckStatus = 'PASS' | 'FAIL' | 'NOT_EVALUATED';
type Metric = { value: number | null; unit: string; status: 'COMPUTED' | 'NOT_EVALUATED'; basis: string };
type Check = { id: string; pillar: string; status: CheckStatus; title: string; detail: string; plain_english: string; remediation: string; evidence?: JsonObject; line?: number; snippet?: string };
type RiskFlag = { code: string; severity: string; title: string; description: string; plain_english?: string; remediation?: string; line?: number; snippet?: string };
type Scenario = { scenario: string; start: string; end: string; status: Metric['status']; basis: string; max_drawdown_pct: number | null; net_pnl_inr: number | null; cost_inr: number | null; slippage_inr: number | null; gap_breaches: number | null; trades: number | null };
type AuditReport = {
  schema_version: 2;
  engine: 'TYPESCRIPT' | 'PYTHON';
  strategy_name: string; symbol: string | null; timeframe: string | null; audited_at: string;
  checks: Check[]; metrics: Record<string, Metric>; risk_flags: RiskFlag[]; stress_scenarios: Scenario[];
  score: { value: number | null; earned_points: number; coverage_pct: number; pillars: { id: string; label: string; weight: number; passed: number; evaluated: number; total: number; points: number }[] };
  collinearity?: { labels: string[]; pearson: (number | null)[][] | null; spearman: (number | null)[][] | null; vif: Record<string, number | null> | { label: string; value: number | null; redundant: boolean }[]; pc1_variance_pct: number | null; samples: number; basis: string; status?: CheckStatus; redundancy?: boolean; constant_series?: string[]; constant_columns?: string[] };
  causality?: JsonObject;
  limitations: string[]; llm_commentary: string | null;
};

interface Props {
  // Builder configurations are heterogeneous; preserve the existing public call contract.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  strategyConfig: any;
  onUpgradeClick?: () => void;
  onApplyStrategyFix?: (updatedConfig: JsonObject) => void | Promise<void>;
}

const EVIDENCE_FIELDS = ['dag', 'candles', 'execution', 'fee_schedule', 'statistics', 'indicator_series', 'trades', 'fills'] as const;
const CONTROL_FIELDS = new Set(['user_tier', 'tier', 'tier_status', 'deep_audit', 'consent', 'llm_consent', 'enable_llm', 'allow_platform_keys', 'user_api_key', 'api_key', 'apiKey', 'authorization', 'cookie', 'password', 'access_token', 'refresh_token', '__proto__', 'constructor', 'prototype']);
const card = 'min-w-0 rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] p-5 sm:p-6';
const button = 'min-h-11 rounded-lg border border-[var(--qp-border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--qp-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600';
const codeStyle = 'min-w-0 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--qp-bg)] p-4 font-mono text-xs leading-6';
const cell = 'border-b border-[var(--qp-border)] px-3 py-3 align-top';

// Schema notation, deliberately not runnable sample data or fabricated observations.
const EVIDENCE_SHAPE = `All fields are optional; supply only measured evidence and explicit assumptions.
{
  dag: { nodes: [{ id: string, op: supported_op, inputs?: string[],
    field?: "open"|"high"|"low"|"close"|"volume", value?: finite_number,
    period?: integer_1_to_500, bars?: integer_0_to_10000 }],
    entry: boolean_node_id, exit: boolean_node_id },
  execution: { timing: "next_bar_open", side: "LONG"|"SHORT",
    quantity: positive_number, initial_capital: positive_number,
    slippage_bps: number_0_to_9999,
    stop_loss_pct?: positive_percentage_points_below_100,
    target_pct?: positive_percentage_points_below_100 },
  candles: { source: string, symbol: matching_strategy_symbol,
    timeframe: "1m"|"15m", bars: [{ time: ISO_timestamp_with_timezone_and_seconds,
    open: positive_number, high: positive_number, low: positive_number,
    close: positive_number, volume: nonnegative_number }] },
  fee_schedule: { source: string, effective_from: "YYYY-MM-DD",
    effective_to: "YYYY-MM-DD", segment: string, exchange: string,
    brokerage_rate: rate_0_to_1, brokerage_cap_inr: nonnegative_number,
    stt_buy_rate: rate_0_to_1, stt_sell_rate: rate_0_to_1,
    stamp_buy_rate: rate_0_to_1, exchange_rate: rate_0_to_1,
    sebi_rate: rate_0_to_1, gst_rate: rate_0_to_1 },
  statistics: { net_returns: finite_numbers_at_least_minus_1[],
    periods_per_year: positive_number, risk_free_annual: number_above_minus_1,
    trial_sharpes?: comparable_periodic_trial_sharpes[] },
  indicator_series: { source: string, timestamps: increasing_ISO_timestamps[],
    values: { indicator_name: aligned_finite_numbers_or_null[] } },
  trades: [{ gross_pnl: finite_number, cost_inr: nonnegative_number }],
  fills: [{ time: ISO_timestamp_with_timezone_and_seconds, side: "BUY"|"SELL",
    quantity: positive_number, price: positive_number,
    reference_price?: positive_number }]
}
Supported DAG operations and input counts:
field/constant: 0; lag/sma/ema/not: 1;
gt/lt/gte/lte/and/or/add/sub/mul/div: 2.
Unique node IDs, no cycles, valid input types, boolean entry/exit.
Candles: coherent OHLC and strictly increasing timestamps, no duplicates.
Indicators: 1-20 aligned columns; redundancy needs at least 2 nonconstant
columns and max(20, column_count + 2) complete rows.
Maximum 100 DAG nodes, 10,000 observations per array, 1,000 trial Sharpes;
the complete request must fit within 2 MB. Server validates all constraints.`;

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatNumber(value: unknown, digits = 2): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-IN', { maximumFractionDigits: digits }) : 'N/A';
}

function statusLabel(status: string): string {
  return ({ PASS: 'Pass', FAIL: 'Fail', NOT_EVALUATED: 'Not evaluated', COMPUTED: 'Computed' } as Record<string, string>)[status] ?? status;
}

function Status({ value }: { value: string }) {
  return <span className={`inline-block rounded-md border px-2 py-1 text-xs font-semibold ${value === 'FAIL' ? 'border-rose-600 text-rose-700 dark:text-rose-300' : value === 'PASS' ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300' : 'border-[var(--qp-border-hover)] text-[var(--qp-text-muted)]'}`}>{statusLabel(value)}</span>;
}

function evidenceObject(value: unknown, name: string): JsonObject {
  if (!isObject(value)) throw new Error(`${name} must be a JSON object, not an array or null.`);
  const unknown = Object.keys(value).filter(key => !EVIDENCE_FIELDS.includes(key as typeof EVIDENCE_FIELDS[number]));
  if (unknown.length) throw new Error(`${name} contains unsupported fields: ${unknown.join(', ')}. Evidence cannot set metadata, keys, consent or access controls.`);
  for (const [key, item] of Object.entries(value)) {
    if (key === 'trades' || key === 'fills') {
      if (!Array.isArray(item) || !item.every(isObject)) throw new Error(`${name}.${key} must be an array of objects.`);
      if (key === 'trades' && !item.every(t => typeof t.gross_pnl === 'number' && Number.isFinite(t.gross_pnl) && typeof t.cost_inr === 'number' && Number.isFinite(t.cost_inr) && t.cost_inr >= 0)) {
        throw new Error('Every evidence trade requires finite gross_pnl and nonnegative cost_inr. Builder pnl is not assumed to be gross PnL.');
      }
    } else if (!isObject(item)) throw new Error(`${name}.${key} must be an object.`);
  }
  return value;
}

export function InstitutionalStrategyAuditView({ strategyConfig, onUpgradeClick, onApplyStrategyFix }: Props) {
  const id = useId();
  const [evidenceText, setEvidenceText] = useState('');
  const [deepAudit, setDeepAudit] = useState(false);
  const [consent, setConsent] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [keyRevision, setKeyRevision] = useState(0);
  const [technical, setTechnical] = useState(false);
  const [result, setResult] = useState<{ report: AuditReport; source: string; snapshot: string; requestId: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [notice, setNotice] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [applying, setApplying] = useState(false);
  const requestId = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);
  const committedSnapshot = useRef<string | null>(null);
  const tierConfig = getInstitutionalTierConfig();

  let config: JsonObject = {};
  let configJSON = '';
  let inputError = '';
  let imported: JsonObject = {};
  let suppliedEvidence: JsonObject = {};
  let payload: JsonObject = {};
  try {
    if (strategyConfig != null && !isObject(strategyConfig)) throw new Error('Strategy configuration must be an object.');
    // Keep the full strategy as context, but never inherit credentials or client access claims.
    configJSON = JSON.stringify(strategyConfig ?? {}, (key, value: unknown) => {
      if (CONTROL_FIELDS.has(key)) return undefined;
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Strategy contains a nonfinite number.');
      return value;
    });
    config = JSON.parse(configJSON) as JsonObject;
    if (config.audit_evidence !== undefined) suppliedEvidence = evidenceObject(config.audit_evidence, 'strategyConfig.audit_evidence');
    if (evidenceText.trim()) imported = evidenceObject(JSON.parse(evidenceText), 'Imported evidence');
    const meta = isObject(config.meta) ? config.meta : {};
    const market = isObject(config.market) ? config.market : {};
    const timeframe = isObject(config.timeframe) ? config.timeframe.candle_interval : config.timeframe;
    payload = {
      strategy: config,
      strategy_name: config.strategy_name || config.strategyName || meta.name,
      symbol: config.symbol || (Array.isArray(market.symbols) ? market.symbols[0] : undefined),
      timeframe: timeframe || config.timeframeDisplay,
      ...(config.python_code !== undefined ? { python_code: config.python_code } : {}),
    };
    for (const field of EVIDENCE_FIELDS) {
      // Builder trades contain pnl, not the audit's explicit gross_pnl/cost_inr contract.
      if (field !== 'trades' && config[field] !== undefined) payload[field] = config[field];
    }
    Object.assign(payload, suppliedEvidence, imported);
    if (payload.timeframe !== undefined && payload.timeframe !== '1m' && payload.timeframe !== '15m') throw new Error('The audit accepts only 1m or 15m timeframes. The strategy timeframe has not been substituted.');
  } catch (cause) {
    inputError = cause instanceof Error ? cause.message : 'Unable to serialize strategy or parse evidence JSON.';
  }

  // Include all strategy contents, not just symbol. Credentials never enter report snapshots.
  const snapshot = JSON.stringify([configJSON, evidenceText, deepAudit, consent, keyRevision, inputError]);
  const report = result?.snapshot === snapshot ? result.report : null;
  const source = report ? result?.source : null;
  const hasInput = Object.keys(config).length > 0 || Object.keys(imported).length > 0;
  const isCurrentInput = (expected: string) => committedSnapshot.current === expected;
  const [previousSnapshot, setPreviousSnapshot] = useState(snapshot);

  // Reset input-bound state during render so old success/error text never paints.
  if (previousSnapshot !== snapshot) {
    setPreviousSnapshot(snapshot);
    setPending(false);
    setResult(null);
    setError('');
    setAccessDenied(false);
    setNotice('');
    setCopyFeedback('');
    setConfirmed(false);
  }

  // Abort at commit, before a resolved request can publish a previous input's report.
  useLayoutEffect(() => {
    committedSnapshot.current = snapshot;
    activeRequest.current?.abort();
    requestId.current += 1;
    return () => {
      committedSnapshot.current = null;
      activeRequest.current?.abort();
      requestId.current += 1;
    };
  }, [snapshot]);

  async function copyText(text: string, label: string) {
    const expected = snapshot;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      if (isCurrentInput(expected)) setCopyFeedback(`${label} copied. No strategy changes were applied.`);
    } catch {
      if (isCurrentInput(expected)) setCopyFeedback('Copy failed. Select and copy the visible snippet manually; clipboard access may require HTTPS or browser permission.');
    }
  }

  async function runAudit() {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const currentId = ++requestId.current;
    const expected = snapshot;
    const current = () => !controller.signal.aborted && currentId === requestId.current && isCurrentInput(expected);
    setResult(null);
    setError('');
    setNotice('');
    setCopyFeedback('');
    setAccessDenied(false);
    setConfirmed(false);
    if (inputError || !hasInput) { setError(inputError || 'Supply a strategy or audit evidence before running.'); return; }
    if (deepAudit && consent && !apiKey.trim()) { setError('Enter your own API key or turn off LLM commentary consent.'); return; }
    setPending(true);
    const timeout = setTimeout(() => controller.abort('timeout'), 20000);
    try {
      const body = JSON.stringify({ ...payload, deep_audit: deepAudit, consent: deepAudit && consent, ...(deepAudit && consent ? { user_api_key: apiKey.trim() } : {}) });
      if (new TextEncoder().encode(body).byteLength > 2 * 1024 * 1024) throw new Error('The complete request exceeds 2 MB. Reduce the supplied evidence before running.');
      const response = await fetch('/api/committee', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal });
      const data: unknown = await response.json();
      if (!current()) return;
      if (!response.ok) {
        setAccessDenied(response.status === 401 || response.status === 403);
        throw new Error(isObject(data) && typeof data.error === 'string' ? data.error : `Audit request failed (${response.status}).`);
      }
      if (!isObject(data) || !isObject(data.audit) || data.audit.schema_version !== 2 || !Array.isArray(data.audit.checks) || data.audit.checks.length !== 10 || !isObject(data.audit.metrics) || !isObject(data.audit.score) || !Array.isArray(data.audit.score.pillars) || !Array.isArray(data.audit.risk_flags) || !Array.isArray(data.audit.stress_scenarios) || !Array.isArray(data.audit.limitations) || !['TYPESCRIPT', 'PYTHON'].includes(String(data.audit.engine)) || !['NATIVE_AUDIT', 'NATIVE_FALLBACK', 'PYTHON_AUDIT'].includes(String(data.source))) {
        throw new Error('The service returned an incompatible report. No audit result is displayed.');
      }
      setResult({ report: data.audit as unknown as AuditReport, source: String(data.source), snapshot: expected, requestId: currentId });
      setNotice('Audit complete for this input snapshot. Read evidence coverage and limitations before interpreting results.');
    } catch (cause) {
      if (currentId !== requestId.current || !isCurrentInput(expected)) return;
      if (controller.signal.aborted && controller.signal.reason !== 'timeout') return;
      const message = controller.signal.reason === 'timeout' ? 'Audit request timed out. No result was retained; try again.' : cause instanceof Error ? cause.message : 'Audit request failed. Try again.';
      setError(apiKey ? message.split(apiKey).join('[REDACTED]') : message);
      setResult(null);
    } finally {
      clearTimeout(timeout);
      if (currentId === requestId.current && isCurrentInput(expected)) setPending(false);
    }
  }

  const execution = isObject(payload.execution) ? payload.execution : {};
  const proposeTiming = isObject(payload.dag) && execution.timing === undefined && !inputError;
  const fixInEvidence = Object.hasOwn(suppliedEvidence, 'execution');
  const fixPath = fixInEvidence ? 'audit_evidence.execution.timing' : 'execution.timing';
  const timingSnippet = JSON.stringify(fixInEvidence ? { audit_evidence: { execution: { timing: 'next_bar_open' } } } : { execution: { timing: 'next_bar_open' } }, null, 2);
  const finiteWithin = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
  const safeTimingFix = proposeTiming && !Object.hasOwn(imported, 'execution') && !Object.hasOwn(imported, 'dag') &&
    (execution.side === 'LONG' || execution.side === 'SHORT') && finiteWithin(execution.quantity, Number.MIN_VALUE, 1e12) &&
    finiteWithin(execution.initial_capital, Number.MIN_VALUE, 1e18) && finiteWithin(execution.slippage_bps, 0, 9999) &&
    ['stop_loss_pct', 'target_pct'].every(key => execution[key] === undefined || finiteWithin(execution[key], Number.MIN_VALUE, 99.999)) &&
    Object.keys(execution).every(key => ['side', 'quantity', 'initial_capital', 'slippage_bps', 'stop_loss_pct', 'target_pct'].includes(key));

  async function applyTimingFix() {
    if (!onApplyStrategyFix || !safeTimingFix || !confirmed || applying) return;
    const expected = snapshot;
    activeRequest.current?.abort();
    requestId.current += 1;
    setPending(false);
    setResult(null);
    setError('');
    setNotice('');
    setApplying(true);
    try {
      const updated = structuredClone(strategyConfig);
      if (fixInEvidence) updated.audit_evidence.execution = { ...updated.audit_evidence.execution, timing: 'next_bar_open' };
      else updated.execution = { ...updated.execution, timing: 'next_bar_open' };
      await onApplyStrategyFix(updated);
      if (isCurrentInput(expected)) setNotice('Proposed timing change sent to the builder. No report is retained. Verify the updated configuration, then run a new audit; the callback is not proof of live deployment.');
    } catch {
      if (isCurrentInput(expected)) setError('The builder callback failed. Verify the strategy in the builder before retrying; no valid audit report is retained.');
    } finally {
      setApplying(false);
      setConfirmed(false);
    }
  }

  const rawCollinearity = report?.collinearity;
  // Both deployed engines use schema v2, but Python emits labeled VIF rows.
  const collinearity = rawCollinearity ? {
    ...rawCollinearity,
    status: rawCollinearity.status ?? report?.checks.find(check => check.id === 'indicator_independence')?.status ?? 'NOT_EVALUATED',
    vif: Array.isArray(rawCollinearity.vif) ? Object.fromEntries(rawCollinearity.vif.map(row => [row.label, row.value])) : rawCollinearity.vif,
    redundancy: rawCollinearity.redundancy ?? (Array.isArray(rawCollinearity.vif) ? rawCollinearity.vif.some(row => row.redundant) : undefined),
    constant_series: rawCollinearity.constant_series ?? rawCollinearity.constant_columns,
  } : undefined;
  const pythonPresent = payload.python_code !== undefined;

  return (
    <section aria-label="Strategy evidence audit" className="min-w-0 space-y-6 text-sm leading-6 text-[var(--qp-text)]">
      <header className={card}>
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[var(--qp-text-muted)]">Strategy quality assurance</p>
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
          <div className="min-w-0 max-w-2xl">
            <h2 className="text-xl font-bold sm:text-2xl">Evidence before confidence</h2>
            <p className="mt-3 text-[var(--qp-text-muted)]">Ten disclosed checks across execution, edge, friction and regime. Missing data cannot certify an edge. This is not a full formal proof of arbitrary Python, an investment recommendation, or a deployment approval.</p>
            <p className="mt-3 break-words font-sans text-xs">{typeof payload.strategy_name === 'string' ? payload.strategy_name : 'Strategy name not supplied'} / {typeof payload.symbol === 'string' ? payload.symbol : 'Symbol not supplied'} / {typeof payload.timeframe === 'string' ? payload.timeframe : 'Timeframe not supplied'}</p>
          </div>
          <button type="button" className={`${button} shrink-0 bg-[var(--qp-text)] text-[var(--qp-surface)]`} disabled={pending || applying || Boolean(inputError) || !hasInput} onClick={() => void runAudit()}>{pending ? 'Auditing input...' : report ? 'Rerun audit' : 'Run audit'}</button>
        </div>
        <div className="mt-6 space-y-4 border-t border-[var(--qp-border)] pt-5">
          <p className="text-[var(--qp-text-muted)]">Default: deterministic native TypeScript audit on this application server. No LLM calls and no platform keys. Nothing runs automatically.</p>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1.5 size-4 shrink-0" checked={deepAudit} onChange={event => { setDeepAudit(event.target.checked); setConsent(false); setApiKey(''); setKeyRevision(value => value + 1); }} />
            <span><strong>Request deep Python audit</strong><span className="block text-[var(--qp-text-muted)]">Explicitly send supported inputs to the authenticated backend. Access is checked by the server. If unavailable, the report will be labeled native fallback.</span></span>
          </label>
          {deepAudit && <div className="space-y-4 rounded-xl border border-[var(--qp-border)] p-4 bg-[var(--qp-bg)]/40">
            {/* Institutional Azure Compute Cluster Status Card */}
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-amber-400 flex items-center gap-1.5">
                  <span className={`inline-block size-2 rounded-full ${tierConfig.isAzureClusterEnabled ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                  Institutional Dedicated Cluster Gating
                </span>
                <span className={`rounded px-2 py-0.5 text-[10px] font-sans ${tierConfig.isAzureClusterEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                  {tierConfig.isAzureClusterEnabled ? 'AZURE HPC ARMED' : 'GATE ACTIVE (LOCAL FALLBACK)'}
                </span>
              </div>
              <p className="mt-2 text-[var(--qp-text-muted)] leading-relaxed">
                {tierConfig.isAzureClusterEnabled
                  ? `Connected to high-performance Azure node: ${tierConfig.clusterEndpoint}. Full 10,000-path Monte Carlo & tick-by-tick order-book queue simulation active.`
                  : 'To guarantee maximum server responsiveness on our production server, heavy event-driven simulations run in native deterministic TypeScript mode until the dedicated Azure Compute Cluster is connected.'}
              </p>
              <div className="mt-2.5 pt-2 border-t border-amber-500/20 text-[11px] text-[var(--qp-text-muted)]">
                <p className="font-semibold text-zinc-300 mb-1">Gated Institutional Capabilities:</p>
                <ul className="list-disc list-inside space-y-0.5 text-[10px]">
                  {tierConfig.features.slice(0, 3).map((feat, idx) => (
                    <li key={idx}>{feat}</li>
                  ))}
                </ul>
              </div>
            </div>

            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1.5 size-4 shrink-0" checked={consent} aria-describedby={`${id}-privacy`} onChange={event => { setConsent(event.target.checked); if (!event.target.checked) { setApiKey(''); setKeyRevision(value => value + 1); } }} />
              <span><strong>Consent to optional LLM commentary using my own key</strong><span id={`${id}-privacy`} className="block text-[var(--qp-text-muted)]">Separate from the deterministic audit. The backend may send strategy/audit information to its external LLM provider using your key; provider privacy and billing terms apply. Do not include confidential data without authorization. Commentary is untrusted and cannot change computed metrics.</span></span>
            </label>
            {consent && <label className="block space-y-2"><span className="font-semibold">Your provider API key</span><input type="password" autoComplete="off" spellCheck={false} value={apiKey} maxLength={4096} onChange={event => { setApiKey(event.target.value); setKeyRevision(value => value + 1); }} className="block min-h-11 w-full min-w-0 rounded-lg border border-[var(--qp-border-hover)] bg-[var(--qp-bg)] px-3 font-sans" /><span className="block text-xs text-[var(--qp-text-muted)]">Held in component memory only, not browser storage. Sent only when both toggles are on. Turning either off clears the key. A key does not grant deep-audit access.</span></label>}
          </div>}
        </div>
      </header>

      <details className={card}>
        <summary className="cursor-pointer text-base font-semibold">Supply audit evidence (JSON import)</summary>
        <div className="mt-5 space-y-4">
          <p>The builder is not connected to a measured evidence feed here. Supply actual observations, source labels and execution assumptions below. Natural-language entry/exit rules are not converted into a DAG, and no stop, target, fee or market data is invented.</p>
          <p className="text-[var(--qp-text-muted)]">Integration contract: <code>strategyConfig.audit_evidence</code> may contain only {EVIDENCE_FIELDS.join(', ')}. Imported fields replace whole evidence fields for this audit only, after config evidence. They never change the builder. Metadata, keys and consent cannot be overridden. Top-level builder trades are not used as evidence; explicitly supply <code>gross_pnl</code> and <code>cost_inr</code>, not <code>pnl</code>.</p>
          <p className="text-[var(--qp-text-muted)]">The full strategy is included as request context, with credentials/access controls removed. The API allowlists supported audit inputs and does not interpret other builder fields. Python is included only if <code>python_code</code> exists in this configuration; separately generated editor code is not connected to this view.</p>
          <label className="block space-y-2" htmlFor={`${id}-evidence`}><span className="font-semibold">Evidence JSON object</span><textarea id={`${id}-evidence`} rows={10} spellCheck={false} value={evidenceText} onChange={event => setEvidenceText(event.target.value)} placeholder="Paste a JSON object containing only the documented evidence fields. Leave blank to use configuration evidence." aria-invalid={Boolean(inputError)} aria-describedby={`${id}-input-status`} className="block w-full min-w-0 resize-y rounded-lg border border-[var(--qp-border-hover)] bg-[var(--qp-bg)] p-4 font-mono text-sm" /></label>
          <div className="flex flex-wrap gap-3"><button type="button" className={button} disabled={!evidenceText} onClick={() => setEvidenceText('')}>Clear imported evidence</button><span className="self-center text-xs text-[var(--qp-text-muted)]">Editing any audit input cancels the request and invalidates its report.</span></div>
          <details className="rounded-lg border border-[var(--qp-border)] p-4"><summary className="cursor-pointer font-semibold">Supported schema and constraints (shape only)</summary><pre className={`${codeStyle} mt-4`}>{EVIDENCE_SHAPE}</pre></details>
        </div>
      </details>

      <div id={`${id}-input-status`}>
        {inputError && <p role="alert" className={`${card} border-rose-600`}>{inputError}</p>}
      </div>
      {error && <div role="alert" className={`${card} border-rose-600`}><p>{error}</p>{accessDenied && <div className="mt-3 space-y-3"><p>Deep audit requires an authenticated, authorized session. Turn off deep audit to use native QA. A key is not authentication.</p>{onUpgradeClick && <button type="button" className={button} onClick={onUpgradeClick}>Review account options</button>}</div>}</div>}
      <div role="status" aria-live="polite" aria-atomic="true" className="text-[var(--qp-text-muted)]">{pending ? 'Audit in progress. Input changes will cancel this request.' : notice || (!report && !error ? 'Awaiting an audit of the current input. No preview score or empirical results are fabricated.' : '')}</div>
      <p role="status" aria-live="polite" aria-atomic="true" className="text-[var(--qp-text-muted)]">{copyFeedback}</p>

      {proposeTiming && <section className={card} aria-label="Proposed execution timing change">
        <h3 className="text-base font-semibold">Proposed fix: declare next-bar-open execution</h3>
        <p className="mt-3 text-[var(--qp-text-muted)]">A DAG is present, but execution timing is absent. This proposal adds only the timing contract. It does not shift Close, add lags, rewrite Python, or prove causality. Existing lagged signals stay unchanged. Confirm this matches intended execution, then rerun the audit.</p>
        <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2"><div className="min-w-0"><p className="mb-2 font-semibold">Before: {fixPath}</p><pre className={codeStyle}>Not supplied</pre></div><div className="min-w-0"><p className="mb-2 font-semibold">After: proposed merge snippet</p><pre className={codeStyle}>{timingSnippet}</pre></div></div>
        <p className="mt-3 text-xs text-[var(--qp-text-muted)]">This is a partial merge proposal, not a complete execution object. Side, quantity, capital and slippage must already be explicit to apply. Imported evidence is audit-only; it cannot be applied to the builder.</p>
        <div className="mt-4 space-y-4">
          <button type="button" className={button} onClick={() => void copyText(timingSnippet, 'Timing remediation snippet')}>Copy remediation snippet</button>
          {onApplyStrategyFix && safeTimingFix ? <><label className="flex min-h-11 cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1.5 size-4" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /><span>I confirm completed-bar signals should execute at the next bar open. Only <code>{fixPath}</code> will be added.</span></label><button type="button" className={button} disabled={!confirmed || applying || pending} onClick={() => void applyTimingFix()}>{applying ? 'Sending change...' : 'Apply confirmed timing change'}</button></> : <p className="text-[var(--qp-text-muted)]">{!onApplyStrategyFix ? 'This builder has no apply callback. Copying does not update the strategy or live trading.' : 'Apply unavailable: this proposal depends on imported evidence or an incomplete execution contract. Review and copy it manually.'}</p>}
        </div>
      </section>}

      {report && <div className="min-w-0 space-y-6" aria-label="Audit report">
        <section className={card}>
          <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h3 className="text-lg font-bold">Audit result</h3><p className="mt-1 break-words text-[var(--qp-text-muted)]">{report.strategy_name} / {report.symbol ?? 'Symbol not supplied'} / {report.timeframe ?? 'Timeframe not supplied'}</p><p className="mt-1 break-words font-sans text-xs">Snapshot #{result?.requestId} / {report.audited_at} / schema {report.schema_version}</p></div><p className="rounded-lg border border-[var(--qp-border-hover)] px-3 py-2 font-semibold">{source === 'NATIVE_FALLBACK' ? 'Native fallback: deep engine unavailable' : source === 'PYTHON_AUDIT' ? 'Python backend audit' : 'Native deterministic audit'}</p></div>
          {source === 'NATIVE_FALLBACK' && <p className="mt-4 font-semibold">The requested deep audit did not produce this report. These results are restricted-DAG native QA only; Python syntax and equivalence remain unknown.</p>}
          {pythonPresent && <p className="mt-4 text-[var(--qp-text-muted)]">{report.engine === 'TYPESCRIPT' ? 'Python syntax: not evaluated. Native TypeScript does not parse Python.' : 'Python: static inspection only, never executed here. Absence of a flag is not proof of syntax, full causality or equivalence to the DAG.'} A graph pass does not certify separate Python code.</p>}
          <div className="mt-6 grid min-w-0 gap-5 md:grid-cols-3">
            <div><p className="text-[var(--qp-text-muted)]">Overall policy score</p><p className="mt-2 font-metric text-3xl font-semibold tabular-nums">{report.score.value === null || !Number.isFinite(report.score.value) ? 'Incomplete' : `${formatNumber(report.score.value)} / 100`}</p><p className="mt-2 text-xs text-[var(--qp-text-muted)]">{report.score.value === null ? 'Not evaluated completely. All ten checks must be evaluated for an overall score.' : 'Computed using disclosed policy weights; not a probability of success.'}</p></div>
            <div><p className="text-[var(--qp-text-muted)]">Earned points: lower bound</p><p className="mt-2 font-metric text-3xl font-semibold tabular-nums">{formatNumber(report.score.earned_points)} / 100</p><p className="mt-2 text-xs text-[var(--qp-text-muted)]">Computed from passed checks only. Missing checks are not renormalized.</p></div>
            <div><p className="text-[var(--qp-text-muted)]">Weighted evidence coverage</p><p className="mt-2 font-metric text-3xl font-semibold tabular-nums">{formatNumber(report.score.coverage_pct)}%</p><p className="mt-2 text-xs text-[var(--qp-text-muted)]">Computed from evaluated checks: {report.checks.filter(check => check.status !== 'NOT_EVALUATED').length} of {report.checks.length}. Coverage does not verify source authenticity.</p></div>
          </div>
          <details className="mt-6 rounded-xl border border-[var(--qp-border)] p-4"><summary className="cursor-pointer font-semibold">Inspect pillar weights and scoring policy</summary><p className="mt-4 text-[var(--qp-text-muted)]">Execution 30 / Edge 25 / Friction 25 / Regime 20. These weights and thresholds are product policy, not universal proof. Points = weight x passed / total; coverage = sum(weight x evaluated / total). DSR 0.95, VIF 5 and PC1 85% are heuristic thresholds, not guarantees.</p><div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Pillar scoring table"><table className="w-full text-left"><caption className="sr-only">Actual report pillar accounting</caption><thead><tr>{['Pillar', 'Weight', 'Passed', 'Evaluated', 'Total', 'Points'].map(title => <th key={title} scope="col" className={cell}>{title}</th>)}</tr></thead><tbody>{report.score.pillars.map(pillar => <tr key={pillar.id}><th scope="row" className={cell}>{pillar.label}</th>{[pillar.weight, pillar.passed, pillar.evaluated, pillar.total, pillar.points].map((value, index) => <td key={index} className={`${cell} font-metric tabular-nums`}>{formatNumber(value)}</td>)}</tr>)}</tbody></table></div></details>
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-4"><h3 className="text-lg font-bold">The ten checks</h3><button type="button" aria-pressed={technical} className={button} onClick={() => setTechnical(value => !value)}>{technical ? 'Switch to plain English' : 'Switch to technical detail'}</button></div>
          <div className="mt-5 space-y-4">{report.checks.map((check, index) => <article key={check.id} className="min-w-0 rounded-xl border border-[var(--qp-border)] p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs uppercase tracking-wider text-[var(--qp-text-muted)]">{index + 1} / {check.pillar}</p><h4 className="mt-1 font-semibold">{check.title}</h4></div><Status value={check.status} /></div><p className="mt-3 whitespace-pre-wrap break-words">{technical ? check.detail : check.plain_english}</p><p className="mt-3 whitespace-pre-wrap break-words text-[var(--qp-text-muted)]"><strong>Remediation: </strong>{check.remediation}</p>{check.line !== undefined && <p className="mt-2 font-sans text-xs tabular-nums">Line {check.line}</p>}{check.snippet && <pre className={`${codeStyle} mt-3`}>{check.snippet}</pre>}{check.evidence && <details className="mt-3"><summary className="cursor-pointer font-semibold">Inspect returned evidence</summary><pre className={`${codeStyle} mt-3`}>{JSON.stringify(check.evidence, null, 2)}</pre></details>}{check.status !== 'PASS' && <button type="button" className={`${button} mt-4`} onClick={() => void copyText(`${check.title}\n${check.remediation}${check.snippet ? `\n${check.snippet}` : ''}`, `${check.title} remediation`)}>Copy remediation snippet</button>}</article>)}</div>
        </section>

        <section className="min-w-0" aria-label="Computed metrics"><h3 className="mb-4 text-lg font-bold">Metrics and their basis</h3><div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">{Object.entries(report.metrics).map(([name, metric]) => <article key={name} className={card}><h4 className="break-words font-semibold">{name.replaceAll('_', ' ')}</h4><p className="my-3 break-words font-metric text-2xl tabular-nums">{formatNumber(metric.value)} <span className="text-sm">{metric.unit}</span></p><Status value={metric.value === null || !Number.isFinite(metric.value) ? 'NOT_EVALUATED' : metric.status} /><p className="mt-3 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--qp-text-muted)]">{metric.basis}</p></article>)}</div></section>

        <section className={card}>
          <h3 className="text-lg font-bold">Indicator collinearity</h3>
          {collinearity && Array.isArray(collinearity.labels) ? <div className="mt-4 space-y-4"><Status value={collinearity.status} /><p className="text-[var(--qp-text-muted)]">{collinearity.basis}</p><p className="font-metric tabular-nums">Complete-case samples: {formatNumber(collinearity.samples, 0)} / Reported redundancy: {collinearity.redundancy ? 'yes' : 'no'} (not proof of independence)</p>{(['pearson', 'spearman'] as const).map(kind => <details key={kind} open={kind === 'pearson'} className="rounded-xl border border-[var(--qp-border)] p-4"><summary className="cursor-pointer font-semibold">{kind === 'pearson' ? 'Pearson correlation matrix' : 'Spearman rank correlation matrix'}</summary>{collinearity.labels.length ? <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label={`${kind} matrix`}><table className="w-full text-left text-xs"><caption className="mb-3 text-left text-[var(--qp-text-muted)]">Cell status: finite values computed; N/A not evaluated. Basis: {collinearity.basis}</caption><thead><tr><th scope="col" className={cell}>Indicator</th>{collinearity.labels.map(label => <th key={label} scope="col" className={cell}>{label}</th>)}</tr></thead><tbody>{collinearity.labels.map((label, row) => <tr key={label}><th scope="row" className={cell}>{label}</th>{collinearity.labels.map((column, col) => <td key={column} className={`${cell} font-metric tabular-nums`}>{formatNumber(collinearity[kind]?.[row]?.[col], 3)}<span className="sr-only">{typeof collinearity[kind]?.[row]?.[col] === 'number' && Number.isFinite(collinearity[kind][row][col]) ? ', computed' : ', not evaluated'}</span></td>)}</tr>)}</tbody></table></div> : <p className="mt-3">Not evaluated: no indicator columns supplied.</p>}</details>)}<details className="rounded-xl border border-[var(--qp-border)] p-4"><summary className="cursor-pointer font-semibold">VIF and PCA diagnostics</summary><p className="mt-3 text-[var(--qp-text-muted)]">{collinearity.basis}</p><div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">{Object.entries(collinearity.vif ?? {}).map(([label, value]) => <div key={label}><p className="break-words font-semibold">{label} VIF</p><p className="font-metric tabular-nums">{formatNumber(value)}</p><Status value={value === null || !Number.isFinite(value) ? 'NOT_EVALUATED' : 'COMPUTED'} /></div>)}<div><p className="font-semibold">PC1 explained variance (%)</p><p className="font-metric tabular-nums">{formatNumber(collinearity.pc1_variance_pct)}</p><Status value={collinearity.pc1_variance_pct === null || !Number.isFinite(collinearity.pc1_variance_pct) ? 'NOT_EVALUATED' : 'COMPUTED'} /></div></div><p className="mt-4 break-words">Constant series: {collinearity.constant_series?.join(', ') || 'None reported'}. Undefined VIF is not zero; singularity can indicate redundancy.</p></details></div> : <p className="mt-3 text-[var(--qp-text-muted)]">Not evaluated: the report did not provide matrix diagnostics.</p>}
        </section>

        <section className={card}>
          <h3 className="text-lg font-bold">Supplied-window stress replay</h3><p className="mt-3 text-[var(--qp-text-muted)]">Scenario names identify requested windows, not verified historical datasets. All prices, dates and source labels originate from supplied evidence. Missing values are unavailable, not zero. Replay assumptions and coverage are shown for every window.</p>
          <div className="mt-5 overflow-x-auto" tabIndex={0} role="region" aria-label="Stress scenario results"><table className="w-full text-left text-xs"><caption className="sr-only">Actual report stress windows and computed results</caption><thead><tr>{['Scenario / dates / basis', 'Status', 'Max drawdown (%)', 'Net PnL (INR)', 'Costs (INR)', 'Slippage (INR)', 'Gap breaches', 'Closed trades'].map(title => <th key={title} scope="col" className={cell}>{title}</th>)}</tr></thead><tbody>{report.stress_scenarios.map(scenario => <tr key={`${scenario.start}-${scenario.end}`}><th scope="row" className={`${cell} min-w-64 font-normal`}><p className="font-semibold">{scenario.scenario}</p><p className="mt-1 font-sans">{scenario.start} to {scenario.end}</p><details className="mt-2"><summary className="cursor-pointer font-semibold">Assumptions and provenance</summary><p className="mt-2 whitespace-pre-wrap text-[var(--qp-text-muted)]">{scenario.basis}</p></details></th><td className={cell}><Status value={scenario.status} /></td>{(['max_drawdown_pct', 'net_pnl_inr', 'cost_inr', 'slippage_inr', 'gap_breaches', 'trades'] as const).map(key => <td key={key} className={`${cell} font-metric tabular-nums`}><p>{formatNumber(scenario[key])}</p><span className="mt-1 block font-sans text-[10px]">{scenario[key] === null || !Number.isFinite(scenario[key]) ? 'Not evaluated' : statusLabel(scenario.status)}</span><span className="sr-only">Basis: {scenario.basis}</span></td>)}</tr>)}</tbody></table></div>
        </section>

        {report.risk_flags.length > 0 && <section className={card}><h3 className="text-lg font-bold">Returned risk flags and code locations</h3><div className="mt-4 space-y-4">{report.risk_flags.map((flag, index) => <article key={`${flag.code}-${index}`} className="min-w-0 rounded-lg border border-[var(--qp-border)] p-4"><p className="font-mono text-xs">{flag.severity} / {flag.code}{flag.line !== undefined ? ` / line ${flag.line}` : ''}</p><h4 className="mt-2 font-semibold">{flag.title}</h4><p className="mt-2 whitespace-pre-wrap break-words">{technical ? flag.description : flag.plain_english || flag.description}</p>{flag.remediation && <p className="mt-2 whitespace-pre-wrap break-words text-[var(--qp-text-muted)]">Remediation: {flag.remediation}</p>}{flag.snippet && <pre className={`${codeStyle} mt-3`}>{flag.snippet}</pre>}<button type="button" className={`${button} mt-3`} onClick={() => void copyText(`${flag.title}\n${flag.remediation || flag.description}${flag.line ? `\nLine ${flag.line}` : ''}${flag.snippet ? `\n${flag.snippet}` : ''}`, 'Risk remediation')}>Copy remediation snippet</button></article>)}</div></section>}

        <section className={card}><h3 className="text-lg font-bold">Scope and limitations</h3><ul className="mt-4 list-disc space-y-3 pl-5 text-[var(--qp-text-muted)]">{report.limitations.map((limitation, index) => <li key={index} className="whitespace-pre-wrap break-words">{limitation}</li>)}</ul>{report.causality && <details className="mt-5"><summary className="cursor-pointer font-semibold">Returned causality scope (not a general Python proof)</summary><pre className={`${codeStyle} mt-3`}>{JSON.stringify(report.causality, null, 2)}</pre></details>}</section>
        {report.llm_commentary != null && <section className={card}><h3 className="text-lg font-bold">Untrusted LLM commentary</h3><p className="mt-2 text-[var(--qp-text-muted)]">Optional external synthesis, not evidence. It does not change scores or metrics. Rendered as plain text only.</p><p className="mt-4 whitespace-pre-wrap break-words">{report.llm_commentary}</p></section>}
      </div>}
    </section>
  );
}
