'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { LayoutGroup, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/AuthProvider';
import {
  parseAddClientPrompt,
  parsePortfolioPromptAllocations,
} from '@/lib/assistant/workspace-assistant';

type ChatMode = 'strategy' | 'portfolio' | 'advisor';

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
  actionLink?: { label: string; href: string };
  consentLinks?: Array<{ label: string; url: string }>;
}

interface ChatSession {
  id: string;
  mode: ChatMode;
  title: string;
  updatedAt: number;
  messages: ChatMsg[];
}

const STORAGE_KEY = 'crucible_mobile_chat_sessions_v1';
const MAX_SESSIONS = 30;

const MODE_LABELS: Record<ChatMode, string> = {
  strategy: 'Strategy',
  portfolio: 'Portfolio',
  advisor: 'Advisor',
};

const STARTER_PROMPTS: Record<ChatMode, string[]> = {
  strategy: [
    'RSI < 30 mean reversion on RELIANCE 15m with 1.5% stop-loss',
    'EMA 20/50 crossover momentum on NIFTY 5m',
  ],
  portfolio: [
    '60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES',
    '40% SPY, 40% QQQ, 20% TLT',
  ],
  advisor: [
    'Preview rebalance drift across all active clients',
    'Generate consent links for pending client rebalances',
  ],
};

function createWelcomeMessage(): ChatMsg {
  return {
    id: 'welcome',
    role: 'assistant',
    text: 'Select Strategy or Portfolio below to build, backtest, and launch — or open the menu for recent chats and your account.',
  };
}

function createSessionId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function MobileUnifiedChatPage() {
  const { user, tier } = useAuth();
  const isAdvisorTier = tier === 'institutional';

  const [mode, setMode] = useState<ChatMode>('strategy');
  const [activeSessionId, setActiveSessionId] = useState<string>(() => createSessionId());
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingCsv, setPendingCsv] = useState<{ name: string; content: string } | null>(null);
  const [pendingImage, setPendingImage] = useState<{ name: string } | null>(null);

  const [isListening, setIsListening] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        inputRef.current?.focus();
      }
    };
    recognitionRef.current = recognition;
  }, []);

  const toggleMic = () => {
    if (!recognitionRef.current) {
      toast.info('Voice input is not supported in this browser.');
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
      } catch {
        setIsListening(false);
      }
    }
  };

  const availableModes: ChatMode[] = useMemo(
    () => (isAdvisorTier ? ['strategy', 'portfolio', 'advisor'] : ['strategy', 'portfolio']),
    [isAdvisorTier]
  );

  // Guard against non-institutional users landing in advisor mode
  useEffect(() => {
    if (!isAdvisorTier && mode === 'advisor') {
      setMode('strategy');
    }
  }, [isAdvisorTier, mode]);

  // Hydrate recent sessions from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatSession[];
        if (Array.isArray(parsed)) {
          setSessions(parsed);
        }
      }
    } catch {
      // Ignore malformed localStorage
    }
  }, []);

  // Persist current conversation to localStorage once the user has sent at least one message
  useEffect(() => {
    const hasUserMessage = messages.some((m) => m.role === 'user');
    if (!hasUserMessage) return;

    const firstUserMsg = messages.find((m) => m.role === 'user');
    const title = (firstUserMsg?.text || 'New Chat').slice(0, 48);

    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== activeSessionId);
      const next: ChatSession[] = [
        {
          id: activeSessionId,
          mode,
          title,
          updatedAt: Date.now(),
          messages,
        },
        ...filtered,
      ].slice(0, MAX_SESSIONS);

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [messages, activeSessionId, mode]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, busy]);

  const pushMsg = (msg: Omit<ChatMsg, 'id'>) => {
    setMessages((prev) => [
      ...prev,
      { ...msg, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
    ]);
  };

  const handleNewChat = (targetMode?: ChatMode) => {
    setActiveSessionId(createSessionId());
    setMessages([createWelcomeMessage()]);
    setInput('');
    setPendingCsv(null);
    setPendingImage(null);
    if (targetMode) {
      setMode(targetMode);
    }
    setDrawerOpen(false);
  };

  const handleLoadSession = (session: ChatSession) => {
    const safeMode = !isAdvisorTier && session.mode === 'advisor' ? 'strategy' : session.mode;
    setActiveSessionId(session.id);
    setMode(safeMode);
    setMessages(session.messages.length > 0 ? session.messages : [createWelcomeMessage()]);
    setDrawerOpen(false);
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
    if (sessionId === activeSessionId) {
      handleNewChat();
    }
  };

  const attachFile = async (file: File) => {
    if (file.type.startsWith('image/')) {
      setPendingImage({ name: file.name });
      setPendingCsv(null);
      toast.info(`Attached ${file.name}.`);
    } else {
      const content = await file.text();
      setPendingCsv({ name: file.name, content });
      setPendingImage(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await attachFile(file);
    e.target.value = '';
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed && !pendingCsv && !pendingImage) return;
    if (busy) return;

    const userText =
      trimmed || (pendingCsv ? `Import ${pendingCsv.name}` : `Analyze ${pendingImage?.name}`);
    const csvPayload = pendingCsv;
    const imgPayload = pendingImage;

    setInput('');
    setPendingCsv(null);
    setPendingImage(null);
    pushMsg({
      role: 'user',
      text: userText,
      attachmentName: csvPayload?.name || imgPayload?.name,
    });
    setBusy(true);

    try {
      if (mode === 'strategy') {
        const res = await fetch('/api/ai-builder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: userText }),
        });
        const data = await res.json();
        if (!res.ok || !data.template) {
          pushMsg({
            role: 'assistant',
            text:
              data.error ||
              'Could not synthesize strategy. Try specifying symbol, timeframe, entry, and stop-loss.',
          });
        } else {
          const name = data.template?.meta?.name || 'Synthesized Strategy';
          pushMsg({
            role: 'assistant',
            text: `Built "${name}". Open Studio to inspect the node graph, run a backtest, or launch paper trading.`,
            actionLink: { label: 'Open in Studio', href: '/builder' },
          });
        }
        return;
      }

      if (mode === 'portfolio') {
        let allocs = parsePortfolioPromptAllocations(userText);
        if (allocs.length === 0) {
          allocs = [
            { symbol: 'NIFTYBEES', weight: 60 },
            { symbol: 'GOLDBEES', weight: 25 },
            { symbol: 'LIQUIDBEES', weight: 15 },
          ];
        }
        const totalW = allocs.reduce((s, a) => s + a.weight, 0);
        const assets = allocs.map((a) => ({
          symbol: a.symbol,
          weightPct:
            totalW > 0
              ? Number(((a.weight / totalW) * 100).toFixed(2))
              : Number((100 / allocs.length).toFixed(2)),
          market: 'IN' as const,
        }));

        const btRes = await fetch('/api/portfolio/live-backtest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assets,
            cadence: 'MONTHLY',
            driftTolerancePct: 5,
            cashReservePct: 0,
            initialCapital: 500000,
            lookbackRange: '5y',
          }),
        });
        const btData = await btRes.json();
        const cagr =
          typeof btData?.metrics?.cagr === 'number'
            ? `${btData.metrics.cagr.toFixed(1)}% CAGR`
            : '5Y historical run';
        pushMsg({
          role: 'assistant',
          text: `Prepared ${assets.map((a) => `${a.symbol} ${a.weightPct}%`).join(', ')} (${cagr}).`,
          actionLink: { label: 'Open in Studio · Portfolio', href: '/portfolio' },
        });
        return;
      }

      // Advisor mode (institutional tier only)
      if (csvPayload) {
        const res = await fetch('/api/advisor/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'import_csv', csvText: csvPayload.content }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          pushMsg({ role: 'assistant', text: data.error || 'CSV import failed.' });
          return;
        }
        pushMsg({
          role: 'assistant',
          text: `Imported and KMS-encrypted ${(data.clients || []).length} client(s) from ${csvPayload.name}.`,
          actionLink: { label: 'Open Live · Clients', href: '/advisor' },
        });
        return;
      }

      if (imgPayload) {
        pushMsg({
          role: 'assistant',
          text: `Received ${imgPayload.name}. Paste holdings as "SYMBOL WEIGHT%" or attach a CSV to import directly into your KMS-encrypted roster.`,
          actionLink: { label: 'Open Live · Clients', href: '/advisor' },
        });
        return;
      }

      const lower = userText.toLowerCase();
      if (lower.includes('firm') || lower.includes('sebi') || lower.includes('ria')) {
        const firmMatch = userText.match(/(?:firm|name)\s+([a-zA-Z0-9\s&.-]{2,40})/i);
        const regMatch = userText.match(/(INA\d{6,}|CRD\d{4,})/i);
        const firm_name = firmMatch?.[1]?.trim() || 'Crucible Advisory';
        const res = await fetch('/api/advisor/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firm_name,
            regulator: regMatch?.[1]?.startsWith('INA') ? 'SEBI_IA' : 'SEC_RIA',
            registration_number: regMatch?.[1] || null,
            attestation_accepted: true,
          }),
        });
        const data = await res.json();
        pushMsg({
          role: 'assistant',
          text:
            res.ok && data.success
              ? `Saved firm "${firm_name}" and recorded attestation.`
              : data.error || 'Could not save firm profile.',
        });
        return;
      }

      if (lower.includes('rebalance') || lower.includes('handoff') || lower.includes('consent')) {
        const action = lower.includes('handoff') || lower.includes('consent')
          ? 'create_handoffs'
          : 'preview';
        const res = await fetch('/api/advisor/rebalance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          pushMsg({ role: 'assistant', text: data.error || 'Advisor rebalance failed.' });
          return;
        }
        if (action === 'create_handoffs' && (data.handoffs || []).length > 0) {
          pushMsg({
            role: 'assistant',
            text: `Generated ${data.handoffs.length} hash-locked consent link(s):`,
            consentLinks: data.handoffs.map((h: { clientName: string; consentUrl: string }) => ({
              label: h.clientName,
              url: h.consentUrl,
            })),
          });
        } else {
          pushMsg({
            role: 'assistant',
            text: `Calculated drift across ${(data.previews || []).length} active client(s).`,
            actionLink: { label: 'Open Live · Clients', href: '/advisor' },
          });
        }
        return;
      }

      const parsedClient = parseAddClientPrompt(userText);
      if (parsedClient && parsedClient.allocations.length > 0) {
        const res = await fetch('/api/advisor/clients', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_label: parsedClient.client_label,
            market: parsedClient.market,
            broker: parsedClient.broker,
            strategy_name: `${parsedClient.client_label} Model`,
            cash_available: parsedClient.cash_available,
            target_allocations: parsedClient.allocations.map((a) => ({
              symbol: a.symbol,
              weight: a.weight,
            })),
          }),
        });
        const data = await res.json();
        pushMsg({
          role: 'assistant',
          text:
            res.ok && data.success
              ? `Added ${parsedClient.client_label} (${parsedClient.broker}) with KMS-encrypted holdings.`
              : data.error || 'Could not add client.',
          actionLink:
            res.ok && data.success
              ? { label: 'Open Live · Clients', href: '/advisor' }
              : undefined,
        });
        return;
      }

      pushMsg({
        role: 'assistant',
        text: 'Attach a client CSV, add a client ("Add client Priya Sharma email priya@x.com"), or run "Preview rebalance" / "Create handoffs".',
      });
    } catch {
      pushMsg({ role: 'assistant', text: 'Network error. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const partitionedSessions = useMemo(() => {
    const groups: Record<ChatMode, ChatSession[]> = {
      strategy: [],
      portfolio: [],
      advisor: [],
    };
    for (const s of sessions) {
      if (s.mode === 'advisor' && !isAdvisorTier) continue;
      if (groups[s.mode]) {
        groups[s.mode].push(s);
      }
    }
    return groups;
  }, [sessions, isAdvisorTier]);

  const isFreshConversation = messages.length <= 1 && !messages.some((m) => m.role === 'user');
  const displayEmail = user?.email || 'Account';
  const displayTier =
    tier === 'institutional' ? 'Advisor' : tier === 'pro' ? 'Pro' : 'Starter';

  return (
    <div className="flex flex-col h-full bg-[var(--qp-bg)] text-[var(--qp-text)] relative">
      {/* Minimal Gemini-Style Top Bar */}
      <header className="shrink-0 h-12 px-3 flex items-center justify-between border-b border-[var(--qp-border)] bg-[var(--qp-bg)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open chat history"
            data-testid="chat-drawer-open"
            className="w-9 h-9 -ml-1 flex items-center justify-center rounded-lg text-[var(--qp-text)] hover:bg-[var(--qp-surface)] active:scale-95 transition-transform touch-manipulation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-[15px] font-semibold tracking-tight truncate">
            Crucible
          </span>
        </div>

        <button
          type="button"
          onClick={() => handleNewChat()}
          aria-label="New chat"
          data-testid="chat-new-session"
          className="w-9 h-9 -mr-1 flex items-center justify-center rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)] active:scale-95 transition-transform touch-manipulation"
        >
          <Plus className="w-5 h-5" />
        </button>
      </header>

      {/* Scrollable Chat Thread */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {messages.map((m) => (
          <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={
                m.role === 'user'
                  ? 'max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[14px] leading-relaxed bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[var(--qp-text)]'
                  : 'max-w-[92%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-[14px] leading-relaxed bg-transparent text-[var(--qp-text)]'
              }
            >
              {m.attachmentName && (
                <div className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-mono text-[var(--qp-text-muted)]">
                  <FileSpreadsheet className="w-3 h-3" />
                  <span>{m.attachmentName}</span>
                </div>
              )}
              <p className="whitespace-pre-wrap">{m.text}</p>

              {m.actionLink && (
                <Link
                  href={m.actionLink.href}
                  className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[12px] font-semibold text-[var(--qp-text)] hover:border-[var(--qp-text)]/40 transition-colors"
                >
                  <span>{m.actionLink.label}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}

              {m.consentLinks && m.consentLinks.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {m.consentLinks.map((cl) => (
                    <div
                      key={cl.url}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-surface)]"
                    >
                      <span className="text-[12px] font-medium truncate">{cl.label}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(cl.url);
                            toast.success(`Copied ${cl.label} link`);
                          }}
                          className="text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          Copy
                        </button>
                        <a
                          href={cl.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold underline"
                        >
                          Open
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Starter Suggestion Chips on Fresh Chat */}
        {isFreshConversation && (
          <div className="pt-2 flex flex-wrap gap-2">
            {STARTER_PROMPTS[mode].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleSend(sample)}
                className="text-left px-3 py-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] text-[12px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:border-[var(--qp-text)]/30 transition-colors touch-manipulation"
              >
                {sample}
              </button>
            ))}
          </div>
        )}

        {busy && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2 text-[13px] text-[var(--qp-text-muted)]">
              Thinking...
            </div>
          </div>
        )}
      </div>

      {/* Antigravity-Style Bottom Dock: Centered Mode Pill Slightly Up + Composer Card */}
      <div className="shrink-0 px-3 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+10px)] border-t border-[var(--qp-border)] bg-[var(--qp-bg)] space-y-2.5">
        {/* Centered Mode Toggle Pill */}
        <div className="relative flex items-center justify-center">
          <LayoutGroup id="chatModeToggleGroup">
            <div
              data-testid="chat-mode-pill"
              role="tablist"
              aria-label="Assistant mode"
              className={`inline-grid ${
                availableModes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
              } items-center rounded-full border border-[var(--qp-border)] bg-[var(--qp-surface)] p-0.5 shadow-2xs`}
            >
              {availableModes.map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMode(m)}
                    className={`relative px-4 py-1 rounded-full text-[11px] text-center transition-transform active:scale-[0.97] touch-manipulation cursor-pointer ${
                      active
                        ? 'text-[var(--qp-bg)] font-semibold'
                        : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] font-medium'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="chatModeSpringPill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                        className="absolute inset-0 rounded-full bg-[var(--qp-text)] z-0"
                      />
                    )}
                    <span className="relative z-10">{MODE_LABELS[m]}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>

          {mode === 'advisor' && isAdvisorTier && (
            <span className="absolute right-0 inline-flex items-center gap-1 text-[10px] font-mono text-[var(--qp-text-muted)]">
              <Lock className="w-2.5 h-2.5" />
              <span>KMS</span>
            </span>
          )}
        </div>

        {/* Antigravity-Style Composer Box (+ left, Mic & Send right) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void attachFile(file);
          }}
          className={`rounded-2xl border bg-[var(--qp-surface)] px-3 pt-2.5 pb-2 transition-colors ${
            isDraggingFile
              ? 'border-[#ff6a00] ring-1 ring-[#ff6a00]/40'
              : 'border-[var(--qp-border)] focus-within:border-[var(--qp-text)]/35'
          }`}
        >
          {(pendingCsv || pendingImage) && (
            <div className="mb-2 flex items-center justify-between px-2.5 py-1 rounded-lg border border-[var(--qp-border)] bg-[var(--qp-bg)] text-[12px]">
              <span className="flex items-center gap-1.5 truncate">
                {pendingCsv ? (
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-[var(--qp-accent)]" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[var(--qp-accent)]" />
                )}
                <span className="truncate">{pendingCsv?.name || pendingImage?.name}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setPendingCsv(null);
                  setPendingImage(null);
                }}
                aria-label="Remove attachment"
                className="p-0.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5 text-[var(--qp-text-muted)]" />
              </button>
            </div>
          )}

          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              mode === 'strategy'
                ? 'Describe your trading strategy...'
                : mode === 'portfolio'
                ? 'e.g. 60% NIFTYBEES, 25% GOLDBEES, 15% LIQUIDBEES'
                : 'Add client, drop CSV, or preview rebalance...'
            }
            className="w-full min-h-[28px] max-h-[120px] resize-none bg-transparent text-[16px] leading-snug text-[var(--qp-text)] placeholder:text-[var(--qp-text-muted)] focus:outline-none touch-manipulation"
          />

          <input
            ref={fileRef}
            type="file"
            accept=".csv,.tsv,.txt,.json,.pdf,text/csv,image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex items-center justify-between gap-2 pt-1.5">
            {/* Left: + Attach Files */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
              onClick={() => fileRef.current?.click()}
              aria-label="Attach files"
              title="Attach files (CSV, text, images)"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg-secondary)] transition-colors touch-manipulation cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </motion.button>

            {/* Right: Mic + Send */}
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                onClick={toggleMic}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={isListening ? 'Listening… tap to stop' : 'Voice input'}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors touch-manipulation cursor-pointer ${
                  isListening
                    ? 'bg-rose-500/15 text-rose-500 ring-1 ring-rose-500/40 animate-pulse'
                    : 'text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-bg-secondary)]'
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                onClick={() => handleSend()}
                disabled={busy || (!input.trim() && !pendingCsv && !pendingImage)}
                aria-label="Send message"
                className="w-8 h-8 flex items-center justify-center rounded-full bg-[var(--qp-text)] text-[var(--qp-bg)] disabled:opacity-35 transition-opacity touch-manipulation cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2.25} />
              </motion.button>
            </div>
          </div>
        </div>
      </div>

      {/* Left Slide-Over Drawer: Partitioned Recent Chats + Bottom Account */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-[70] flex"
          role="dialog"
          aria-modal="true"
          aria-label="Chat history and account"
          data-testid="chat-history-drawer"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />

          {/* Drawer Panel */}
          <aside className="relative z-10 w-[82%] max-w-[320px] h-full bg-[var(--qp-bg)] border-r border-[var(--qp-border)] flex flex-col">
            {/* Drawer Header */}
            <div className="shrink-0 h-12 px-3.5 flex items-center justify-between border-b border-[var(--qp-border)]">
              <span className="text-[14px] font-semibold tracking-tight">Recent Chats</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleNewChat()}
                  aria-label="Start new chat"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Partitioned Recent Chats */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
              {availableModes.map((sectionMode) => {
                const items = partitionedSessions[sectionMode];
                return (
                  <div key={sectionMode} data-testid={`drawer-section-${sectionMode}`}>
                    <div className="px-1.5 mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--qp-text-muted)]">
                        {MODE_LABELS[sectionMode]}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleNewChat(sectionMode)}
                        className="text-[11px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]"
                      >
                        + New
                      </button>
                    </div>

                    {items.length === 0 ? (
                      <p className="px-2 py-1.5 text-[12px] text-[var(--qp-text-muted)]/70">
                        No {MODE_LABELS[sectionMode].toLowerCase()} chats yet
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {items.map((session) => {
                          const isCurrent = session.id === activeSessionId;
                          return (
                            <div
                              key={session.id}
                              onClick={() => handleLoadSession(session)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleLoadSession(session);
                                }
                              }}
                              className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] cursor-pointer transition-colors ${
                                isCurrent
                                  ? 'bg-[var(--qp-surface)] text-[var(--qp-text)] font-medium border border-[var(--qp-border)]'
                                  : 'text-[var(--qp-text-muted)] hover:bg-[var(--qp-surface)] hover:text-[var(--qp-text)]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                <span className="truncate">{session.title}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteSession(e, session.id)}
                                aria-label="Delete chat"
                                className="shrink-0 p-1 rounded opacity-60 hover:opacity-100 hover:text-[var(--qp-text)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pinned Bottom Account Section */}
            <div className="shrink-0 border-t border-[var(--qp-border)] p-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)]">
              <button
                type="button"
                data-testid="chat-drawer-account"
                onClick={() => {
                  setDrawerOpen(false);
                  window.dispatchEvent(new CustomEvent('open-mobile-profile-sheet'));
                }}
                className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border border-[var(--qp-border)] bg-[var(--qp-surface)] hover:border-[var(--qp-text)]/30 transition-colors text-left touch-manipulation"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-[var(--qp-bg)] border border-[var(--qp-border)] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4 text-[var(--qp-text)]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-[var(--qp-text)] truncate">
                      {displayEmail}
                    </p>
                    <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--qp-text-muted)]">
                      {displayTier} Plan
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--qp-text-muted)] shrink-0" />
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
