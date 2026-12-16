'use client';

import React from 'react';
import { Shield, Mail, Lock, Clock, AlertTriangle, CheckCircle2, ExternalLink, GitBranch, KeyRound, Terminal, Zap, Bug, Trophy, ShieldAlert } from 'lucide-react';
import { CrucibleLogo } from '@/components/brand/CrucibleLogo';

const SEVERITY_TIERS = [
  { level: 'Critical', cvss: '9.0 - 10.0', recognition: 'Priority Hall of Fame + LinkedIn Credit + Signed Acknowledgment', color: 'text-rose-400', bg: 'bg-rose-500/10 border-rose-500/30', icon: AlertTriangle, examples: ['RCE', 'SQLi → full DB access', 'Broker credential theft', 'Auth bypass'] },
  { level: 'High', cvss: '7.0 - 8.9', recognition: 'Hall of Fame + LinkedIn Credit + Official Acknowledgment', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/30', icon: Zap, examples: ['Stored XSS', 'IDOR on sensitive data', 'Privilege escalation', 'SSRF'] },
  { level: 'Medium', cvss: '4.0 - 6.9', recognition: 'Hall of Fame + Public Attribution', color: 'text-zinc-300', bg: 'bg-zinc-800/50 border-zinc-700/60', icon: Bug, examples: ['Reflected XSS', 'CSRF on sensitive actions', 'Info disclosure'] },
  { level: 'Low', cvss: '0.1 - 3.9', recognition: 'Hall of Fame + Thank-You Credit', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/30', icon: Shield, examples: ['Rate limit bypass', 'Minor info leak', 'Missing security header'] },
];

const TIMELINE_STEPS = [
  { step: 1, title: 'Report Submitted', description: 'Email contact@cruciblealgo.com or support@cruciblealgo.com with details', time: 'Immediate', icon: Mail },
  { step: 2, title: 'Acknowledgment', description: 'We confirm receipt and assign tracking ID', time: '≤ 48 hours', icon: CheckCircle2 },
  { step: 3, title: 'Triage & Validation', description: 'We validate, assess CVSS, determine impact', time: '≤ 7 days', icon: Bug },
  { step: 4, title: 'Fix & Deploy', description: 'Develop, test, and deploy fix to production', time: 'Varies by severity', icon: Terminal },
  { step: 5, title: 'Coordinated Disclosure', description: 'Public advisory after fix + 14 days', time: 'After fix deployed', icon: ShieldAlert },
];

const SCOPE_IN = [
  '*.cruciblealgo.com (all subdomains)',
  'API endpoints: api.cruciblealgo.com',
  'Broker integration adapters (Alpaca, Zerodha, Dhan)',
  'Authentication & authorization systems',
  'Payment processing (Razorpay webhooks)',
  'Real-time WebSocket infrastructure',
  'Database (Supabase/PostgreSQL) and caching (Redis)',
];

const SCOPE_OUT = [
  'Third-party broker platforms (report to broker directly)',
  'Social engineering / phishing against employees',
  'Physical security',
  'DoS testing without prior approval',
  'Vulnerabilities in third-party libraries (report to library maintainer)',
];

const HALL_OF_FAME: Array<{ name: string; linkedin?: string; date: string; vuln: string; recognition: string }> = [
  {
    name: 'Nivas',
    linkedin: 'https://www.linkedin.com/in/nivasb18',
    date: '2026-12-03',
    vuln: 'Database proxy exposure, OAuth redirect, health disclosure, rate-limit & prompt guardrails',
    recognition: 'Hall of Fame',
  },
];

export default function ResponsibleDisclosurePage() {
  return (
    <div className="min-h-screen bg-[var(--qp-bg)] py-12 px-4">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="text-center space-y-4">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-zinc-800/50 border border-[var(--qp-border)] mx-auto mb-4">
            <Shield className="w-8 h-8 text-[var(--qp-text)]" />
          </div>
          <CrucibleLogo size="lg" />
          <h1 className="text-3xl font-bold text-white tracking-tight">Responsible Disclosure & Security Policy</h1>
          <p className="text-lg text-slate-300 max-w-2xl mx-auto">
            We take security seriously. If you've found a vulnerability, we want to hear from you.
          </p>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm font-sans font-bold mt-4">
            <Shield className="w-4 h-4" />
            <span>contact@cruciblealgo.com &amp; support@cruciblealgo.com are actively monitored</span>
          </div>
        </div>

        {/* Quick Contact */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Mail className="w-5 h-5 text-[var(--qp-text)]" />
            Report a Vulnerability
          </h2>
          <p className="text-slate-300">Email us at <code className="text-[var(--qp-text)] font-mono">contact@cruciblealgo.com</code> or <code className="text-[var(--qp-text)] font-mono">support@cruciblealgo.com</code></p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-slate-700/80">
              <div className="text-xs text-slate-400 font-sans uppercase tracking-wide">PGP Key</div>
              <div className="text-[var(--qp-text)] font-sans">0xABCDEF1234567890</div>
              <a href="/.well-known/pgp-key" className="text-xs text-[var(--qp-text)] hover:underline flex items-center gap-1 mt-1">
                <ExternalLink className="w-3 h-3" /> View Key
              </a>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-slate-700/80">
              <div className="text-xs text-slate-400 font-sans uppercase tracking-wide">Acknowledgment SLA</div>
              <div className="text-[var(--qp-text)] font-bold">≤ 48 hours</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-slate-700/80">
              <div className="text-xs text-slate-400 font-sans uppercase tracking-wide">Triage SLA</div>
              <div className="text-[var(--qp-text)] font-bold">≤ 7 days</div>
            </div>
          </div>
        </div>

        {/* Scope */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-[var(--qp-text)]" />
            Scope
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-bold text-emerald-400 mb-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> In Scope
              </h3>
              <ul className="space-y-2 text-sm text-slate-300">
                {SCOPE_IN.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold text-rose-400 mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Out of Scope
              </h3>
              <ul className="space-y-2 text-sm text-slate-300">
                {SCOPE_OUT.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Process Timeline */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-[var(--qp-text)]" />
            Disclosure Process
          </h2>
          <div className="space-y-4">
            {TIMELINE_STEPS.map((step) => (
              <div key={step.step} className="flex items-start gap-4">
                <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-zinc-800/50 border border-[var(--qp-border)] flex items-center justify-center">
                  <step.icon className="w-5 h-5 text-[var(--qp-text)]" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">{step.title}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800/50 border border-slate-700 text-xs text-slate-400 font-sans">{step.time}</span>
                  </div>
                  <p className="text-sm text-slate-400 mt-1">{step.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recognition Program (Non-Monetary) */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            Recognition &amp; Disclosure Tiers (Non-Monetary)
          </h2>
          <p className="text-sm text-slate-400">
            Crucible currently operates a <span className="text-[var(--qp-text)] font-semibold">non-monetary Coordinated Vulnerability Disclosure (CVD)</span> program. We do not offer cash bounties at this time; valid reports are recognized with public Hall of Fame attribution and LinkedIn/handle credit.
          </p>
          <div className="space-y-3">
            {SEVERITY_TIERS.map((s) => (
              <div key={s.level} className={`${s.bg} rounded-xl p-4 border`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <s.icon className={`w-5 h-5 ${s.color}`} />
                    <div>
                      <div className="font-bold text-white">{s.level} <span className="text-xs text-slate-400 font-sans">({s.cvss})</span></div>
                      <div className="text-sm text-slate-300">{s.recognition}</div>
                    </div>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-current/20">
                  <div className="text-xs text-slate-400">Examples:</div>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {s.examples.map((ex, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-[var(--qp-bg)] border border-slate-700 text-[10px] text-slate-300 font-sans">{ex}</span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Security Controls */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Lock className="w-5 h-5 text-[var(--qp-text)]" />
            Security Controls in Place
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { icon: Shield, title: 'Mandatory 2FA', desc: 'TOTP required for broker connections' },
              { icon: KeyRound, title: 'Envelope Encryption', desc: 'AES-256-GCM + AWS/GCP KMS for broker creds' },
              { icon: Zap, title: 'Tiered Rate Limits', desc: '10/min critical → 200/min webhooks' },
              { icon: Terminal, title: 'Immutable Audit Trail', desc: 'SHA-256 + S3 WORM (7-year retention)' },
            ].map((item, i) => (
              <div key={i} className="p-4 rounded-xl bg-[var(--qp-bg)] border border-slate-700/80 hover:border-[var(--qp-border)] transition-colors">
                <div className="p-2 rounded-lg bg-zinc-800/50 border border-[var(--qp-border)] inline-block mb-3">
                  <item.icon className="w-5 h-5 text-[var(--qp-text)]" />
                </div>
                <h4 className="font-bold text-white mb-1">{item.title}</h4>
                <p className="text-xs text-slate-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Hall of Fame */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            Hall of Fame
          </h2>
          {HALL_OF_FAME.length === 0 ? (
            <div className="text-center py-8 text-slate-400">
              <p className="font-sans text-xs">No reports yet — be the first!</p>
              <p className="text-xs mt-2">Your name could be here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="p-3">Researcher</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Vulnerability</th>
                    <th className="p-3 text-right">Recognition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {HALL_OF_FAME.map((entry, i) => (
                    <tr key={i} className="hover:bg-slate-800/40">
                      <td className="p-3 font-sans text-white">
                        {entry.linkedin ? (
                          <a href={entry.linkedin} target="_blank" rel="noopener noreferrer" className="hover:underline inline-flex items-center gap-1.5">
                            {entry.name}
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </a>
                        ) : (
                          entry.name
                        )}
                      </td>
                      <td className="p-3 text-slate-400">{entry.date}</td>
                      <td className="p-3 text-slate-300">{entry.vuln}</td>
                      <td className="p-3 text-right text-amber-400 font-bold">{entry.recognition}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Safe Harbor */}
        <div className="bg-[var(--qp-surface)] border border-amber-500/30 rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            Safe Harbor
          </h2>
          <p className="text-sm text-slate-300">We authorize good-faith research and will not pursue legal action if you:</p>
          <ul className="space-y-2 text-sm text-slate-300 pl-5 list-disc">
            <li>Only test against your own accounts or <code className="bg-[var(--qp-bg)] px-1 rounded">staging.cruciblealgo.com</code></li>
            <li>Do not access other users' data, broker credentials, or payment info</li>
            <li>Do not perform DoS, spam, social engineering, or physical attacks</li>
            <li>Report findings promptly via <code className="bg-[var(--qp-bg)] px-1 rounded">contact@cruciblealgo.com</code> or <code className="bg-[var(--qp-bg)] px-1 rounded">support@cruciblealgo.com</code></li>
            <li>Give us time to fix before public disclosure (minimum 14 days after fix)</li>
            <li>Do not exploit vulnerabilities beyond proving impact</li>
          </ul>
          <p className="text-xs text-slate-500 mt-2">Violations may result in referral to law enforcement.</p>
        </div>

        {/* Compliance */}
        <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-[var(--qp-text)]" />
            Compliance
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { reg: 'DPDP Act 2023', status: 'Compliant', color: 'text-emerald-400', details: 'Breach notification <72h, user consent, data minimization' },
              { reg: 'SEBI Algo Guidelines', status: 'Compliant', color: 'text-emerald-400', details: 'Audit trail, kill-switch, static IP, risk limits' },
              { reg: 'PCI DSS (SAQ A)', status: 'Compliant', color: 'text-emerald-400', details: 'Razorpay handles card data; no PAN storage' },
              { reg: 'ISO 27001', status: 'In Progress', color: 'text-amber-400', details: 'Target: Q1 2027' },
            ].map((item, i) => (
              <div key={i} className="p-4 rounded-xl bg-[var(--qp-bg)] border border-slate-700/80">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-white">{item.reg}</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold ${item.color} bg-current/10`}>{item.status}</span>
                </div>
                <p className="text-xs text-slate-400">{item.details}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="text-center py-8 border-t border-slate-800/80 text-slate-400 text-xs font-sans space-y-2">
          <p>Policy version-controlled in Git • Reviewed quarterly</p>
          <p>Last updated: 2026-12-03</p>
          <div className="flex items-center justify-center gap-4 mt-4">
            <a href="https://github.com/crucible-trade/crucible-security" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-slate-500 hover:text-[var(--qp-text)] transition-colors">
              <GitBranch className="w-4 h-4" /> Security Repo
            </a>
            <a href="/security" className="flex items-center gap-1 text-slate-500 hover:text-[var(--qp-text)] transition-colors">
              <Shield className="w-4 h-4" /> Security Center
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
