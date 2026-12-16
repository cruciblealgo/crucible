'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Server,
  Terminal,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Activity,
  ArrowRight,
  Sparkles,
  RefreshCw,
  Zap,
} from 'lucide-react';

function CommandCenterContent() {
  const searchParams = useSearchParams();
  const rawLicense = searchParams.get('license_key') || searchParams.get('key');

  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<'PENDING_INSTALLATION' | 'INSTALLING' | 'OPERATIONAL' | 'ERROR'>('PENDING_INSTALLATION');
  const [ipAddress, setIpAddress] = useState<string | null>(null);
  const [lastPingAt, setLastPingAt] = useState<string | null>(null);
  const [polling, setPolling] = useState(true);

  // Generate or read license key
  const licenseKey = useMemo(() => {
    if (rawLicense) return rawLicense;
    // Fallback license for demonstration
    return 'QP-GCP-7F89-A2C4-90E1';
  }, [rawLicense]);

  // Construct 1-line setup command
  const setupCommand = useMemo(() => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `curl -sSL ${baseUrl}/scripts/setup.sh | bash -s -- --key=${licenseKey} --saas-url=${baseUrl}`;
  }, [licenseKey]);

  // Copy command to clipboard
  const handleCopyCommand = () => {
    navigator.clipboard.writeText(setupCommand);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Poll Heartbeat API
  useEffect(() => {
    let timer: NodeJS.Timeout;

    const checkHeartbeat = async () => {
      try {
        const res = await fetch(`/api/deployment/heartbeat?license_key=${licenseKey}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status) {
            setStatus(data.status);
          }
          if (data.ip_address) {
            setIpAddress(data.ip_address);
          }
          if (data.last_ping_at) {
            setLastPingAt(data.last_ping_at);
          }
          if (data.status === 'OPERATIONAL') {
            setPolling(false);
          }
        }
      } catch (err) {
        console.error('Error polling heartbeat:', err);
      }
    };

    checkHeartbeat();
    if (polling) {
      timer = setInterval(checkHeartbeat, 3000);
    }

    return () => clearInterval(timer);
  }, [licenseKey, polling]);

  // Simulate test ping for demonstration
  const handleTestPing = async () => {
    try {
      await fetch('/api/deployment/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          license_key: licenseKey,
          ip_address: '—',
          status: 'OPERATIONAL',
        }),
      });
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full my-8 space-y-6">
      {/* Banner */}
      <div className="glass-card p-6 lg:p-8 border-[var(--qp-border)] relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-zinc-800/50 blur-[100px] rounded-full pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-qp-emerald/10 border border-qp-emerald/30 text-qp-emerald text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              Payment Verified • License Issued
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold text-qp-text tracking-tight">
              Private Cloud Terminal Command Center
            </h1>
            <p className="text-xs lg:text-sm text-qp-text-dim mt-1.5">
              Follow the 3-step 1-line installation to deploy your private node to Google Cloud Platform.
            </p>
          </div>

          {/* Live Status Badge */}
          <div className="glass-card-solid p-4 flex items-center gap-3 border-qp-border/60 flex-shrink-0">
            <div className="relative">
              <div
                className={`w-3 h-3 rounded-full ${
                  status === 'OPERATIONAL'
                    ? 'bg-qp-emerald'
                    : 'bg-qp-amber animate-ping'
                }`}
              />
            </div>
            <div>
              <span className="text-[10px] text-qp-text-dim uppercase tracking-wide block">
                Server Heartbeat
              </span>
              <span
                className={`text-xs font-bold font-sans ${
                  status === 'OPERATIONAL' ? 'text-qp-emerald' : 'text-qp-amber'
                }`}
              >
                {status === 'OPERATIONAL' ? 'OPERATIONAL (Live)' : 'PENDING INSTALLATION'}
              </span>
            </div>
          </div>
        </div>

        {/* License Info Box */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-xl bg-qp-bg/60 border border-qp-border/40 text-xs">
          <div>
            <span className="text-[10px] text-qp-text-dim uppercase">License Key</span>
            <p className="font-sans font-bold text-[var(--qp-text)] mt-0.5">{licenseKey}</p>
          </div>
          <div>
            <span className="text-[10px] text-qp-text-dim uppercase">Region & Machine</span>
            <p className="font-sans font-semibold text-qp-text mt-0.5">asia-south1 (Mumbai) • e2-small</p>
          </div>
          <div>
            <span className="text-[10px] text-qp-text-dim uppercase">Terminal IP</span>
            <p className="font-sans font-semibold text-qp-emerald mt-0.5">
              {ipAddress ? ipAddress : 'Assigning Static IP...'}
            </p>
          </div>
        </div>
      </div>

      {/* 3-Step Setup Instructions */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-qp-text-dim uppercase tracking-wider">
          Automated Deployment Steps
        </h2>

        {/* Step 1 */}
        <div className="glass-card-solid p-5 border-qp-border/60">
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] font-bold font-sans text-sm flex items-center justify-center flex-shrink-0 mt-0.5">
              1
            </div>
            <div className="flex-1">
              <h3 className="text-base font-bold text-qp-text flex items-center gap-2">
                Open Free Google Cloud Shell
              </h3>
              <p className="text-xs text-qp-text-muted mt-1 leading-relaxed">
                Google Cloud Shell provides a free Linux terminal in your browser with zero local software requirements.
              </p>
              <a
                href="https://shell.cloud.google.com/?show=terminal"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] text-xs font-semibold hover:bg-zinc-800/60 transition-smooth cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Open Google Cloud Shell
              </a>
            </div>
          </div>
        </div>

        {/* Step 2 */}
        <div className="glass-card-solid p-5 border-qp-border/60">
          <div className="flex items-start gap-4">
            <div className="w-8 h-8 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] text-[var(--qp-text)] font-bold font-sans text-sm flex items-center justify-center flex-shrink-0 mt-0.5">
              2
            </div>
            <div className="flex-1">
              <h3 className="text-base font-bold text-qp-text">
                Paste 1-Line Automated Installation Command
              </h3>
              <p className="text-xs text-qp-text-muted mt-1 leading-relaxed">
                Copy this command and paste it directly into your Cloud Shell terminal to execute setup.
              </p>

              <div className="mt-3 relative group">
                <pre className="p-4 rounded-xl bg-[var(--qp-bg-secondary)] dark:bg-[#050811] border border-[var(--qp-border)] text-xs font-mono text-zinc-400 dark:text-[var(--qp-text)] overflow-x-auto pr-24 whitespace-pre-wrap break-all leading-relaxed">
                  {setupCommand}
                </pre>
                <button
                  onClick={handleCopyCommand}
                  className="absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] text-qp-bg text-xs font-bold hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 transition-smooth cursor-pointer shadow-md"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Step 3 */}
        <div className="glass-card-solid p-5 border-qp-border/60">
          <div className="flex items-start gap-4">
            <div
              className={`w-8 h-8 rounded-xl font-bold font-sans text-sm flex items-center justify-center flex-shrink-0 mt-0.5 ${
                status === 'OPERATIONAL'
                  ? 'bg-qp-emerald/20 border border-qp-emerald/40 text-qp-emerald'
                  : 'bg-qp-amber/20 border border-qp-amber/40 text-qp-amber'
              }`}
            >
              3
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-base font-bold text-qp-text flex items-center gap-2">
                  Live VM Heartbeat & Terminal Access
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTestPing}
                    className="text-[10px] text-qp-text-dim hover:text-[var(--qp-text)] transition-colors underline"
                    title="Simulate successful ping for testing"
                  >
                    (Dev Test Ping)
                  </button>
                  {polling && <RefreshCw className="w-3.5 h-3.5 text-[var(--qp-text)] animate-spin" />}
                </div>
              </div>

              {status === 'OPERATIONAL' ? (
                <div className="mt-3 p-4 rounded-xl bg-qp-emerald/10 border border-qp-emerald/40 space-y-3">
                  <div className="flex items-center gap-2 text-qp-emerald font-semibold text-xs">
                    <ShieldCheck className="w-4 h-4" />
                    Private Node Connected & Operational!
                    {lastPingAt && (
                      <span className="text-[10px] text-qp-text-dim font-sans font-normal ml-auto">
                        Last Ping: {new Date(lastPingAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-qp-text-muted leading-relaxed">
                    Your GCP private instance has reported live heartbeat. You can now access your dedicated terminal directly via static IP.
                  </p>
                  {ipAddress && (
                    <a
                      href={`http://${ipAddress}:3000`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-qp-emerald text-qp-bg text-xs font-bold hover:bg-qp-emerald/90 transition-smooth shadow-lg cursor-pointer"
                    >
                      <Zap className="w-4 h-4" />
                      Launch Private Terminal (http://{ipAddress}:3000)
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ) : (
                <div className="mt-3 p-4 rounded-xl bg-qp-bg/60 border border-qp-border/40 text-xs text-qp-text-dim flex items-center gap-3">
                  <Activity className="w-4 h-4 text-qp-amber animate-pulse" />
                  <span>
                    Waiting for server startup ping... Execute the command above in Google Cloud Shell. This page will update automatically.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DeploySuccessPage() {
  return (
    <div className="min-h-screen bg-qp-bg text-qp-text qp-grid-bg p-4 lg:p-8 flex flex-col justify-between">
      {/* Header / Brand */}
      <div className="max-w-4xl mx-auto w-full flex items-center justify-between py-4 border-b border-qp-border/50">
        <Link href="/dashboard" className="flex items-center gap-2.5 group">
          <div className="relative">
            <Terminal className="w-6 h-6 text-[var(--qp-text)] transition-all group-hover:scale-110" />
            <div className="absolute inset-0 bg-zinc-800/60 blur-md rounded-full opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <span className="text-lg font-bold tracking-tight text-qp-text">
            Quant<span className="text-[var(--qp-text)]">Pulse</span>
          </span>
        </Link>

        <Link
          href="/dashboard"
          className="text-xs text-qp-text-dim hover:text-qp-text transition-colors flex items-center gap-1"
        >
          Return to Dashboard <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <Suspense fallback={
        <div className="max-w-4xl mx-auto w-full my-12 text-center text-xs font-sans text-qp-text-dim">
          Loading Private Cloud Terminal Setup...
        </div>
      }>
        <CommandCenterContent />
      </Suspense>

      {/* Footer */}
      <div className="max-w-4xl mx-auto w-full text-center text-xs text-qp-text-dim py-4 border-t border-qp-border/40">
        Crucible Quantitative Technologies • GCP Cloud Terminal Infrastructure
      </div>
    </div>
  );
}
