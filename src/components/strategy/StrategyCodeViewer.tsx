'use client';

import React, { useState } from 'react';
import { Copy, Check, Download, FileCode, Cpu, ShieldCheck, Terminal } from 'lucide-react';
import { compileToLeanPython } from '@/lib/compilers/lean-compiler';

export interface StrategyCodeViewerProps {
  activeTab: 'rules' | 'python' | 'pinescript' | 'lean' | 'ast' | 'dsl';
  pythonCode?: string;
  pinescriptCode?: string;
  leanCode?: string;
  astJson?: any;
  crucibleDsl?: string;
  strategyName?: string;
}

export function StrategyCodeViewer({
  activeTab,
  pythonCode = '',
  pinescriptCode = '',
  leanCode = '',
  astJson,
  crucibleDsl = '',
  strategyName = 'strategy',
}: StrategyCodeViewerProps) {
  const [copied, setCopied] = useState(false);

  let currentCode = '';
  let fileExt = 'txt';
  let title = 'Code Viewer';

  if (activeTab === 'python') {
    currentCode = pythonCode;
    fileExt = 'py';
    title = 'Python Backtest & Live Execution Script';
  } else if (activeTab === 'pinescript') {
    currentCode = pinescriptCode;
    fileExt = 'pine';
    title = 'TradingView Pine Script v5';
  } else if (activeTab === 'lean') {
    currentCode = leanCode || (astJson ? compileToLeanPython(astJson, { timeframe: '15m' }) : '# Compile strategy to view QuantConnect LEAN Python');
    fileExt = 'py';
    title = 'QuantConnect LEAN (QCAlgorithm Python)';
  } else if (activeTab === 'ast') {
    currentCode = astJson ? (typeof astJson === 'string' ? astJson : JSON.stringify(astJson, null, 2)) : '// No AST compiled yet';
    fileExt = 'json';
    title = 'Deterministic Abstract Syntax Tree (AST JSON) — White-Box Specification';
  } else if (activeTab === 'dsl') {
    currentCode = crucibleDsl || '// No Crucible DSL generated yet';
    fileExt = 'dsl';
    title = 'Crucible DSL (Furnace-1 Token Representation)';
  }

  const handleCopy = async () => {
    if (!currentCode) return;
    await navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!currentCode) return;
    const blob = new Blob([currentCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = (strategyName || 'strategy').toLowerCase().replace(/[^a-z0-9]/g, '_');
    link.href = url;
    link.download = `${safeName}.${fileExt}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (activeTab === 'rules') return null;

  return (
    <div className="relative mt-3 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] p-4 font-sans text-xs text-[var(--qp-text)]">
      <div className="flex items-center justify-between border-b border-[var(--qp-border)] pb-3 mb-3">
        <div className="flex items-center gap-2">
          {activeTab === 'ast' ? (
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          ) : activeTab === 'dsl' ? (
            <Cpu className="w-4 h-4 text-amber-500" />
          ) : (
            <FileCode className="w-4 h-4 text-sky-500" />
          )}
          <span className="text-[var(--qp-text)] font-sans text-xs font-semibold">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-2.5 py-1 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-2.5 py-1 text-xs text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto max-h-[380px] leading-relaxed select-text font-mono text-[11px] text-[var(--qp-text-muted)] bg-[var(--qp-bg-secondary)] p-3 rounded-md">
        <code>{currentCode || '// No code generated yet'}</code>
      </pre>
    </div>
  );
}

export default StrategyCodeViewer;
