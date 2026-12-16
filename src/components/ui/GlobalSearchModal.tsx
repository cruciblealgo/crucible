'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import {
  Search, Rocket, LayoutDashboard, Wallet, LineChart, ShieldCheck, Cpu,
  FileText, CreditCard, Activity, TrendingUp, Layers, ArrowRight,
  Terminal, BookOpen, PieChart, Receipt, BarChart3, Settings, Users, Bell, Plug,
} from 'lucide-react';
import { FurnaceIcon } from '@/components/brand/FurnaceIcon';
import { FEATURES } from '@/config/features';
import {
  BaseDialog,
  dialogBackdropClasses,
} from '@/components/ui/dialog';

export interface SearchItem {
  id: string;
  title: string;
  description: string;
  href: string;
  category: 'Workspace' | 'Strategies' | 'Quant Desk' | 'Live Terminal' | 'Settings & Account' | 'Legal & Compliance';
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  keywords: string[];
}

const CATEGORIES: SearchItem['category'][] = [
  'Strategies',
  'Workspace',
  'Quant Desk',
  'Live Terminal',
  'Settings & Account',
  'Legal & Compliance',
];

const QUANT_DESK_EXTRA_IDS = new Set(['allocator', 'factors', 'auditor', 'marketplace', 'team']);

const SEARCH_ITEMS: SearchItem[] = [
  {
    id: 'dashboard', title: 'Dashboard', href: '/dashboard', category: 'Workspace',
    description: 'Workspace overview and portfolio metrics', icon: LayoutDashboard,
    keywords: ['home', 'overview', 'metrics', 'account summary'],
  },
  {
    id: 'strategies', title: 'Strategy Lab', href: '/strategies', category: 'Strategies',
    description: 'Manage saved strategies and inspect rules', icon: Layers,
    keywords: ['vault', 'portfolio', 'strategies', 'algorithms'],
  },
  {
    id: 'furnace', title: 'Strategy Studio (Furnace)', href: '/builder', category: 'Strategies',
    description: 'Build, backtest, and refine trading strategies in plain English', icon: FurnaceIcon,
    keywords: ['ai', 'studio', 'compiler', 'prompt', 'strategy', 'backtest', 'algorithm'],
  },
  {
    id: 'templates', title: 'Templates & Blueprints', href: '/templates', category: 'Strategies',
    description: 'Explore strategy starting points', icon: FileText,
    keywords: ['examples', 'iron condor', 'straddle', 'ema', 'momentum', 'mean reversion'],
  },
  {
    id: 'allocator', title: 'Allocator', href: '/quant-desk/allocator', category: 'Quant Desk',
    description: 'Review portfolio allocations', icon: PieChart,
    keywords: ['portfolio', 'weights', 'allocation'],
  },
  {
    id: 'tca', title: 'Cost Analysis (TCA)', href: '/quant-desk/tca', category: 'Quant Desk',
    description: 'Analyze transaction costs and slippage', icon: Receipt,
    keywords: ['transaction', 'slippage', 'execution', 'fees'],
  },
  {
    id: 'factors', title: 'Factors', href: '/quant-desk/factors', category: 'Quant Desk',
    description: 'Explore factor analysis', icon: BarChart3,
    keywords: ['factor', 'exposure', 'risk'],
  },
  {
    id: 'auditor', title: 'Strategy Auditor', href: '/quant-desk/committee', category: 'Quant Desk',
    description: 'Review strategy assessments', icon: ShieldCheck,
    keywords: ['committee', 'audit', 'review'],
  },
  {
    id: 'analytics', title: 'Analytics', href: '/analytics', category: 'Quant Desk',
    description: 'Review backtest performance and risk', icon: LineChart,
    keywords: ['backtest', 'sharpe', 'drawdown', 'var', 'cagr', 'performance', 'risk'],
  },
  {
    id: 'intel', title: 'Markets', href: '/quant-desk/intel', category: 'Quant Desk',
    description: 'Market intelligence and option-chain analysis', icon: Activity,
    keywords: ['intel', 'pcr', 'option chain', 'max pain', 'fii dii', 'sentiment'],
  },
  {
    id: 'marketplace', title: 'Marketplace', href: '/quant-desk/marketplace', category: 'Quant Desk',
    description: 'Discover community strategies', icon: TrendingUp,
    keywords: ['community', 'shared algos', 'quant marketplace'],
  },
  {
    id: 'chart', title: 'Charts', href: '/chart', category: 'Quant Desk',
    description: 'Open market charts', icon: LineChart,
    keywords: ['markets', 'chart', 'prices'],
  },
  {
    id: 'deployments', title: 'Deployments & Live Bots', href: '/deployments', category: 'Live Terminal',
    description: 'Manage live and paper trading deployments', icon: Rocket,
    keywords: ['command center', 'paper trading', 'live trading', 'pnl', 'nodes'],
  },
  {
    id: 'live', title: 'Live Monitor', href: '/live', category: 'Live Terminal',
    description: 'Monitor active trading activity', icon: Activity,
    keywords: ['live', 'execution', 'positions'],
  },
  {
    id: 'brokers', title: 'Brokers', href: '/brokers', category: 'Live Terminal',
    description: 'Manage broker connections and API keys', icon: Wallet,
    keywords: ['gateway', 'credentials', 'alpaca', 'dhan', 'zerodha'],
  },
  {
    id: 'broker-setup', title: 'Broker Setup', href: '/broker-setup', category: 'Live Terminal',
    description: 'Set up a broker connection', icon: Wallet,
    keywords: ['connect', 'credentials', 'onboarding'],
  },
  {
    id: 'logs', title: 'Logs', href: '/logs', category: 'Live Terminal',
    description: 'Inspect execution events and errors', icon: Cpu,
    keywords: ['audit', 'telemetry', 'order log', 'execution trail', 'debug'],
  },
  {
    id: 'terminal', title: 'Quant Terminal', href: '/terminal', category: 'Live Terminal',
    description: 'Open the execution terminal', icon: Terminal,
    keywords: ['cloud', 'private terminal', 'execution', 'stream'],
  },
  {
    id: 'settings', title: 'Settings', href: '/settings', category: 'Settings & Account',
    description: 'Manage account settings', icon: Settings,
    keywords: ['account', 'preferences', 'profile'],
  },
  {
    id: 'team', title: 'Team', href: '/quant-desk/team', category: 'Settings & Account',
    description: 'Manage your workspace team', icon: Users,
    keywords: ['members', 'workspace'],
  },
  {
    id: 'notifications', title: 'Notifications', href: '/settings/notifications', category: 'Settings & Account',
    description: 'Manage notification preferences', icon: Bell,
    keywords: ['alerts', 'preferences'],
  },
  {
    id: 'webhooks', title: 'Webhooks', href: '/webhooks', category: 'Settings & Account',
    description: 'Manage webhook integrations', icon: Cpu,
    keywords: ['integrations', 'events'],
  },
  {
    id: 'mcp', title: 'MCP Connector', href: '/mcp', category: 'Settings & Account',
    description: 'Connect Claude, Gemini, and Cursor via MCP API keys', icon: Plug,
    keywords: ['mcp', 'claude', 'gemini', 'cursor', 'api key', 'connector', 'ai agent'],
  },
  {
    id: 'billing', title: 'Subscription & Plans', href: '/billing', category: 'Settings & Account',
    description: 'Manage subscriptions and billing', icon: CreditCard,
    keywords: ['billing', 'pricing', 'pro', 'upgrade', 'invoices', 'payment'],
  },
  {
    id: 'status', title: 'System Status', href: '/status', category: 'Settings & Account',
    description: 'View system status and telemetry', icon: Activity,
    keywords: ['uptime', 'health', 'server latency'],
  },
  {
    id: 'about', title: 'About Crucible', href: '/about', category: 'Legal & Compliance',
    description: 'Platform information and leadership', icon: BookOpen,
    keywords: ['founder', 'priyankit raj', 'architecture', 'company', 'contact'],
  },
  {
    id: 'compliance', title: 'Compliance', href: '/compliance', category: 'Legal & Compliance',
    description: 'Regulatory framework and risk disclosures', icon: ShieldCheck,
    keywords: ['sebi', 'regulations', 'vendor classification', 'risk disclosures'],
  },
  {
    id: 'terms', title: 'Terms of Service', href: '/terms', category: 'Legal & Compliance',
    description: 'User agreement and platform access terms', icon: FileText,
    keywords: ['legal', 'agreement', 'conditions'],
  },
  {
    id: 'privacy', title: 'Privacy Policy', href: '/privacy', category: 'Legal & Compliance',
    description: 'Data protection, user rights, and privacy practices', icon: ShieldCheck,
    keywords: ['dpdp', 'data protection', 'security policy', 'dpo'],
  },
];

export function GlobalSearchModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const router = useRouter();
  const visibleItems = React.useMemo(
    () =>
      FEATURES.ENABLE_QUANT_DESK_EXTRAS
        ? SEARCH_ITEMS
        : SEARCH_ITEMS.filter((item) => !QUANT_DESK_EXTRA_IDS.has(item.id)),
    []
  );

  const handleSelect = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <BaseDialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={dialogBackdropClasses} />
        <BaseDialog.Viewport className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto px-4 pt-[10vh] pb-8 sm:pt-[14vh]">
          <BaseDialog.Popup className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[var(--qp-text)] shadow-[0_24px_64px_-24px_rgba(0,0,0,0.6)] outline-none transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0 motion-reduce:transition-none">
            <BaseDialog.Title className="sr-only">Command Menu</BaseDialog.Title>
            <BaseDialog.Description className="sr-only">
              Search pages, strategies, tools, and settings across Crucible.
            </BaseDialog.Description>

            <Command label="Crucible Command Menu" className="flex flex-col">
              {/* Input Row */}
              <div className="flex items-center gap-2.5 border-b border-[var(--qp-border)] px-4">
                <Search className="w-4 h-4 text-[var(--qp-text-dim)] shrink-0" strokeWidth={1.75} />
                <Command.Input
                  autoFocus
                  placeholder="Jump to Studio, Deployments, Brokers, Docs..."
                  className="h-12 w-full bg-transparent text-sm text-[var(--qp-text)] placeholder:text-[var(--qp-text-dim)] focus:outline-none"
                />
                <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] px-1.5 py-0.5 font-code text-[10px] text-[var(--qp-text-dim)] shrink-0">
                  ESC
                </kbd>
              </div>

              {/* Scrollable Command List */}
              <Command.List className="max-h-[55dvh] overflow-y-auto p-2 overscroll-contain">
                <Command.Empty className="py-10 text-center text-xs text-[var(--qp-text-muted)]">
                  No matching pages or tools found.
                </Command.Empty>

                {CATEGORIES.map((category) => {
                  const items = visibleItems.filter((i) => i.category === category);
                  if (items.length === 0) return null;
                  return (
                    <Command.Group
                      key={category}
                      heading={category}
                      className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-[var(--qp-text-dim)] mb-1.5 last:mb-0"
                    >
                      {items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Command.Item
                            key={item.id}
                            value={`${item.title} ${item.description} ${item.category} ${item.keywords.join(' ')}`}
                            onSelect={() => handleSelect(item.href)}
                            className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left cursor-pointer transition-colors duration-100 data-[selected=true]:bg-[var(--qp-bg-secondary)] text-[var(--qp-text)]"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-7 h-7 rounded-md border border-[var(--qp-border)] bg-[var(--qp-bg)] flex items-center justify-center shrink-0 text-[var(--qp-text-muted)]">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[var(--qp-text)] truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[var(--qp-text-muted)] truncate">
                                  {item.description}
                                </div>
                              </div>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-[var(--qp-text-dim)] shrink-0 opacity-60" />
                          </Command.Item>
                        );
                      })}
                    </Command.Group>
                  );
                })}
              </Command.List>

              {/* Keyboard Legend Footer */}
              <div className="flex items-center justify-between border-t border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 px-4 py-2 text-[11px] text-[var(--qp-text-dim)]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <kbd className="rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] px-1 py-0.5 font-code text-[10px]">↑↓</kbd>
                    <span>Navigate</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <kbd className="rounded border border-[var(--qp-border)] bg-[var(--qp-surface)] px-1 py-0.5 font-code text-[10px]">↵</kbd>
                    <span>Open</span>
                  </span>
                </div>
                <span className="font-code text-[10px]">Crucible Command</span>
              </div>
            </Command>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
