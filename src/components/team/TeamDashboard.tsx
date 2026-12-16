'use client';

import React, { useState, useEffect } from 'react';
import {
  Users,
  Shield,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  RefreshCw,
  UserPlus,
  Activity,
  BookOpen,
} from 'lucide-react';
import { UserManualModal } from '@/components/manual/UserManualModal';

interface Member {
  id: string;
  user_id: string;
  email?: string;
  name?: string;
  role: string;
  joined_at: string;
}

interface Review {
  id: string;
  strategy_id: string;
  strategy_name: string;
  submitted_by: string;
  submitter_name?: string;
  reviewer_name?: string;
  status: string;
  action_requested: string;
  notes: string;
  review_notes?: string;
  capital_requested?: number;
  created_at: string;
  reviewed_at?: string;
}

interface ActivityItem {
  id: string;
  user_name?: string;
  user_id?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, any>;
  created_at: string;
}

interface Org {
  id: string;
  name: string;
  slug: string;
  plan: string;
  max_members: number;
}

const ROLE_BADGES: Record<string, { bg: string; text: string }> = {
  OWNER: { bg: 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]', text: 'text-[var(--qp-text)] font-semibold' },
  SENIOR_TRADER: { bg: 'bg-sky-500/10 border border-sky-500/20', text: 'text-sky-600 dark:text-sky-400' },
  TRADER: { bg: 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]', text: 'text-[var(--qp-text-muted)]' },
  ANALYST: { bg: 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]', text: 'text-[var(--qp-text-muted)]' },
  VIEWER: { bg: 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)]', text: 'text-[var(--qp-text-dim)]' },
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  PENDING: <Clock className="w-3.5 h-3.5 text-amber-500" />,
  APPROVED: <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />,
  REJECTED: <XCircle className="w-3.5 h-3.5 text-rose-500" />,
  CHANGES_REQUESTED: <AlertCircle className="w-3.5 h-3.5 text-amber-500" />,
};

type Tab = 'members' | 'reviews' | 'activity';

export function TeamDashboard({ userId }: { userId: string }) {
  const [org, setOrg] = useState<Org | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('members');
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, [userId]);

  async function fetchData() {
    setLoading(true);
    setError(null);
    setOrg(null);
    setMembers([]);
    setReviews([]);
    setActivity([]);
    try {
      const orgRes = await fetch(`/api/team?endpoint=org&user_id=${encodeURIComponent(userId)}`);
      const orgData = await orgRes.json();
      if (!orgRes.ok) throw new Error(orgData.error || orgData.detail || 'Team governance is unavailable');
      if (!orgData.org?.id) return;

      setOrg(orgData.org);
      const orgId = encodeURIComponent(orgData.org.id);
      const [membersRes, reviewsRes, activityRes] = await Promise.all([
        fetch(`/api/team?endpoint=members&org_id=${orgId}`),
        fetch(`/api/team?endpoint=reviews&org_id=${orgId}`),
        fetch(`/api/team?endpoint=activity&org_id=${orgId}`),
      ]);
      const [membersData, reviewsData, activityData] = await Promise.all([
        membersRes.json(), reviewsRes.json(), activityRes.json(),
      ]);
      if (!membersRes.ok || !reviewsRes.ok || !activityRes.ok) {
        throw new Error('Some persisted team governance records are unavailable');
      }
      setMembers(membersData.members || []);
      setReviews(reviewsData.reviews || []);
      setActivity(activityData.activity || []);
    } catch (err: any) {
      setError(err.message || 'Team governance is unavailable');
      setOrg(null);
      setMembers([]);
      setReviews([]);
      setActivity([]);
      console.error('[Team] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'members', label: 'Members', count: members.length },
    { id: 'reviews', label: 'Reviews', count: reviews.filter(r => r.status === 'PENDING').length },
    { id: 'activity', label: 'Activity' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-6 h-6 animate-spin text-[var(--qp-text-muted)]" />
      </div>
    );
  }

  if (error || !org) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--qp-surface)] border border-dashed border-[var(--qp-border)] text-center space-y-3">
        <Users className="w-8 h-8 mx-auto text-[var(--qp-text-muted)]" />
        <h2 className="text-base font-bold text-[var(--qp-text)]">{error ? 'Team governance unavailable' : 'No organization found'}</h2>
        <p className="text-xs text-[var(--qp-text-muted)] max-w-md mx-auto">
          {error || 'No persisted organization, members, reviews, or activity records exist for this account. No sample governance records are shown.'}
        </p>
        <button onClick={fetchData} className="px-3 py-1.5 rounded-lg border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]">Retry</button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Ultra-Compact Single-Row Team Command Strip ── */}
      <div className="p-2.5 sm:p-3 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-sky-500">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-[var(--qp-text)] tracking-tight">
                {org?.name || 'Institutional Desk'}
              </h1>
              <span className="text-[10px] font-sans font-bold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                {org?.plan?.replace('_', ' ') || 'Institutional'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--qp-text-muted)] font-sans">
              Role-based strategy approval governance &amp; deployment audit log
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button disabled title="Invitation delivery is unavailable" className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] flex items-center gap-1.5 cursor-not-allowed">
            <UserPlus className="w-3.5 h-3.5" />
            <span>Invite unavailable</span>
          </button>

          <button
            onClick={fetchData}
            className="p-1.5 rounded-lg bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setIsManualOpen(true)}
            className="flex items-center  p-1.5 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-lg text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors cursor-pointer"
            title="User Manual"
 aria-label="User Manual">
            <BookOpen className="w-3.5 h-3.5 text-sky-500" />
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <KPICard icon={<Users className="w-3.5 h-3.5" />} label="Members" value={`${members.length}`} color="slate" />
        <KPICard icon={<Shield className="w-3.5 h-3.5" />} label="Pending Reviews" value={`${reviews.filter(r => r.status === 'PENDING').length}`} color="amber" />
        <KPICard icon={<CheckCircle className="w-3.5 h-3.5" />} label="Approved (30d)" value={`${reviews.filter(r => r.status === 'APPROVED').length}`} color="emerald" />
        <KPICard icon={<Activity className="w-3.5 h-3.5" />} label="Actions (7d)" value={`${activity.length}`} color="sky" />
      </div>

      {/* Tabs */}
      <div className="border-b border-[var(--qp-border)]">
        <div className="flex gap-1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'border-sky-500 text-sky-600 dark:text-sky-400 font-semibold'
                  : 'border-transparent text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
              }`}
            >
              {tab.label}
              {tab.count != null && tab.count > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400">
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content */}
      <div className="min-h-[400px]">
        {activeTab === 'members' && <MembersTab members={members} />}
        {activeTab === 'reviews' && <ReviewsTab reviews={reviews} />}
        {activeTab === 'activity' && <ActivityTab activity={activity} />}
      </div>

      <UserManualModal
        isOpen={isManualOpen}
        onClose={() => setIsManualOpen(false)}
        initialSection="institutional"
      />
    </div>
  );
}

function MembersTab({ members }: { members: Member[] }) {
  return (
    <div className="space-y-2">
      {members.map((member) => {
        const badge = ROLE_BADGES[member.role] || ROLE_BADGES.VIEWER;
        return (
          <div key={member.id} className="flex items-center gap-4 p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
            <div className="w-9 h-9 rounded-full bg-slate-800 text-white flex items-center justify-center text-sm font-bold shadow-xs">
              {(member.name || member.email || member.user_id || '?').charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-[var(--qp-text)]">{member.name || member.email || member.user_id}</span>
                <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase ${badge.bg} ${badge.text}`}>
                  {member.role.replace('_', ' ')}
                </span>
              </div>
              <span className="text-[10px] text-[var(--qp-text-muted)] font-sans">{member.email || 'Directory details unavailable'}</span>
            </div>
            <span className="text-[9px] text-[var(--qp-text-dim)] font-sans">
              Joined {new Date(member.joined_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ReviewsTab({ reviews }: { reviews: Review[] }) {
  return (
    <div className="space-y-3">
      {reviews.map((review) => (
        <div key={review.id} className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
          <div className="flex items-start justify-between mb-2">
            <div className="flex items-center gap-2">
              {STATUS_ICONS[review.status]}
              <span className="text-sm font-semibold text-[var(--qp-text)]">{review.strategy_name}</span>
            </div>
            <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
              review.status === 'APPROVED' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
              review.status === 'REJECTED' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400' :
              review.status === 'PENDING' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' :
              'bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }`}>
              {review.status.replace('_', ' ')}
            </span>
          </div>

          <div className="flex items-center gap-4 mb-2 text-[10px] text-[var(--qp-text-muted)]">
            <span>By: <strong className="text-[var(--qp-text)]">{review.submitter_name || review.submitted_by}</strong></span>
            <span>Action: <strong className="text-[var(--qp-text)]">{review.action_requested.replace('_', ' ')}</strong></span>
            {review.capital_requested && (
              <span>Capital: <strong className="text-[var(--qp-text)]">₹{(review.capital_requested / 100000).toFixed(1)}L</strong></span>
            )}
          </div>

          <p className="text-[11px] text-[var(--qp-text-muted)] leading-relaxed">{review.notes}</p>

          {review.review_notes && (
            <div className="mt-2 p-2 rounded-lg bg-[var(--qp-bg)] border border-[var(--qp-border)]">
              <span className="text-[9px] font-bold text-[var(--qp-text-dim)]">Review: </span>
              <span className="text-[10px] text-[var(--qp-text-muted)]">{review.review_notes}</span>
            </div>
          )}

          <div className="mt-2 text-[9px] font-sans text-[var(--qp-text-dim)]">
            {new Date(review.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      ))}
    </div>
  );
}

function ActivityTab({ activity }: { activity: ActivityItem[] }) {
  const actionLabels: Record<string, string> = {
    approved_review: 'approved a review for',
    submitted_review: 'submitted review for',
    killed_strategy: 'killed deployment',
    created_strategy: 'created strategy',
    invited_member: 'invited a member',
  };

  return (
    <div className="space-y-1">
      {activity.map((item) => (
        <div key={item.id} className="flex items-center gap-3 py-3 border-b border-[var(--qp-border)] last:border-0">
          <div className="w-7 h-7 rounded-full bg-[var(--qp-surface)] border border-[var(--qp-border)] flex items-center justify-center text-[10px] font-bold text-[var(--qp-text-muted)]">
            {(item.user_name || item.user_id || '?').charAt(0)}
          </div>
          <div className="flex-1 text-xs text-[var(--qp-text)]">
            <strong>{item.user_name || item.user_id || 'Unknown actor'}</strong>{' '}
            <span className="text-[var(--qp-text-muted)]">{actionLabels[item.action] || item.action}</span>{' '}
            <span className="font-sans text-[10px] text-[var(--qp-text-dim)]">{item.entity_id}</span>
          </div>
          <span className="text-[9px] font-sans text-[var(--qp-text-dim)] shrink-0">
            {getTimeAgo(item.created_at)}
          </span>
        </div>
      ))}
    </div>
  );
}

function KPICard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  const colorMap: Record<string, string> = {
    sky: 'text-sky-600 dark:text-sky-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
    amber: 'text-amber-600 dark:text-amber-400',
    slate: 'text-[var(--qp-text)]',
  };

  return (
    <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)]">
      <div className="flex items-center gap-2 mb-2">
        <span className={colorMap[color] || 'text-[var(--qp-text-muted)]'}>{icon}</span>
        <span className="text-[9px] font-sans uppercase text-[var(--qp-text-muted)]">{label}</span>
      </div>
      <div className={`text-xl font-bold ${colorMap[color] || 'text-[var(--qp-text)]'}`}>{value}</div>
    </div>
  );
}

function getTimeAgo(dateStr: string): string {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return `${Math.floor(diffHrs / 24)}d ago`;
}
