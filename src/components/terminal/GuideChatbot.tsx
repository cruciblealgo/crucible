'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  X,
  Send,
  Sparkles,
  Maximize2,
  Minimize2,
  Minus,
  Trash2,
  Zap,
  TrendingUp,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  ArrowRight,
  Mic,
  MicOff,
  AlertCircle,
} from 'lucide-react';
import { CrucibleIcon } from '@/components/brand/CrucibleLogo';
import { CrucibleAIIcon } from '@/components/brand/CrucibleAIIcon';
import { useCrucibleContext, type CrucibleUserContext } from '@/hooks/useCrucibleContext';
import { ScreenerResultCard } from './ScreenerResultCard';
import type { ScreenerStock } from '@/lib/live-screener-engine';

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface Message {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  suggested_strategy_prompt?: string | null;
  screener_results?: ScreenerStock[] | null;
  timestamp: string;
}

function renderInlineMarkdown(str: string): React.ReactNode {
  const parts = str.split(/(\*\*.*?\*\*|`.*?`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-bold text-[var(--qp-text)]">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded bg-[var(--qp-bg)] text-zinc-400 dark:text-zinc-300 font-mono text-[11px] border border-[var(--qp-border)]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed select-text font-sans">
      {lines.map((line, idx) => {
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-xs font-bold text-[var(--qp-text)] mt-2.5 mb-1 uppercase tracking-wider font-sans flex items-center gap-1.5 text-zinc-400 dark:text-zinc-300">
              <span>{line.replace('### ', '')}</span>
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return <h3 key={idx} className="text-sm font-bold text-[var(--qp-text)] mt-3 mb-1 font-sans">{line.replace('## ', '')}</h3>;
        }
        if (line.startsWith('# ')) {
          return <h2 key={idx} className="text-sm font-extrabold text-[var(--qp-text)] mt-3 mb-1.5 font-sans">{line.replace('# ', '')}</h2>;
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 my-0.5">
              <span className="text-zinc-400 dark:text-zinc-300 font-bold shrink-0 text-sm leading-none">•</span>
              <div className="flex-1 text-[var(--qp-text)]">{renderInlineMarkdown(line.slice(2))}</div>
            </div>
          );
        }
        if (/^\d+\.\s/.test(line)) {
          const match = line.match(/^(\d+\.)\s(.*)$/);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1 my-0.5">
              <span className="text-zinc-400 dark:text-zinc-300 font-sans font-bold shrink-0 text-xs">{match?.[1]}</span>
              <div className="flex-1 text-[var(--qp-text)]">{renderInlineMarkdown(match?.[2] || '')}</div>
            </div>
          );
        }
        if (line.trim() === '') {
          return <div key={idx} className="h-1" />;
        }
        return <p key={idx} className="text-[var(--qp-text)]">{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function GuideChatbot() {
  const router = useRouter();
  const userContext = useCrucibleContext();
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: "**Crucible Quant Console**\n\nDirect access to institutional algorithmic models, indicator formulas (EMA, VWAP, Supertrend), options Greeks, and automated broker routing parameters.\n\nEnter an indicator setup, risk parameter, or execution query to begin.",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  // 🎙️ Functional Speech-to-Text State
  const [isListening, setIsListening] = useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = useState(true);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const baseInputRef = useRef<string>('');

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isUserScrolledUp = useRef(false);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior,
      });
      isUserScrolledUp.current = false;
      setShowScrollBottom(false);
    }
  };

  // Broadcast open state to Sidebar & MobileBottomNav
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('crucible-chat-state-changed', { detail: { isOpen } }));
    }
  }, [isOpen]);

  // Handle user scroll detection: allow user to scroll up freely without snapback
  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isUp = distanceFromBottom > 60;
    isUserScrolledUp.current = isUp;
    setShowScrollBottom(isUp);
  };

  // Auto-scroll when new messages arrive ONLY if the user is not actively reading earlier messages
  useEffect(() => {
    if (isOpen && !isUserScrolledUp.current) {
      const timer = setTimeout(() => {
        scrollToBottom('smooth');
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [messages, isOpen]);

  // Initial scroll when opened
  useEffect(() => {
    if (isOpen) {
      isUserScrolledUp.current = false;
      const timer = setTimeout(() => {
        scrollToBottom('auto');
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleSendRef = useRef<(text?: string) => void>(() => {});

  useEffect(() => {
    const handleOpen = (e?: Event) => {
      const customEvent = e as CustomEvent<{ prompt?: string; toggle?: boolean; open?: boolean }>;
      if (customEvent?.detail?.toggle) {
        setIsOpen(prev => !prev);
      } else if (customEvent?.detail?.open !== undefined) {
        setIsOpen(customEvent.detail.open);
      } else {
        setIsOpen(true);
      }

      if (customEvent?.detail?.prompt) {
        setIsOpen(true);
        setTimeout(() => {
          handleSendRef.current?.(customEvent.detail.prompt);
        }, 150);
      }
    };
    window.addEventListener('open-crucible-chat', handleOpen);
    return () => window.removeEventListener('open-crucible-chat', handleOpen);
  }, []);

  // 🎙️ Web Speech API Engine Initialization
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setIsSpeechSupported(false);
        return;
      }

      setIsSpeechSupported(true);
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechError(null);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }

        const base = baseInputRef.current;
        const separator = base.length > 0 && !base.endsWith(' ') ? ' ' : '';
        const speechChunk = (finalTranscript + interimTranscript).trim();

        if (speechChunk) {
          setInput(base + separator + speechChunk);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error !== 'no-speech') {
          setSpeechError(
            event.error === 'not-allowed'
              ? 'Microphone permission blocked. Please allow mic access in your browser settings.'
              : `Microphone error: ${event.error}. Please try typing.`
          );
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {}
      }
    };
  }, []);

  // Stop microphone if modal is closed
  useEffect(() => {
    if (!isOpen && isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
      setIsListening(false);
    }
  }, [isOpen, isListening]);

  const toggleListening = async () => {
    if (!isSpeechSupported) {
      setSpeechError('Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.');
      return;
    }
    if (!recognitionRef.current) return;

    if (isListening) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
      setIsListening(false);
    } else {
      baseInputRef.current = input;
      setSpeechError(null);

      // Trigger native browser permission prompt if getUserMedia is available
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
        } catch (err: any) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            setSpeechError('Microphone permission blocked: Click the tune/lock icon 🔒 in your browser address bar to allow Microphone, then try again.');
            return;
          }
        }
      }

      try {
        recognitionRef.current.start();
      } catch (e) {
        try {
          recognitionRef.current.stop();
          setTimeout(() => {
            try {
              recognitionRef.current.start();
            } catch (err: any) {
              setSpeechError('Microphone could not be started. Check browser permissions.');
            }
          }, 150);
        } catch (err: any) {
          setSpeechError('Microphone could not be started.');
        }
      }
    }
  };

  const quickChips = useMemo(() => {
    const balanceStr = userContext.portfolio.paperBalance.toLocaleString('en-IN');
    return [
      { label: '🔍 RSI < 35 & 1.5x Vol', prompt: 'Screen F&O stocks with RSI < 35 and 1.5x volume surge' },
      { label: '🚀 200 EMA Breakouts', prompt: 'Find stocks breaking out above 200 EMA with bullish volume' },
      { label: '📊 Bullish F&O Buildups', prompt: 'Show me F&O stocks with aggressive long buildup today' },
      { label: '🇺🇸 US Tech Momentum', prompt: 'Which US tech momentum stocks (NVDA, TSLA, QQQ, AAPL) have high volume breakout signals?' },
      { label: '💰 Size For My Capital', prompt: `How should I size my trades based on my available capital of ₹${balanceStr}?` },
      { label: '💡 Options & Greeks Math', prompt: 'Explain how Delta, Gamma, Theta decay, and IV Rank work together in options pricing.' },
    ];
  }, [userContext]);

  const handleSend = async (textToSend?: string) => {
    // If mic is actively recording, stop it upon submit
    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) {}
      setIsListening(false);
    }
    baseInputRef.current = '';

    const query = textToSend || input.trim();
    if (!query || isLoading) return;

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setIsLoading(true);

    // User explicitly sent a message -> prioritize scrolling to bottom to see response
    isUserScrolledUp.current = false;
    setShowScrollBottom(false);
    setTimeout(() => scrollToBottom('smooth'), 50);

    try {
      const res = await fetch('/api/guide-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          messages: [...messages, userMsg],
          userContext,
        }),
        signal: AbortSignal.timeout(10000)
      });

      const data = await res.json();
      const botMsg: Message = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: data.reply || 'Sorry, I could not generate a response. Please try again.',
        suggested_strategy_prompt: data.suggested_strategy_prompt || null,
        screener_results: data.screener_results || null,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, botMsg]);
    } catch (err: any) {
      setMessages(prev => [
        ...prev,
        {
          id: `bot-err-${Date.now()}`,
          sender: 'bot',
          text: '⚠️ Network notice: could not reach Crucible AI. Please verify your connection.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  // Keep ref synchronized with handleSend so event listeners always call the latest closure
  useEffect(() => {
    handleSendRef.current = handleSend;
  });

  const handleGenerateStrategy = (prompt: string) => {
    try {
      localStorage.setItem('crucible_draft_prompt', prompt);
      sessionStorage.setItem('qp_initial_prompt', prompt);
    } catch (e) {}

    // If user is already on the Studio (/builder), directly insert into prompt box without reloading!
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/builder')) {
      window.dispatchEvent(new CustomEvent('insert-crucible-prompt', { detail: { prompt } }));
      setIsOpen(false);
    } else {
      setIsOpen(false);
      router.push(`/builder?prompt=${encodeURIComponent(prompt)}`);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <>
      {/* Expandable Assistant Window - Companion Side Copilot */}
      {isOpen && (
        <div className="fixed inset-x-0 bottom-0 sm:inset-auto sm:bottom-6 sm:right-6 z-50 flex flex-col justify-end sm:block pointer-events-none sm:pointer-events-auto overscroll-none">
          {/* Translucent non-blur backdrop on mobile (tap outside to minimize copilot and see studio) */}
          <div
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-black/25 sm:hidden transition-opacity cursor-pointer pointer-events-auto"
            aria-label="Minimize Crucible AI Copilot"
          />

          <div
            className={`relative z-10 pointer-events-auto bg-[var(--qp-surface)]/98 backdrop-blur-2xl border-t sm:border border-[var(--qp-border)] shadow-2xl rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden transition-all duration-200 animate-in slide-in-from-bottom-5 ${
              isExpanded
                ? 'w-full sm:w-[680px] h-[80dvh] sm:h-[680px] max-h-[80dvh] sm:max-h-[680px]'
                : 'w-full sm:w-[460px] md:w-[480px] h-[64dvh] sm:h-[580px] max-h-[64dvh] sm:max-h-[580px]'
            }`}
          >
            {/* Mobile Drag/Dismiss Handle */}
            <div
              onClick={() => setIsOpen(false)}
              className="w-full flex items-center justify-center pt-2.5 pb-1 sm:hidden shrink-0 cursor-pointer active:opacity-60"
              aria-label="Minimize Copilot"
            >
              <div className="w-12 h-1.5 rounded-full bg-zinc-600/60 dark:bg-zinc-500/60 hover:bg-zinc-400" />
            </div>

            {/* Header */}
            <div className="p-3.5 sm:p-4 border-b border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-zinc-800/50 border border-zinc-700/60 flex items-center justify-center p-1.5 text-zinc-300">
                  <CrucibleAIIcon className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-xs font-bold font-sans text-[var(--qp-text)]">
                      Crucible AI
                    </h3>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-zinc-800/50 text-zinc-400 dark:text-zinc-300 border border-zinc-700/50 font-sans font-semibold">
                      Quant Master
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--qp-text-muted)] font-sans flex items-center gap-2">
                    <span>₹{(userContext.portfolio.paperBalance / 100000).toFixed(1)}L Capital</span>
                    <span>•</span>
                    <span className={userContext.portfolio.todayPnl >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                      {userContext.portfolio.todayPnl >= 0 ? '+' : ''}₹{userContext.portfolio.todayPnl.toFixed(0)} PnL
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMessages([messages[0]])}
                  title="Clear Chat History"
                  className="p-1.5 text-[var(--qp-text-muted)] hover:text-rose-400 rounded-lg hover:bg-[var(--qp-bg-secondary)] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsExpanded(!isExpanded)}
                  title={isExpanded ? 'Collapse size' : 'Expand size'}
                  className="p-1.5 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] rounded-lg hover:bg-[var(--qp-bg-secondary)] transition-colors cursor-pointer hidden sm:block"
                >
                  {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Minimize Copilot"
                  aria-label="Minimize Crucible AI"
                  className="p-1.5 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] rounded-lg hover:bg-[var(--qp-bg-secondary)] transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close Crucible AI"
                  className="p-1.5 text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] rounded-lg hover:bg-[var(--qp-bg-secondary)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Smart Contextual Chips */}
            <div className="p-2.5 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)] flex gap-1.5 overflow-x-auto scrollbar-none touch-pan-x">
              {quickChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(chip.prompt)}
                  className="px-2.5 py-1 rounded-full bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] hover:text-zinc-400 dark:hover:text-zinc-300 border border-[var(--qp-border)] hover:border-zinc-700/60 text-[10px] font-sans text-[var(--qp-text)] whitespace-nowrap transition-colors cursor-pointer flex-shrink-0 shadow-xs active:scale-95"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Message Thread */}
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={messagesContainerRef}
                onScroll={handleScroll}
                className="flex-1 min-h-0 p-4 overflow-y-auto overscroll-contain touch-pan-y space-y-3.5 text-xs select-text"
                style={{
                  WebkitOverflowScrolling: 'touch',
                  overscrollBehavior: 'contain',
                }}
              >
                {messages.map((m) => {
                  const isUser = m.sender === 'user';
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[90%] p-3.5 rounded-2xl leading-relaxed ${
                          isUser
                            ? 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium rounded-tr-none shadow-xs font-sans'
                            : 'bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] text-[var(--qp-text)] rounded-tl-none shadow-xs'
                        }`}
                      >
                        {isUser ? (
                          <div className="whitespace-pre-wrap">{m.text}</div>
                        ) : (
                          <FormattedMessage text={m.text} />
                        )}

                        {/* Bridge to Strategy Studio action chip */}
                        {!isUser && m.suggested_strategy_prompt && (
                          <div className="mt-3 p-3 rounded-xl bg-zinc-800/50 border border-zinc-700/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 shadow-sm">
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-zinc-400 dark:text-zinc-300 flex items-center gap-1.5 font-sans">
                                <Zap className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                <span>Strategy Ready — Open in Studio</span>
                              </div>
                              <div className="text-[10px] text-[var(--qp-text-muted)] font-sans truncate mt-0.5 max-w-xs">
                                {m.suggested_strategy_prompt}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto">
                              <button
                                type="button"
                                onClick={() => handleCopy(`strat-${m.id}`, m.suggested_strategy_prompt!)}
                                title="Copy prompt to clipboard"
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-700/60 bg-zinc-800/50 hover:bg-zinc-800/60 text-zinc-300 text-xs font-sans transition-all flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === `strat-${m.id}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedId === `strat-${m.id}` ? 'Copied' : 'Copy'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleGenerateStrategy(m.suggested_strategy_prompt!)}
                                className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg bg-zinc-200 text-zinc-900 hover:bg-zinc-200 text-zinc-900 text-black font-bold text-xs font-sans transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                              >
                                <span>Send to Studio</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Minimalist Collapsible Screener Matches */}
                        {!isUser && m.screener_results && m.screener_results.length > 0 && (
                          <ScreenerResultCard
                            stocks={m.screener_results}
                            onSendToFurnace={(prompt) => {
                              setIsOpen(false);
                              router.push(`/builder?prompt=${encodeURIComponent(prompt)}`);
                            }}
                          />
                        )}
                      </div>
                      <span className="text-[9px] text-[var(--qp-text-dim)] mt-1 px-1 font-sans">{m.timestamp}</span>
                    </div>
                  );
                })}

                {isLoading && (
                  <div className="flex items-center gap-2 p-3 bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] rounded-2xl w-fit text-[var(--qp-text-muted)]">
                    <Sparkles className="w-3.5 h-3.5 text-zinc-400 animate-spin" />
                    <span className="text-[11px] font-sans">Synthesizing quantitative analysis...</span>
                  </div>
                )}
              </div>

              {/* Floating Jump to Latest Button when user scrolled up */}
              {showScrollBottom && (
                <button
                  type="button"
                  onClick={() => scrollToBottom('smooth')}
                  className="absolute bottom-3 right-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text)] text-[11px] font-sans font-semibold border border-[var(--qp-border)] shadow-xl active:scale-95 transition-all cursor-pointer animate-in fade-in slide-in-from-bottom-2"
                >
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Jump to latest</span>
                </button>
              )}
            </div>

            {/* Active Listening Animated Banner */}
            {isListening && (
              <div className="flex items-center justify-between px-3.5 py-1.5 bg-rose-500/10 border-t border-rose-500/25 text-rose-600 dark:text-rose-400 text-[11px] font-sans shrink-0">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                  </span>
                  <span className="font-semibold font-sans text-[10.5px]">Listening... speak clearly</span>
                </div>
                <button
                  type="button"
                  onClick={toggleListening}
                  className="text-[10px] font-semibold underline hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}

            {/* Speech Recognition Error Banner */}
            {speechError && (
              <div className="flex items-center justify-between px-3.5 py-1.5 bg-amber-500/10 border-t border-amber-500/25 text-amber-600 dark:text-amber-400 text-[11px] shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{speechError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSpeechError(null)}
                  className="text-[10px] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] shrink-0 ml-2 cursor-pointer font-bold"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Input Form with Working Mic Button */}
            <form
              onSubmit={(e) => { e.preventDefault(); handleSend(); }}
              className="p-3 sm:p-3.5 border-t border-[var(--qp-border)] bg-[var(--qp-surface)] flex items-center gap-2 shrink-0 safe-bottom"
            >
              <div className="relative flex-1 flex items-center">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    isListening
                      ? '🎙️ Listening... Speak your question now...'
                      : 'Ask about capital sizing, indicator math, or portfolio risk...'
                  }
                  className={`w-full bg-[var(--qp-bg-secondary)] border rounded-xl pl-3.5 pr-8 py-2.5 text-xs text-[var(--qp-text)] font-sans placeholder:text-[var(--qp-text-dim)] focus:outline-none transition-all ${
                    isListening
                      ? 'border-rose-500/60 ring-1 ring-rose-500/40 bg-rose-500/5'
                      : 'border-[var(--qp-border)] focus:border-zinc-700/50'
                  }`}
                />
                {input.trim() && !isListening && (
                  <button
                    type="button"
                    onClick={() => setInput('')}
                    title="Clear input"
                    className="absolute right-2.5 p-1 rounded-full text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Working Microphone Voice-to-Text Button */}
              <button
                type="button"
                onClick={toggleListening}
                title={isListening ? 'Click to stop listening' : 'Speak trading question (Voice Input)'}
                aria-label={isListening ? 'Stop listening' : 'Start voice input'}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer shrink-0 active:scale-95 flex items-center justify-center ${
                  isListening
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-[var(--qp-bg-secondary)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border-[var(--qp-border)]'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4 text-white" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              {/* Send Button */}
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Send query to Crucible AI"
                className="p-2.5 rounded-lg bg-[var(--qp-text)] text-[var(--qp-surface)] disabled:opacity-40 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

