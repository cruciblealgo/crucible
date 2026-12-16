'use client';

import React from 'react';
import { Activity, ArrowRight, CheckCircle2, FileSearch, ShieldCheck, Terminal } from 'lucide-react';
import { CrucibleIcon } from '@/components/brand/CrucibleLogo';

export default function AnnouncementCardPage() {
  return (
    <div className="min-h-screen bg-[#030712] flex items-center justify-center p-4">
      <div
        id="social-card-square"
        className="w-[1080px] h-[1080px] bg-[#070B14] relative overflow-hidden flex flex-col justify-between p-14 select-none font-sans text-white border border-slate-800/80 shadow-2xl"
        style={{
          backgroundImage: `
            radial-gradient(circle at 15% 15%, rgba(249, 115, 22, 0.08) 0%, transparent 40%),
            radial-gradient(circle at 85% 20%, rgba(56, 189, 248, 0.10) 0%, transparent 45%),
            linear-gradient(to bottom, #070B14 0%, #05080F 100%)
          `,
        }}
      >
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.04]"
          style={{
            backgroundImage: 'linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <header className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-slate-900/90 border border-slate-700/60 flex items-center justify-center shadow-lg p-2">
              <CrucibleIcon className="w-8 h-8 text-white" />
            </div>
            <div>
              <div className="text-2xl font-black tracking-[-0.03em] text-white">CRUCIBLE</div>
              <p className="text-xs text-slate-400 tracking-wide font-medium">Quantitative Research &amp; Broker Integration Tools</p>
            </div>
          </div>
          <div className="px-4 py-2 rounded-full border border-slate-700 text-xs font-sans text-slate-300">
            PRODUCT CAPABILITY OVERVIEW
          </div>
        </header>

        <main className="relative z-10 space-y-6 my-auto">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold uppercase tracking-wider">
              <Terminal className="w-3.5 h-3.5" />
              <span>Strategy Studio</span>
            </div>
            <h1 className="text-5xl font-black tracking-[-0.035em] text-white leading-[1.08] max-w-4xl">
              Define trading rules.<br />
              <span className="text-sky-300">Research carefully.</span><br />
              Connect your broker.
            </h1>
            <p className="text-base text-slate-300 max-w-3xl leading-relaxed">
              A workflow for translating user-defined ideas into structured strategy specifications,
              reviewing historical simulations, and connecting supported broker APIs for authorized execution.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-700/60 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-800">
              <span className="text-xs font-sans font-medium text-slate-400">Example workflow · no performance results</span>
              <span className="text-xs font-sans text-slate-400">US &amp; Indian market tooling</span>
            </div>
            <div className="grid grid-cols-3 gap-4">
              {[
                {
                  icon: Terminal,
                  step: '01',
                  title: 'Describe',
                  body: 'Express entry, exit, sizing, and risk rules in plain English. Inspect the resulting strategy specification.',
                },
                {
                  icon: FileSearch,
                  step: '02',
                  title: 'Evaluate',
                  body: 'Choose source data and execution assumptions. Review modeled results and separate out-of-sample checks.',
                },
                {
                  icon: Activity,
                  step: '03',
                  title: 'Review & connect',
                  body: 'Use paper-trading checks and inspect orders before handing them to a supported, user-authorized broker workflow.',
                },
              ].map(({ icon: Icon, step, title, body }) => (
                <div key={step} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <Icon className="w-5 h-5 text-sky-300" />
                    <span className="text-xs font-sans text-slate-500">{step}</span>
                  </div>
                  <h2 className="text-xl font-bold">{title}</h2>
                  <p className="text-xs leading-relaxed text-slate-400">{body}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 text-xs text-amber-100 leading-relaxed">
              Illustrative product workflow only. No backtest, live execution, validation, latency, or financial performance result is asserted.
              Trading involves substantial risk, and modeled results do not guarantee future returns.
            </div>
          </div>
        </main>

        <footer className="relative z-10 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-6">
            <span className="flex items-center gap-1.5 text-slate-300"><CheckCircle2 className="w-3.5 h-3.5" /> User-defined rules</span>
            <span className="text-slate-700">•</span>
            <span className="flex items-center gap-1.5 text-slate-300"><ShieldCheck className="w-3.5 h-3.5" /> Configurable risk controls</span>
            <span className="text-slate-700">•</span>
            <span className="flex items-center gap-1.5 text-slate-300"><ArrowRight className="w-3.5 h-3.5" /> Supported broker APIs</span>
          </div>
          <span className="font-sans font-bold">cruciblealgo.com</span>
        </footer>
      </div>
    </div>
  );
}
