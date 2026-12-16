'use client';

import React from 'react';
import { CRUCIBLE_MCP_TOOLS } from './types';

export function McpToolsCatalog() {
  return (
    <footer className="px-1 space-y-2">
      <span className="block text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--qp-text-dim)]">
        Available Tools
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {CRUCIBLE_MCP_TOOLS.map((tool) => (
          <span
            key={tool.name}
            className="bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded text-xs font-mono text-zinc-400"
            title={tool.title}
          >
            {tool.name}
          </span>
        ))}
      </div>
    </footer>
  );
}
