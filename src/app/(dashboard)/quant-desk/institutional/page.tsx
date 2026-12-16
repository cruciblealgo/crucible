'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, ArrowRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

export default function InstitutionalDeskPage() {
  const router = useRouter();

  useEffect(() => {
    // Automatically route to Furnace Builder where Institutional Suite lives
    const timer = setTimeout(() => {
      router.replace('/builder?tier=institutional');
    }, 600);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[65vh] p-6 text-center">
      <div className="max-w-md p-8 rounded-3xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xl space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mx-auto shadow-inner">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-sans font-medium mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Consolidated Into Furnace Studio</span>
          </div>
          <h2 className="text-xl font-bold text-[var(--qp-text)]">
            Institutional Suite Relocated
          </h2>
          <p className="text-xs text-[var(--qp-text-muted)] mt-2 leading-relaxed">
            Institutional risk models (DSR, TCA, Net Greeks, IV Drift) are integrated directly inside <strong>Furnace AI Builder</strong> alongside the Standard and Pro Quant suites.
          </p>
        </div>

        <Link
          href="/builder?tier=institutional"
          className="inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-lg shadow-purple-600/20 transition-all cursor-pointer"
        >
          <span>Open Furnace AI Builder</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
