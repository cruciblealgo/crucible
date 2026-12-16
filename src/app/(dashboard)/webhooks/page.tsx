'use client';

import React, { useState, useEffect } from 'react';
import {
  Webhook,
  Key,
  Copy,
  Check,
  Code,
  Zap,
  Send,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Terminal,
  Activity,
  CheckCircle2,
  XCircle,
  FileCode2,
  Clock
} from 'lucide-react';
import { formatINR } from '@/lib/utils';

export interface WebhookLog {
  id: string;
  timestamp: string;
  webhook_token: string;
  source: string;
  symbol: string;
  action: string;
  quantity: number;
  status: string;
  reason?: string;
  latency_ms: number;
}

export default function WebhooksPage() {
  const [secretKey, setSecretKey] = useState<string>('wh_sec_crucible_live_99887766');
  const [webhookUrl, setWebhookUrl] = useState<string>('https://www.cruciblealgo.com/api/v1/webhooks/trigger/wh_sec_crucible_live_99887766');
  const [logs, setLogs] = useState<WebhookLog[]>([
    {
      id: 'WH-LOG-101',
      timestamp: new Date().toISOString(),
      webhook_token: 'wh_sec_crucible_live_99887766',
      source: 'TradingView PineScript Alert',
      symbol: 'NSE:NIFTY26AUGFUT',
      action: 'BUY',
      quantity: 65,
      status: 'DISPATCHED_TO_EXECUTION_QUEUE',
      latency_ms: 7.8,
    },
    {
      id: 'WH-LOG-102',
      timestamp: new Date(Date.now() - 3600000).toISOString(),
      webhook_token: 'wh_sec_crucible_live_99887766',
      source: 'Custom Python Bot',
      symbol: 'NSE:BANKNIFTY26AUGFUT',
      action: 'SELL',
      quantity: 30,
      status: 'DISPATCHED_TO_EXECUTION_QUEUE',
      latency_ms: 9.2,
    },
  ]);

  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [copiedPine, setCopiedPine] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [testingWebhook, setTestingWebhook] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<any | null>(null);

  // Test Payload Form State
  const [testPayloadJson, setTestPayloadJson] = useState<string>(
    JSON.stringify(
      {
        secret: 'wh_sec_crucible_live_99887766',
        action: 'BUY',
        symbol: 'NSE:NIFTY26AUGFUT',
        quantity: 65,
        order_type: 'MARKET',
        product: 'MIS',
        price: 22450.0,
      },
      null,
      2
    )
  );

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

  const fetchWebhookLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/webhooks/logs`);
      if (res.ok) {
        const data = await res.json();
        if (data.active_secret_key) setSecretKey(data.active_secret_key);
        if (data.active_webhook_url) setWebhookUrl(data.active_webhook_url);
        if (data.logs) setLogs(data.logs);
      }
    } catch (e) {
      console.warn('Webhook logs API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWebhookLogs();
  }, []);

  const handleGenerateNewKey = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/webhooks/generate-key`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setSecretKey(data.webhook_secret_key);
        setWebhookUrl(data.webhook_url);
      }
    } catch (e) {
      console.warn('Generate key API fallback:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSendTestWebhook = async () => {
    setTestingWebhook(true);
    setTestResult(null);

    try {
      const parsedPayload = JSON.parse(testPayloadJson);
      const res = await fetch(`${API_BASE}/webhooks/trigger/${secretKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsedPayload),
      });

      if (res.ok) {
        const data = await res.json();
        setTestResult(data);
        fetchWebhookLogs();
      }
    } catch (e: any) {
      setTestResult({ status: 'ERROR', error: e.message || 'Failed to dispatch test webhook' });
    } finally {
      setTestingWebhook(false);
    }
  };

  const copyToClipboard = (text: string, type: 'url' | 'key' | 'pine') => {
    navigator.clipboard.writeText(text);
    if (type === 'url') {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else if (type === 'key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else if (type === 'pine') {
      setCopiedPine(true);
      setTimeout(() => setCopiedPine(false), 2000);
    }
  };

  const pineScriptCode = `//@version=5
strategy("Crucible TradingView Webhook Signal", overlay=true)

// User Defined Inputs
webhookSecret = "${secretKey}"
tradeQty = 65

// Strategy Signal Logic
longCondition = ta.crossover(ta.ema(close, 9), ta.ema(close, 21))
shortCondition = ta.crossunder(ta.ema(close, 9), ta.ema(close, 21))

if (longCondition)
    strategy.entry("Long", strategy.long, qty=tradeQty)
    alert('{"secret": "' + webhookSecret + '", "action": "BUY", "symbol": "' + syminfo.ticker + '", "quantity": ' + str.tostring(tradeQty) + ', "order_type": "MARKET", "product": "MIS"}', alert.freq_once_per_bar_close)

if (shortCondition)
    strategy.close("Long")
    alert('{"secret": "' + webhookSecret + '", "action": "SELL", "symbol": "' + syminfo.ticker + '", "quantity": ' + str.tostring(tradeQty) + ', "order_type": "MARKET", "product": "MIS"}', alert.freq_once_per_bar_close)`;

  return (
    <div className="max-w-7xl mx-auto p-4 lg:p-6 space-y-6 select-none font-sans text-[var(--qp-text)]">
      {/* Header Banner */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] p-6 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <Webhook className="w-6 h-6 text-[var(--qp-text-muted)]" />
            <h1 className="text-xl font-extrabold text-[var(--qp-text)] font-sans">
              External Webhook Signal Gateway & TradingView Listener
            </h1>
          </div>
          <p className="text-xs text-[var(--qp-text-dim)] mt-1 font-sans">
            HMAC SHA-256 authenticated webhook gateway with low-latency processing pipeline directly into Pre-Trade RMS and broker queue.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchWebhookLogs}
            className="p-2.5 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] transition-all cursor-pointer"
            title="Refresh Webhook Audit Logs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Webhook Secret Key & URL Configuration Box */}
      <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[var(--qp-border)] pb-4">
          <div>
            <h2 className="text-base font-bold text-[var(--qp-text)] font-sans flex items-center gap-2">
              <Key className="w-5 h-5 text-sky-500" />
              Unique Webhook Endpoint & HMAC SHA-256 Secret
            </h2>
            <p className="text-xs text-[var(--qp-text-dim)] mt-0.5 font-sans">
              Paste this Webhook URL directly into TradingView Alert Notification settings or custom Python bots.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateNewKey}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400 text-xs font-semibold hover:bg-sky-500/20 transition-all cursor-pointer flex items-center gap-1.5 font-sans"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Generate New Secret Key</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Webhook URL Input */}
          <div className="space-y-1.5 font-sans">
            <label className="text-[var(--qp-text-dim)] block text-xs">Webhook Endpoint Target URL</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="w-full bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-xl px-3 py-2.5 text-sky-600 dark:text-sky-400 font-mono font-semibold focus:outline-none text-xs"
              />
              <button
                type="button"
                onClick={() => copyToClipboard(webhookUrl, 'url')}
                className="p-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition-colors cursor-pointer flex items-center gap-1 flex-shrink-0 font-sans"
              >
                {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Webhook Secret Key */}
          <div className="space-y-1.5">
            <label className="text-qp-text-dim block">HMAC SHA-256 Secret Token</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={secretKey}
                className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl px-3 py-2.5 text-qp-emerald font-bold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => copyToClipboard(secretKey, 'key')}
                className="p-2.5 rounded-xl bg-qp-emerald text-qp-bg font-bold text-xs hover:bg-qp-emerald/90 transition-all cursor-pointer flex items-center gap-1 flex-shrink-0"
              >
                {copiedKey ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Webhook Signal Tester & PineScript Code Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* TradingView PineScript Code Generator */}
        <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 shadow-2xl space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-qp-border/60 pb-3 mb-4">
              <h3 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-[var(--qp-text)]" />
                Pre-Built TradingView PineScript v5 Alert Code
              </h3>
              <button
                type="button"
                onClick={() => copyToClipboard(pineScriptCode, 'pine')}
                className="px-3 py-1 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] font-bold text-xs hover:bg-[var(--qp-text)] text-[var(--qp-surface)] hover:text-qp-bg transition-all cursor-pointer flex items-center gap-1"
              >
                {copiedPine ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy Snippet</span>
              </button>
            </div>

            <pre className="p-4 rounded-xl bg-[var(--qp-surface)] border border-qp-border/60 text-qp-text-dim text-[11px] font-mono overflow-x-auto max-h-[320px] leading-relaxed">
              {pineScriptCode}
            </pre>
          </div>

          <div className="p-3 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-[11px] font-sans">
            💡 Paste this code into Pine Editor and add an Alert condition with Message set to default.
          </div>
        </div>

        {/* Interactive Webhook Signal Tester */}
        <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-qp-border/60 pb-3">
            <h3 className="text-sm font-bold text-qp-text font-sans flex items-center gap-2">
              <Send className="w-4 h-4 text-qp-emerald" />
              Interactive Webhook Signal Sandbox Tester
            </h3>
            <span className="text-[10px] text-qp-emerald font-bold">Low-Latency Pipeline</span>
          </div>

          <div className="space-y-2">
            <label className="text-qp-text-dim block text-xs">JSON Alert Payload Body</label>
            <textarea
              rows={6}
              value={testPayloadJson}
              onChange={(e) => setTestPayloadJson(e.target.value)}
              className="w-full bg-[var(--qp-surface)] border border-qp-border/60 rounded-xl p-3 text-qp-text text-xs font-sans focus:outline-none focus:border-[var(--qp-border)]"
            />
          </div>

          <button
            type="button"
            onClick={handleSendTestWebhook}
            disabled={testingWebhook}
            className="w-full py-2.5 rounded-xl bg-qp-emerald text-qp-bg font-bold text-xs hover:bg-qp-emerald/90 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-qp-emerald/20"
          >
            <Zap className={`w-4 h-4 ${testingWebhook ? 'animate-pulse' : ''}`} />
            <span>{testingWebhook ? 'Testing Webhook Signal...' : 'Send Test Webhook Signal'}</span>
          </button>

          {/* Test Result Readout */}
          {testResult && (
            <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2 text-xs font-sans">
              <div className="flex items-center justify-between">
                <span className="text-[var(--qp-text)] font-bold">Execution Status: {testResult.status}</span>
                <span className="text-qp-emerald font-bold">Latency: {testResult.latency_ms} ms</span>
              </div>
              <pre className="text-[11px] text-qp-text-dim overflow-x-auto">
                {JSON.stringify(testResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Recent Webhook Signal Audit Logs */}
      <div className="bg-[var(--qp-surface)] border border-qp-border/60 rounded-2xl p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-qp-border/60 pb-3">
          <h3 className="text-base font-bold text-qp-text font-sans flex items-center gap-2">
            <Activity className="w-5 h-5 text-[var(--qp-text)]" />
            Recent Webhook Signal Audit Logs ({logs.length})
          </h3>
          <span className="text-xs text-qp-text-dim">Real-Time Signal Interceptor</span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-qp-border/60">
          <table className="w-full text-left text-xs font-sans border-collapse">
            <thead className="bg-[var(--qp-surface)] text-qp-text-dim uppercase text-[10px] tracking-wider border-b border-qp-border/60">
              <tr>
                <th className="p-3">Log ID / Timestamp</th>
                <th className="p-3">Webhook Source</th>
                <th className="p-3">Symbol</th>
                <th className="p-3">Side</th>
                <th className="p-3 text-right">Quantity</th>
                <th className="p-3 text-right">Latency</th>
                <th className="p-3 text-center">RMS & Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-qp-border/30">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[var(--qp-surface)]/60 transition-colors">
                  <td className="p-3 font-bold">
                    <span className="text-[var(--qp-text)] block">{log.id}</span>
                    <span className="text-[10px] text-qp-text-dim font-normal">
                      {new Date(log.timestamp).toLocaleTimeString('en-IN')}
                    </span>
                  </td>

                  <td className="p-3 text-qp-text font-bold">{log.source}</td>

                  <td className="p-3 text-[var(--qp-text)] font-bold">{log.symbol}</td>

                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        log.action === 'BUY'
                          ? 'bg-qp-emerald/10 text-qp-emerald border border-qp-emerald/30'
                          : 'bg-qp-rose/10 text-qp-rose border border-qp-rose/30'
                      }`}
                    >
                      {log.action}
                    </span>
                  </td>

                  <td className="p-3 text-right text-qp-text font-bold">{log.quantity}</td>

                  <td className="p-3 text-right text-qp-emerald font-bold">{log.latency_ms} ms</td>

                  <td className="p-3 text-center">
                    <span
                      className={`px-2.5 py-1 rounded-xl text-[10px] font-bold inline-flex items-center gap-1 ${
                        log.status.includes('DISPATCHED') || log.status.includes('SUCCESS')
                          ? 'bg-qp-emerald/20 text-qp-emerald border border-qp-emerald/40'
                          : 'bg-qp-rose/20 text-qp-rose border border-qp-rose/40'
                      }`}
                    >
                      {log.status.includes('DISPATCHED') || log.status.includes('SUCCESS') ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <XCircle className="w-3 h-3" />
                      )}
                      {log.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
