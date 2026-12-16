'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import {
  Search,
  Filter,
  TrendingUp,
  Shield,
  ShieldCheck,
  Users,
  Star,
  RefreshCw,
  Code2,
  Lock,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  FileCode,
  X,
  Play,
  Zap,
  BookOpen,
  Info,
  Store,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';

interface Listing {
  id: string;
  publisher_name?: string | null;
  strategy_name: string;
  description: string;
  asset_class: string;
  instruments: string[];
  verified_since: string | null;
  total_return_pct: number | null;
  cagr_pct: number | null;
  sharpe_ratio: number | null;
  max_drawdown_pct: number | null;
  win_rate_pct: number | null;
  total_trades: number | null;
  verification_status: string;
  verification_hash?: string | null;
  verification_broker: string | null;
  subscription_type: string;
  monthly_fee_inr: number;
  current_subscribers: number;
  tags: string[];
  equity_curve_json: number[];
}

type SortBy = 'sharpe_ratio' | 'subscribers' | 'return';

export function MarketplaceBrowse({ userId }: { userId: string }) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortBy>('sharpe_ratio');
  const [assetFilter, setAssetFilter] = useState<string>('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [showCharter, setShowCharter] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);

  useEffect(() => {
    fetchListings();
  }, [sortBy, assetFilter, verifiedOnly]);

  async function fetchListings() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ sort_by: sortBy });
      if (assetFilter) params.set('asset_class', assetFilter);
      if (verifiedOnly) params.set('verified_only', 'true');

      const resp = await fetch(`/api/marketplace?endpoint=listings&${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        setListings([]);
        setError(data.error || data.detail || 'Marketplace listings are unavailable');
        return;
      }
      setListings(Array.isArray(data.listings) ? data.listings : []);
    } catch (err) {
      setListings([]);
      setError('Marketplace listings are unavailable');
      console.error('[Marketplace] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function subscribeToListing(listing: Listing) {
    setSubscribing(true);
    setNotice(null);
    try {
      const resp = await fetch('/api/marketplace?endpoint=subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscriber_id: userId,
          listing_id: listing.id,
          copy_mode: 'SIGNALS_ONLY',
          capital_allocated: 0,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || data.detail || 'Subscription request failed');
      setNotice(`Subscription request persisted for ${listing.strategy_name}. No broker deployment or live routing was enabled.`);
      setSelectedListing(null);
    } catch (err: any) {
      setNotice(err.message || 'Subscription request failed. No deployment was created.');
    } finally {
      setSubscribing(false);
    }
  }

  const filtered = searchQuery
    ? listings.filter(l =>
        l.strategy_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (l.publisher_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        l.tags.some(t => t.includes(searchQuery.toLowerCase()))
      )
    : listings;

  return (
    <div className="space-y-4 select-none font-sans">
      {/* ── Sleek Marketplace Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500 shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight font-sans">
              Strategy Marketplace
            </h1>
            <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold flex items-center gap-1">
              <Code2 className="w-3 h-3" />
              100% White-Box
            </span>
          </div>
        </div>

        {/* Right Search, Filters & Docs */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
          <div className="relative flex-1 sm:w-48">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--qp-text-dim)]" />
            <input
              type="text"
              placeholder="Search strategies..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-xs text-[var(--qp-text)] focus:outline-none focus:border-sky-500 font-sans"
            />
          </div>

          <select
            value={assetFilter}
            onChange={e => setAssetFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl text-xs font-sans bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] cursor-pointer"
          >
            <option value="">All Assets</option>
            <option value="EQUITY">Equity</option>
            <option value="OPTIONS">Options</option>
            <option value="FUTURES">Futures</option>
          </select>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as SortBy)}
            className="px-2.5 py-1.5 rounded-xl text-xs font-sans bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] cursor-pointer"
          >
            <option value="sharpe_ratio">Sort: Sharpe</option>
            <option value="return">Sort: Return</option>
            <option value="subscribers">Sort: Subs</option>
          </select>

          <label className="flex items-center gap-1.5 text-[11px] text-[var(--qp-text-muted)] cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={e => setVerifiedOnly(e.target.checked)}
              className="rounded border-[var(--qp-border)] text-sky-600 focus:ring-0"
            />
            <span className="hidden md:inline">Verified only</span>
          </label>

          <button
            type="button"
            onClick={() => setShowCharter(!showCharter)}
            className="p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="SEBI & White-Box Compliance Charter"
          >
            <Shield className="w-3.5 h-3.5 text-sky-500" />
          </button>

          <button
            type="button"
            onClick={() => setIsManualOpen(true)}
            className="flex items-center  p-1.5 rounded-xl bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-xs font-medium text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
            title="Open User Manual"
 aria-label="User Manual">
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* Collapsible White-Box Compliance Charter */}
      {showCharter && (
        <div className="p-3 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-1 text-xs animate-in fade-in">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--qp-text)]">
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-sky-500" />
              <span>SEBI &amp; White-Box Algorithm Compliance Charter</span>
            </div>
            <button onClick={() => setShowCharter(false)} className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">
            Crucible operates strictly as quant software infrastructure SaaS. All marketplace strategies provide 100% inspectable mathematical logic, indicators, and execution parameters. Crucible is not a SEBI-registered PMS or Investment Adviser. Trades execute exclusively in your personal demat account under BYOB.
          </p>
        </div>
      )}

      {(error || notice) && (
        <div className={`p-3 rounded-xl border text-xs ${error ? 'border-amber-500/30 bg-amber-500/5 text-amber-600 dark:text-amber-400' : 'border-sky-500/30 bg-sky-500/5 text-sky-600 dark:text-sky-400'}`} role="status">
          {error || notice}
        </div>
      )}

      {/* Listings Grid */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <RefreshCw className="w-6 h-6 animate-spin text-[var(--qp-text-muted)]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              onSelect={() => setSelectedListing(listing)}
            />
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full text-center py-12 text-[var(--qp-text-muted)]">
              {error ? 'No persisted marketplace records can be displayed' : 'No persisted strategies found matching your filters'}
            </div>
          )}
        </div>
      )}

      {/* Strategy Detail & White-Box Inspection Modal */}
      {selectedListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setSelectedListing(null)}
              className="absolute top-4 right-4 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] p-1 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Modal Header */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-xl font-bold text-[var(--qp-text)] font-sans">{selectedListing.strategy_name}</h2>
                {selectedListing.verification_status === 'VERIFIED' && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> VERIFIED TRACK RECORD
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--qp-text-muted)] font-sans">
                Published by <span className="text-[var(--qp-text)] font-semibold">{selectedListing.publisher_name || 'Publisher not supplied'}</span> - {selectedListing.verification_status === 'VERIFIED' ? `Verification evidence via ${selectedListing.verification_broker || 'persisted trade records'}` : 'No independently backed verification'}
              </p>
            </div>

            {/* Performance Grid */}
            <div className="grid grid-cols-4 gap-3 p-3.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <div className="text-center">
                <span className="text-[9px] font-sans text-[var(--qp-text-dim)] uppercase block">Total Return</span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{selectedListing.total_return_pct === null ? 'Unavailable' : `${selectedListing.total_return_pct}%`}</span>
              </div>
              <div className="text-center">
                <span className="text-[9px] font-sans text-[var(--qp-text-dim)] uppercase block">Sharpe</span>
                <span className="text-sm font-bold text-sky-600 dark:text-zinc-300">{selectedListing.sharpe_ratio ?? 'Unavailable'}</span>
              </div>
              <div className="text-center">
                <span className="text-[9px] font-sans text-[var(--qp-text-dim)] uppercase block">Max Drawdown</span>
                <span className="text-sm font-bold text-rose-600 dark:text-rose-400">{selectedListing.max_drawdown_pct === null ? 'Unavailable' : `${selectedListing.max_drawdown_pct}%`}</span>
              </div>
              <div className="text-center">
                <span className="text-[9px] font-sans text-[var(--qp-text-dim)] uppercase block">Win Rate</span>
                <span className="text-sm font-bold text-[var(--qp-text)]">{selectedListing.win_rate_pct === null ? 'Unavailable' : `${selectedListing.win_rate_pct}%`}</span>
              </div>
            </div>

            {/* White-Box Logic Inspection Box */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--qp-text)]">
                <Code2 className="w-4 h-4 text-sky-600 dark:text-zinc-300" />
                <span>White-Box Algorithmic Architecture</span>
              </div>
              <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
                {selectedListing.description}
              </p>
              <div className="p-3 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)] text-[11px] font-sans text-[var(--qp-text-muted)] space-y-1.5">
                <div className="flex justify-between">
                  <span>Target Universe:</span>
                  <span className="text-[var(--qp-text)] font-semibold">{(selectedListing.instruments || []).join(', ') || 'Unspecified'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Asset Class:</span>
                  <span className="text-[var(--qp-text)] font-semibold">{selectedListing.asset_class}</span>
                </div>
                <div className="flex justify-between">
                  <span>Audit Trail Hash:</span>
                  <span className="text-sky-600 dark:text-zinc-300 font-sans text-[10px]">{selectedListing.verification_hash ? `Supplied hash: ${selectedListing.verification_hash.slice(0, 16)}...` : 'Unavailable'}</span>
                </div>
              </div>
            </div>

            {/* Statutory Disclaimer */}
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-800 dark:text-amber-300 space-y-1 font-sans">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>SEBI Risk &amp; Non-Advisory Notice</span>
              </div>
              <p className="leading-normal">
                Strategy subscriptions grant software execution licenses only. Algorithmic trading involves inherent capital risk. Past returns are historical and do not guarantee future profits.
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--qp-border)]">
              <div>
                <span className="text-xs text-[var(--qp-text-muted)] block">License Fee</span>
                <span className="text-base font-bold text-[var(--qp-text)]">
                  {selectedListing.monthly_fee_inr > 0 ? `₹${selectedListing.monthly_fee_inr.toLocaleString('en-IN')}/mo` : 'Free Open Source'}
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => subscribeToListing(selectedListing)}
                  disabled={subscribing}
                  className="px-5 py-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium text-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{subscribing ? 'Submitting...' : 'Request Signals Subscription'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Manual Modal */}
      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="strategies"
      />
    </div>
  );
}

function ListingCard({ listing, onSelect }: { listing: Listing; onSelect: () => void }) {
  const isVerified = listing.verification_status === 'VERIFIED' && Boolean(listing.verification_hash);
  const formatMetric = (value: number | null, digits: number, suffix = '') =>
    value === null || value === undefined ? '-?' : `${value.toFixed(digits)}${suffix}`;

  return (
    <div className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-focus)] transition-all flex flex-col justify-between shadow-xs hover:shadow-sm group">
      <div>
        {/* Header */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="text-base font-bold text-[var(--qp-text)] truncate">{listing.strategy_name}</h3>
              {isVerified && (
                <span className="shrink-0 px-1.5 py-0.5 rounded text-[8px] font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-0.5">
                  <ShieldCheck className="w-2.5 h-2.5" /> VERIFIED
                </span>
              )}
            </div>
            <span className="text-xs text-[var(--qp-text-muted)] font-sans">by {listing.publisher_name || 'Publisher not supplied'}</span>
          </div>
          {listing.monthly_fee_inr > 0 ? (
            <span className="text-xs font-bold text-[var(--qp-text)] font-sans">₹{listing.monthly_fee_inr.toLocaleString('en-IN')}/mo</span>
          ) : (
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-sans">FREE</span>
          )}
        </div>

        {/* Description */}
        <p className="text-xs text-[var(--qp-text-muted)] mb-4 line-clamp-2 leading-relaxed">
          {listing.description}
        </p>

        {/* Sparkline */}
        {(listing.equity_curve_json || []).length > 0 && (
          <div className="h-10 flex items-end gap-[2px] mb-4 p-1 rounded-lg bg-[var(--qp-bg)]">
            {listing.equity_curve_json.slice(-30).map((val, idx, arr) => {
              const min = Math.min(...arr);
              const max = Math.max(...arr);
              const norm = (val - min) / (max - min || 1);
              return (
                <div
                  key={idx}
                  className="flex-1 rounded-t-sm bg-sky-500/50 dark:bg-zinc-200 text-zinc-900/50 group-hover:bg-sky-500 dark:group-hover:bg-zinc-200 text-zinc-900 transition"
                  style={{ height: `${Math.max(norm * 100, 8)}%` }}
                />
              );
            })}
          </div>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-4 gap-2 mb-4 p-2.5 rounded-xl bg-[var(--qp-bg)] border border-[var(--qp-border)]">
          <MetricCell label="Return" value={formatMetric(listing.total_return_pct, 1, '%')} positive={(listing.total_return_pct ?? 0) > 0} />
          <MetricCell label="Sharpe" value={formatMetric(listing.sharpe_ratio, 2)} positive={(listing.sharpe_ratio ?? 0) > 1.5} />
          <MetricCell label="Max DD" value={formatMetric(listing.max_drawdown_pct, 1, '%')} positive={(listing.max_drawdown_pct ?? -100) > -10} />
          <MetricCell label="Win Rate" value={formatMetric(listing.win_rate_pct, 0, '%')} positive={(listing.win_rate_pct ?? 0) > 55} />
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-3 border-t border-[var(--qp-border)]">
        <div className="flex items-center gap-3 text-[10px] text-[var(--qp-text-muted)] font-sans">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3 text-[var(--qp-text-dim)]" /> {listing.current_subscribers}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--qp-bg)] border border-[var(--qp-border)]">{listing.asset_class}</span>
          {isVerified && listing.verification_broker && (
            <span className="hidden sm:inline">via {listing.verification_broker}</span>
          )}
        </div>
        <button
          onClick={onSelect}
          className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer"
        >
          Inspect Logic
        </button>
      </div>
    </div>
  );
}

function MetricCell({ label, value, positive }: { label: string; value: string; positive: boolean }) {
  return (
    <div className="text-center">
      <div className="text-[8px] font-sans text-[var(--qp-text-dim)] uppercase">{label}</div>
      <div className={`text-xs font-bold font-sans ${positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
        {value}
      </div>
    </div>
  );
}
