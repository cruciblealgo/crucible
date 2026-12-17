'use client';

import React, { useState, useEffect } from 'react';
import { Search } from 'lucide-react';
import { GlobalSearchModal } from './GlobalSearchModal';

interface UniversalSearchTriggerProps {
  variant?: 'compact' | 'full' | 'icon-only';
  className?: string;
}

// All mounted triggers share one listener and at most one modal owner.
const triggers = new Set<React.Dispatch<React.SetStateAction<boolean>>>();
let owner: React.Dispatch<React.SetStateAction<boolean>> | null = null;

function closeSearch() {
  owner?.(false);
  owner = null;
}

function openSearch(trigger: React.Dispatch<React.SetStateAction<boolean>>) {
  if (owner) return;
  owner = trigger;
  trigger(true);
}

function handleSearchShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
  event.preventDefault();
  if (event.repeat) return;
  const trigger = triggers.values().next().value;
  if (owner) closeSearch();
  else if (trigger) openSearch(trigger);
}

export function UniversalSearchTrigger({
  variant = 'compact',
  className = '',
}: UniversalSearchTriggerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsMac(navigator.platform.toUpperCase().includes('MAC'));
    triggers.add(setIsOpen);
    if (triggers.size === 1) window.addEventListener('keydown', handleSearchShortcut);
    return () => {
      triggers.delete(setIsOpen);
      if (owner === setIsOpen) owner = null;
      if (triggers.size === 0) window.removeEventListener('keydown', handleSearchShortcut);
    };
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={event => {
          event.currentTarget.focus();
          openSearch(setIsOpen);
        }}
        aria-haspopup="dialog"
        aria-label="Search pages and tools"
        aria-keyshortcuts="Meta+K Control+K"
        title={`Search pages and tools (${isMac ? 'Cmd' : 'Ctrl'}+K)`}
        className={`flex min-w-0 items-center gap-2.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] px-3 py-2 text-xs text-[var(--qp-text-dim)] transition-smooth hover:bg-[var(--qp-surface-hover)] hover:text-[var(--qp-text)] active:scale-[0.98] ${variant === 'full' ? 'w-full' : ''} ${className}`}
      >
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
        {variant !== 'icon-only' && (
          <>
            <span className="min-w-0 flex-1 truncate text-left">Search workspace...</span>
            <kbd aria-hidden="true" className="hidden shrink-0 rounded border border-[var(--qp-border)] px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
              {isMac ? 'Cmd' : 'Ctrl'} K
            </kbd>
          </>
        )}
      </button>
      {isOpen && <GlobalSearchModal isOpen onClose={closeSearch} />}
    </>
  );
}

export default UniversalSearchTrigger;
