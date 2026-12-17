'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Headphones,
  X,
  Send,
  Mic,
  MicOff,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Ticket,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Building2,
  Receipt,
  FileQuestion,
  ChevronRight,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBroker } from '@/context/BrokerContext';

export interface SupportMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  timestamp: string;
  ticketId?: string;
  quickAction?: { label: string; href?: string };
}

export default function Chatbot() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { primaryBroker, sessionStatus, connectedBrokers } = useBroker();

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);

  // 🎙️ Functional Speech-to-Text State
  const [isListening, setIsListening] = useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = useState(true);
  const recognitionRef = useRef<any>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [messages, setMessages] = useState<SupportMessage[]>([
    {
      id: 'welcome-support',
      sender: 'bot',
      text: `👋 **Welcome to Crucible 24/7 AI Support Desk.**

I am your dedicated technical and platform operations specialist. How can I help you today?

• **Broker API Integrations** (Zerodha Kite, Dhan, Alpaca)
• **Error Code Remediation** (401 Token Expired, RMS Margin Shortfall)
• **SEBI & Regulatory Compliance** (Static IP Whitelisting, Algo-ID, 15:15 IST Square-Off)
• **Billing & Refund Policy** (100% money-back in 7 days, 1-click self-serve cancellation)`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const quickPills = [
    { label: '🔌 Connect Broker', query: 'How do I connect my Zerodha, Dhan, or Alpaca account?' },
    { label: '⚠️ Fix 401 Token Expiry', query: 'My orders failed with 401 Unauthorized / Token Expired. How do I fix it?' },
    { label: '💳 7-Day Refund Policy', query: 'What is the refund and cancellation policy?' },
    { label: '🏛️ SEBI Static IP', query: 'What are the SEBI Static IP egress requirements for my broker?' },
    { label: '❌ RMS Margin Shortfall', query: 'How do I resolve RMS Rule Margin Shortfall rejections?' },
    { label: '🎫 Open Support Ticket', query: 'I want to submit a support ticket to Crucible engineering.' },
  ];

  // Broadcast support state to other components
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('crucible-support-state-changed', { detail: { isOpen } }));
    }
  }, [isOpen]);

  // Global event listener to open Support Chatbot
  useEffect(() => {
    const handleOpen = (e?: Event) => {
      const detail = (e as CustomEvent<{ open?: boolean; query?: string; toggle?: boolean }>)?.detail;
      if (detail?.toggle) {
        setIsOpen((prev) => !prev);
      } else if (detail?.open !== undefined) {
        setIsOpen(detail.open);
      } else {
        setIsOpen(true);
      }

      if (detail?.query) {
        setIsOpen(true);
        setTimeout(() => {
          handleSend(detail.query);
        }, 150);
      }
    };

    const handleClose = () => setIsOpen(false);

    window.addEventListener('open-support-chat', handleOpen);
    window.addEventListener('crucible-open-support', handleOpen);
    window.addEventListener('close-support-chat', handleClose);

    return () => {
      window.removeEventListener('open-support-chat', handleOpen);
      window.removeEventListener('crucible-open-support', handleOpen);
      window.removeEventListener('close-support-chat', handleClose);
    };
  }, []);

  // Web Speech API Initialization
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setIsSpeechSupported(false);
      } else {
        setIsSpeechSupported(true);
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
            if (inputRef.current) {
              inputRef.current.focus();
            }
          }
        };

        recognitionRef.current = recognition;
      }
    }
  }, []);

  const toggleVoice = () => {
    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
      } catch (err) {
        setIsListening(false);
      }
    }
  };

  // Scroll to bottom on new message
  useEffect(() => {
    if (isOpen && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTo({
        top: messagesContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, [messages, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen]);

  const handleSend = async (textToSend?: string) => {
    const query = textToSend || input;
    if (!query.trim() || isLoading) return;

    const userMsg: SupportMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: query.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/support-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query.trim(),
          messages: messages.slice(-5),
          userContext: {
            isLoggedIn: !!user,
            email: user?.email || null,
            currentPath: pathname,
            primaryBroker: primaryBroker || null,
            brokerStatus: sessionStatus || 'NOT_CONNECTED',
            connectedBrokersCount: connectedBrokers?.length || 0,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`Support API HTTP ${res.status}`);
      }

      const data = await res.json();
      const botMsg: SupportMessage = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: data.reply || 'Our engineering desk is reviewing your inquiry. Please reach out to support@cruciblealgo.com for immediate help.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ticketId: data.ticket_id || undefined,
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      // Offline / network fallback
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-fallback-${Date.now()}`,
          sender: 'bot',
          text: `⚠️ Network notice: could not connect to live support gateway.

For urgent broker execution or billing issues, please email our 24/7 priority inbox directly:
**[support@cruciblealgo.com](mailto:support@cruciblealgo.com)**

Or review documentation in the **[User Manual](/manual)** and **[/brokers](/brokers)** portal.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyDiagnostics = () => {
    const diag = [
      `--- CRUCIBLE SESSION DIAGNOSTICS ---`,
      `Timestamp: ${new Date().toISOString()}`,
      `Screen/Path: ${pathname}`,
      `User Email: ${user?.email || 'Guest / Unauthenticated'}`,
      `Primary Broker: ${primaryBroker || 'None'} (${sessionStatus})`,
      `Connected Count: ${connectedBrokers?.length || 0}`,
      `User Agent: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'N/A'}`,
      `Screen Resolution: ${typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'N/A'}`,
      `------------------------------------`,
    ].join('\n');

    navigator.clipboard.writeText(diag);
    setCopiedDiag(true);
    setTimeout(() => setCopiedDiag(false), 2500);
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMessageId(id);
    setTimeout(() => setCopiedMessageId(null), 2000);
  };

  return (
    <>
      {/* ──────────────────────────────────────────────────────────
          EXPANDABLE 24/7 SUPPORT DESK MODAL / WINDOW
          (Triggered on-demand from sidebar bottom, mobile menu, or profile)
          ────────────────────────────────────────────────────────── */}
      {isOpen && (
        <div className="fixed inset-x-0 bottom-0 sm:inset-auto sm:bottom-6 sm:right-6 z-50 flex flex-col justify-end sm:block pointer-events-none sm:pointer-events-auto overscroll-none select-none">
          {/* Mobile Backdrop */}
          <div
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-black/40 sm:hidden transition-opacity cursor-pointer pointer-events-auto backdrop-blur-xs"
            aria-label="Close Support Desk"
          />

          <div
            className={`relative z-10 pointer-events-auto bg-[var(--qp-surface)]/98 backdrop-blur-2xl border-t sm:border border-[var(--qp-border)] shadow-2xl rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden transition-all duration-200 animate-in slide-in-from-bottom-5 ${
              isExpanded
                ? 'w-full sm:w-[680px] h-[85dvh] sm:h-[720px] max-h-[85dvh] sm:max-h-[720px]'
                : 'w-full sm:w-[460px] h-[78dvh] sm:h-[580px] max-h-[78dvh] sm:max-h-[580px]'
            }`}
          >
            {/* Header */}
            <div className="p-3.5 bg-[var(--qp-bg-secondary)] border-b border-[var(--qp-border)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                  <Headphones className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[var(--qp-text)] font-sans">Crucible Support Desk</span>
                    <span className="text-[9px] font-sans font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      LIVE 24/7
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--qp-text-dim)] font-sans">
                    Broker APIs · Billing &amp; Refunds · SEBI Static IP
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {/* Copy Diagnostics Button */}
                <button
                  type="button"
                  onClick={handleCopyDiagnostics}
                  title="Copy session diagnostics for support"
                  className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer text-[10px] font-sans flex items-center gap-1 border border-transparent hover:border-[var(--qp-border)]"
                >
                  {copiedDiag ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400 font-bold hidden sm:inline">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Diagnostics</span>
                    </>
                  )}
                </button>

                {/* Expand / Minimize Toggle (Desktop) */}
                <button
                  type="button"
                  onClick={() => setIsExpanded(!isExpanded)}
                  aria-label={isExpanded ? 'Restore window size' : 'Expand window'}
                  className="hidden sm:flex p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
                >
                  {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close Support Window"
                  className="p-1.5 rounded-lg text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick FAQ Pills Carousel */}
            <div className="px-3 py-2 border-b border-[var(--qp-border)] bg-[var(--qp-bg-secondary)]/50 flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {quickPills.map((pill, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(pill.query)}
                  className="px-2.5 py-1 rounded-full bg-[var(--qp-surface)] hover:bg-emerald-500/10 border border-[var(--qp-border)] hover:border-emerald-500/40 text-[10.5px] font-sans text-[var(--qp-text-dim)] hover:text-emerald-400 transition-colors whitespace-nowrap cursor-pointer shrink-0 active:scale-95"
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Messages Scroll Container */}
            <div
              ref={messagesContainerRef}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3.5 space-y-3.5 font-sans select-text"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {messages.map((m) => {
                const isBot = m.sender === 'bot';
                return (
                  <div
                    key={m.id}
                    className={`flex gap-2.5 ${isBot ? 'justify-start' : 'justify-end'}`}
                  >
                    {isBot && (
                      <div className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/30">
                        <Headphones className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div
                      className={`relative group max-w-[88%] rounded-2xl p-3 text-xs leading-relaxed ${
                        isBot
                          ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text)] border border-[var(--qp-border)] shadow-xs'
                          : 'bg-[var(--qp-text)] text-[var(--qp-surface)] font-medium shadow-sm'
                      }`}
                    >
                      {/* Formatted Markdown Body */}
                      <div className="whitespace-pre-wrap font-sans space-y-1.5">
                        {m.text}
                      </div>

                      {/* Ticket Confirmation Badge if generated */}
                      {m.ticketId && (
                        <div className="mt-2.5 pt-2 border-t border-[var(--qp-border)] flex items-center justify-between text-[11px] font-sans text-emerald-400 bg-emerald-500/10 p-2 rounded-lg border border-emerald-500/30">
                          <div className="flex items-center gap-1.5">
                            <Ticket className="w-3.5 h-3.5" />
                            <span className="font-bold">Ticket Registered: #{m.ticketId}</span>
                          </div>
                          <span className="text-[10px] text-[var(--qp-text-muted)]">SLA: &lt;15m</span>
                        </div>
                      )}

                      {/* Timestamp & Copy Icon */}
                      <div
                        className={`mt-1.5 flex items-center justify-between text-[9px] font-sans ${
                          isBot ? 'text-[var(--qp-text-dim)]' : 'text-[var(--qp-surface)]/70'
                        }`}
                      >
                        <span>{m.timestamp}</span>
                        {isBot && (
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(m.id, m.text)}
                            title="Copy reply"
                            className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:text-[var(--qp-text)] cursor-pointer"
                          >
                            {copiedMessageId === m.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isLoading && (
                <div className="flex gap-2.5 justify-start items-center">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/30">
                    <Headphones className="w-3.5 h-3.5" />
                  </div>
                  <div className="px-3.5 py-2.5 rounded-2xl bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] flex items-center gap-1.5 text-xs text-[var(--qp-text-muted)] font-sans">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    <span className="text-[11px] ml-1">Consulting Support Knowledge Base...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Escalation Banner */}
            <div className="px-3.5 py-1.5 bg-[var(--qp-bg-secondary)]/80 border-t border-[var(--qp-border)]/60 flex items-center justify-between text-[10.5px] font-sans text-[var(--qp-text-muted)] shrink-0">
              <div className="flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Need direct human triage?</span>
              </div>
              <a
                href="mailto:support@cruciblealgo.com"
                className="text-emerald-500 hover:text-emerald-400 font-medium hover:underline flex items-center gap-1 font-sans shrink-0 ml-2"
              >
                <span>support@cruciblealgo.com</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Input Form with Working Voice Microphone */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-2.5 bg-[var(--qp-bg-secondary)] border-t border-[var(--qp-border)] flex items-center gap-2 shrink-0"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about Dhan token, 401 error, refund policy, static IP..."
                disabled={isLoading}
                className="flex-1 bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-xl px-3 py-2 text-xs text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] focus:outline-none focus:border-emerald-500/50 font-sans transition-colors"
              />

              {/* Working Microphone Voice-to-Text Button */}
              {isSpeechSupported && (
                <button
                  type="button"
                  onClick={toggleVoice}
                  title={isListening ? 'Click to stop listening' : 'Speak support inquiry (Voice Input)'}
                  aria-label={isListening ? 'Stop listening' : 'Start voice input'}
                  className={`p-2 rounded-xl border transition-all cursor-pointer shrink-0 active:scale-95 flex items-center justify-center ${
                    isListening
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] border-[var(--qp-border)]'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4 text-white" />
                  ) : (
                    <Mic className="w-4 h-4 text-emerald-400" />
                  )}
                </button>
              )}

              {/* Send Button */}
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Send query to Support Desk"
                className="p-2 rounded-xl bg-[var(--qp-text)] text-[var(--qp-surface)] hover:opacity-90 disabled:opacity-40 transition-all cursor-pointer shrink-0 flex items-center justify-center active:scale-95"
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
