'use client';

import React from 'react';
import { SearchX, X, RefreshCw } from 'lucide-react';

export interface NoSearchResultsProps {
  query?: string;
  title?: string;
  description?: string;
  onClear?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ElementType<{ className?: string }>;
}

export function NoSearchResults({
  query,
  title = 'No Matching Results Found',
  description,
  onClear,
  actionLabel,
  onAction,
  icon: Icon = SearchX,
}: NoSearchResultsProps) {
  return (
    <div className="py-12 px-4 text-center space-y-4 max-w-md mx-auto select-none font-sans">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--qp-surface)] border border-qp-border flex items-center justify-center text-qp-text-dim/60 shadow-lg">
        <Icon className="w-7 h-7 text-[var(--qp-text)]/60" />
      </div>

      <div className="space-y-1">
        <h3 className="text-sm font-bold text-qp-text font-sans">
          {title}
        </h3>
        <p className="text-xs text-qp-text-dim leading-relaxed">
          {description || (
            query ? (
              <>
                No records matched your search query <span className="text-[var(--qp-text)] font-bold">&quot;{query}&quot;</span>.
              </>
            ) : (
              'No matching items found for the selected criteria.'
            )
          )}
        </p>
      </div>

      <div className="flex items-center justify-center gap-2 pt-1">
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--qp-surface)] border border-qp-border text-qp-text-dim hover:text-[var(--qp-text)] text-xs font-bold transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Clear Filters
          </button>
        )}

        {onAction && actionLabel && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] hover:bg-[var(--qp-text)] text-[var(--qp-surface)]/90 text-qp-bg text-xs font-bold transition shadow-md shadow-none cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

export default NoSearchResults;
