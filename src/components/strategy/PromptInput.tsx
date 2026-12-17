'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  Sparkles,
  Loader2,
  AlertCircle,
  CornerDownLeft,
  Plus,
  Zap,
  Droplet,
  Building2,
  X,
  Paperclip,
  Image as ImageIcon,
  PlaySquare,
  Square,
  ArrowUp,
} from 'lucide-react';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { detectMarketFromPrompt } from '@/lib/market-detector';
import type { FurnaceMarketType } from '@/components/builder/FurnaceMarketBar';
import { trackStrategyPrompt } from '@/lib/analytics';

import { useApp } from '@/context/AppContext';
import { useAuth } from '@/components/providers/AuthProvider';

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

export type MarketSegmentType = 'US_EQUITY' | 'EQUITY' | 'COMMODITY';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const IMAGE_ACCEPT = ACCEPTED_IMAGE_TYPES.join(',');

export interface PromptInputAttachment {
  type: 'image';
  base64: string;
  name?: string;
}

export interface PromptInputProps {
  value?: string;
  onChange?: (value: string) => void;
  onSubmit?: (prompt: string, attachment?: PromptInputAttachment | null) => void | boolean | { authRequired?: boolean } | Promise<void | boolean | { authRequired?: boolean }>;
  onGenerate?: (prompt: string, attachment?: PromptInputAttachment | null) => void | boolean | { authRequired?: boolean } | Promise<void | boolean | { authRequired?: boolean }>;
  onSuccess?: (data: any) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  onStop?: () => void;
  className?: string;
  showGenerateButton?: boolean;
  generateButtonText?: string;
  autoFocus?: boolean;
  showChips?: boolean;
  onDraftRestored?: (restoredText: string) => void;
  market?: FurnaceMarketType | MarketSegmentType;
  onMarketChange?: (market: FurnaceMarketType) => void;
  variant?: 'default' | 'gemini';
}

const mapMarketToSegment = (m?: string, regime?: string): MarketSegmentType => {
  if (!m) return regime === 'US' ? 'US_EQUITY' : 'EQUITY';
  const upper = m.toUpperCase();
  if (upper === 'US_EQUITIES' || upper === 'US_EQUITY' || upper === 'US') return 'US_EQUITY';
  if (upper === 'MCX' || upper === 'COMMODITY' || upper === 'ETFS') return 'COMMODITY';
  return 'EQUITY';
};

const MARKET_PROMPT_CHIPS: Record<MarketSegmentType, { label: string; snippet: string }[]> = {
  US_EQUITY: [
    { label: 'SPY VWAP Pullback', snippet: 'Long SPY when 5m price pulls back to VWAP while QQQ RSI > 50 with 0.8% stop loss and 2.0% target' },
    { label: 'NVDA 15m Breakout', snippet: 'Buy NVDA breakout of 09:30-09:45 EST opening range on 1.5x volume with 2.0% trailing stop' },
    { label: 'QQQ 9/21 EMA Trend', snippet: 'Buy QQQ when 9 EMA crosses above 21 EMA on 15m candles with 1.0% stop loss and 2.5% target' },
    { label: 'AAPL Daily Momentum', snippet: 'Buy AAPL when daily close crosses above 50-day SMA with RSI > 55 and 2.5% trailing stop' },
    { label: 'SPY 200-DMA Core', snippet: 'Buy SPY when daily close is above 200-day SMA with 3.0% stop loss' },
  ],
  EQUITY: [
    { label: 'NIFTYBEES 50/200 SMA', snippet: 'Buy NIFTYBEES ETF when daily close is above 50-day and 200-day moving averages with 2.0% trailing stop' },
    { label: 'RELIANCE 52W Breakout', snippet: 'Buy RELIANCE cash shares when 52-week high is breached on 1.5x volume with 1.5% trailing stop and 5.0% target' },
    { label: 'TCS Post-Earnings Drift', snippet: 'Buy TCS cash shares above 20-day SMA with RSI > 55 and 2.0% trailing stop' },
    { label: 'TATAMOTORS SMA Pullback', snippet: 'Buy TATAMOTORS cash shares on 20-day SMA pullback when RSI is between 40 and 50 with 1.5% stop loss and 3.0% target' },
    { label: 'All-Weather 60/25/15', snippet: 'Allocate 60% NIFTYBEES, 25% GOLDBEES, and 15% LIQUIDBEES. Rebalance quarterly or at 5% drift' },
  ],
  COMMODITY: [
    { label: 'GLD Gold ETF Trend', snippet: 'Buy Gold ETF (GLD) when 21 EMA crosses above 55 EMA and RSI > 55 on 1h candles with 2.0% stop loss' },
    { label: 'TLT Treasury Bond ETF', snippet: 'Buy 20+ Year Treasury Bond ETF (TLT) on 15m 9/21 EMA crossover with 1.0% stop loss' },
    { label: 'IWM Small-Cap Reversion', snippet: 'Buy IWM Russell 2000 ETF when 15m RSI < 30 and price touches lower Bollinger Band with 1.0% stop loss' },
    { label: 'GOLDBEES Core Hedge', snippet: 'Buy GOLDBEES ETF when daily close crosses above 50-day SMA with 2.0% trailing stop' },
  ],
};

const MARKET_PLACEHOLDERS: Record<MarketSegmentType, string> = {
  US_EQUITY: "Describe a US cash equity or ETF strategy (e.g. 'Buy SPY when 5m price pulls back to VWAP with 0.8% stop loss')...",
  EQUITY: "Describe an NSE/BSE cash equity or ETF strategy (e.g. 'Buy NIFTYBEES when daily close crosses above 50 SMA with 2% stop')...",
  COMMODITY: "Describe a macro or gold ETF strategy (e.g. 'Buy GLD when 21 EMA crosses above 55 EMA on 1h candles with 2% stop')...",
};

export function PromptInput({
  value: externalValue,
  onChange,
  onSubmit,
  onGenerate,
  onSuccess,
  placeholder,
  disabled = false,
  loading: externalLoading = false,
  onStop,
  className = "",
  showGenerateButton = true,
  generateButtonText = "Generate",
  autoFocus = false,
  showChips = true,
  onDraftRestored,
  market,
  onMarketChange,
  variant = "default",
}: PromptInputProps) {
  const { marketRegime } = useApp();
  const [internalValue, setInternalValue] = useState(externalValue || '');
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [internalLoading, setInternalLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const errorTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [attachedImage, setAttachedImage] = useState<{ base64: string; name: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const submitInFlightRef = useRef(false);
  const isComposingRef = useRef(false);
  const { tier, tierDetails } = useAuth();

  const readImageFile = useCallback((file: File, fallbackName: string, onError: (message: string) => void) => {
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      onError('Please attach a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      onError('Image attachments must be 5 MiB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const b64 = event.target?.result as string;
      if (b64) {
        const nextAttachment = { base64: b64, name: file.name || fallbackName };
        setAttachedImage(nextAttachment);
        if (b64.length <= 1_500_000) {
          try {
            sessionStorage.setItem('crucible_draft_image', JSON.stringify(nextAttachment));
          } catch {}
        }
      }
    };
    reader.onerror = () => onError('The selected image could not be read. Please try another file.');
    reader.readAsDataURL(file);
  }, []);

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          readImageFile(file, 'Pasted Chart Image', showError);
          break;
        }
      }
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readImageFile(file, 'Chart Image', showError);
    e.target.value = '';
  };

  const currentValue = externalValue !== undefined ? externalValue : internalValue;
  const isYouTubeLink = /(?:youtu\.be\/|youtube\.com\/(?:watch|embed|v|shorts))/i.test(currentValue);
  const isLoading = externalLoading || internalLoading;

  const showError = useCallback((msg: string | null) => {
    if (errorTimeoutRef.current) clearTimeout(errorTimeoutRef.current);
    setErrorMessage(msg);
    if (msg) {
      errorTimeoutRef.current = setTimeout(() => {
        setErrorMessage(null);
      }, 8000);
    }
  }, []);

  const [expandedChip, setExpandedChip] = useState<number | null>(null);
  const [expandedChipValue, setExpandedChipValue] = useState('');
  const [activeMarket, setActiveMarket] = useState<MarketSegmentType>(
    mapMarketToSegment(typeof market === 'string' ? market : undefined, marketRegime)
  );

  useEffect(() => {
    if (market) {
      setActiveMarket(mapMarketToSegment(typeof market === 'string' ? market : undefined, marketRegime));
    } else {
      setActiveMarket(marketRegime === 'US' ? 'US_EQUITY' : 'EQUITY');
    }
  }, [market, marketRegime]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<any>(null);
  const baseTextRef = useRef<string>('');
  const draftRestoredRef = useRef(false);

  const resolvedPlaceholder = placeholder || MARKET_PLACEHOLDERS[activeMarket];

  // Auto-resize textarea logic (comfortable min 56px, max 160px)
  const adjustTextareaHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const newHeight = Math.min(Math.max(textarea.scrollHeight, 56), 160);
    textarea.style.height = `${newHeight}px`;
  }, []);

  // Restore draft or URL prompt â€” only once on mount, not on every value change
  useEffect(() => {
    if (draftRestoredRef.current) return;
    if (typeof window !== 'undefined' && externalValue === undefined) {
      try {
        const savedImage = sessionStorage.getItem('crucible_draft_image');
        if (savedImage) {
          const parsed = JSON.parse(savedImage);
          if (parsed && typeof parsed.base64 === 'string' && typeof parsed.name === 'string') {
            setAttachedImage(parsed);
          }
        }
      } catch {}

      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlPrompt = urlParams.get('prompt');
        const sessionPrompt = sessionStorage.getItem('qp_initial_prompt');
        const savedDraft =
          localStorage.getItem('crucible_pending_strategy_prompt') ||
          localStorage.getItem('crucible_draft_prompt');
        const promptToUse = urlPrompt || sessionPrompt || savedDraft;

        if (promptToUse && promptToUse.trim().length > 0) {
          draftRestoredRef.current = true;
          const cleanText = promptToUse.trim();
          setInternalValue(cleanText);
          onChange?.(cleanText);
          onDraftRestored?.(cleanText);
          localStorage.setItem('crucible_draft_prompt', cleanText);

          // Infer market from restored prompt
          const lp = cleanText.toLowerCase();
          if (/\b(spy|qqq|nvda|aapl|tsla|msft|amzn|alpaca|ibkr|nyse|nasdaq|us equities|pdt)\b/i.test(lp)) {
            setActiveMarket('US_EQUITY');
          } else if (/\b(mcx|crude|gold|silver|natgas|copper|gld|uso|ung|tlt)\b/i.test(lp)) {
            setActiveMarket('COMMODITY');
          } else if (/\b(nifty|banknifty|sensex|reliance|hdfc|zerodha|dhan|angel)\b/i.test(lp)) {
            setActiveMarket('EQUITY');
          }
        }
      } catch (e) {
        console.warn('[PromptInput] Error reading draft prompt:', e);
      }
    }
  }, [externalValue, onChange, onDraftRestored]);

  // Sync external value when provided
  useEffect(() => {
    if (externalValue !== undefined && externalValue !== internalValue) {
      setInternalValue(externalValue);
    }
  }, [externalValue]);

  // Listen for reset events from New Strategy button or thread resets
  useEffect(() => {
    const handleResetEvent = () => {
      draftRestoredRef.current = false;
      setInternalValue('');
      if (textareaRef.current) {
        textareaRef.current.style.height = '56px';
        textareaRef.current.focus();
      }
    };
    const handleInsertEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ prompt?: string }>;
      if (customEvent?.detail?.prompt) {
        const text = customEvent.detail.prompt.trim();
        setInternalValue(text);
        onChange?.(text);
        try { localStorage.setItem('crucible_draft_prompt', text); } catch {}
        setTimeout(() => {
          adjustTextareaHeight();
          textareaRef.current?.focus();
        }, 50);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('clear-crucible-prompt', handleResetEvent);
      window.addEventListener('insert-crucible-prompt', handleInsertEvent);
      window.addEventListener('crucible-reuse-prompt', handleInsertEvent);
      return () => {
        window.removeEventListener('clear-crucible-prompt', handleResetEvent);
        window.removeEventListener('insert-crucible-prompt', handleInsertEvent);
        window.removeEventListener('crucible-reuse-prompt', handleInsertEvent);
      };
    }
  }, [onChange, adjustTextareaHeight]);

  // Flush draft and pause voice input cleanly if the tab is backgrounded or killed.
  useEffect(() => {
    const flushDraft = () => {
      try {
        if (currentValue) {
          localStorage.setItem('crucible_draft_prompt', currentValue);
        }
      } catch {}
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDraft();
        if (isListening && recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {}
          setIsListening(false);
        }
      }
    };

    window.addEventListener('pagehide', flushDraft);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushDraft);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentValue, isListening]);

  // Adjust height on text changes
  useEffect(() => {
    adjustTextareaHeight();
  }, [currentValue, adjustTextareaHeight]);

  // Initialize SpeechRecognition safely
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setIsSupported(false);
        return;
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        showError(null);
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

        const base = baseTextRef.current;
        const separator = base.length > 0 && !base.endsWith(' ') ? ' ' : '';
        const speechChunk = (finalTranscript + interimTranscript).trim();

        if (speechChunk) {
          const newText = base + separator + speechChunk;
          if (externalValue === undefined) {
            setInternalValue(newText);
          }
          onChange?.(newText);
          if (typeof window !== 'undefined') {
            try { localStorage.setItem('crucible_draft_prompt', newText); } catch (e) {}
          }
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'not-allowed') {
          showError('Microphone permission blocked: Allow microphone access in your browser settings, or type your prompt.');
        } else if (event.error === 'aborted' || event.error === 'audio-capture') {
          showError('Voice input was paused by the system — your spoken text was kept.');
        } else if (event.error !== 'no-speech') {
          showError(`Microphone error (${event.error}). Please try typing instead.`);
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
  }, [externalValue, onChange, showError]);

  const toggleListening = async () => {
    if (!recognitionRef.current) return;
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      baseTextRef.current = currentValue;
      showError(null);

      // Trigger native browser permission prompt if getUserMedia is available
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
        } catch (err: any) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            showError('Microphone permission blocked: Allow microphone access in your browser settings, then try again.');
            return;
          }
        }
      }

      try {
        recognitionRef.current.start();
      } catch (e) {
        recognitionRef.current.stop();
        setTimeout(() => {
          try {
            recognitionRef.current.start();
          } catch (err) {
            showError('Unable to activate speech recognition. Please type.');
          }
        }, 150);
      }
    }
  };

  const handleClear = () => {
    draftRestoredRef.current = false;
    setAttachedImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (externalValue === undefined) {
      setInternalValue('');
    }
    onChange?.('');
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('crucible_draft_prompt');
        localStorage.removeItem('crucible_pending_strategy_prompt');
        localStorage.removeItem('quantpulse_draft_prompt');
        sessionStorage.removeItem('crucible_draft_image');
      } catch (e) {}
    }
    if (errorMessage) setErrorMessage(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = '56px';
      textareaRef.current.focus();
    }
  };

  const handleValueChange = (val: string) => {
    if (externalValue === undefined) {
      setInternalValue(val);
    }
    onChange?.(val);
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('crucible_draft_prompt', val); } catch (e) {}
    }
    if (errorMessage) setErrorMessage(null);
  };

  const handleInsertSnippet = (snippet: string) => {
    const textarea = textareaRef.current;
    const trimmed = snippet.trim();
    if (!textarea) {
      const updated = currentValue ? `${currentValue.trim()} ${trimmed}` : trimmed;
      handleValueChange(updated);
      return;
    }

    const start = textarea.selectionStart ?? currentValue.length;
    const end = textarea.selectionEnd ?? currentValue.length;
    const before = currentValue.substring(0, start);
    const after = currentValue.substring(end);
    const separator = before.length > 0 && !before.endsWith(' ') ? ' ' : '';
    const updated = `${before}${separator}${trimmed} ${after}`.trim();

    handleValueChange(updated);

    setTimeout(() => {
      const newPos = start + separator.length + trimmed.length + 1;
      textarea.focus();
      textarea.setSelectionRange(newPos, newPos);
    }, 50);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const promptText = currentValue.trim();
    const maxChars = tier === 'institutional' ? 8000 : tier === 'pro' ? 4000 : 2000;
    if (submitInFlightRef.current || !promptText || isLoading || disabled || isComposingRef.current) return;
    if (promptText.length > maxChars) {
      showError(`Prompt exceeds the ${maxChars.toLocaleString()}-character limit for your plan. Shorten it before sending.`);
      return;
    }

    submitInFlightRef.current = true;

    // Smart market auto-detection from prompt content
    const detected = detectMarketFromPrompt(promptText);
    if (detected) {
      setActiveMarket(mapMarketToSegment(detected.market));
      onMarketChange?.(detected.market);
    }

    try {
      trackStrategyPrompt(promptText, detected?.market || activeMarket);
    } catch {}

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }

    setErrorMessage(null);
    setInternalLoading(true);

    try {
      let shouldClear = true;
      const attachmentPayload = attachedImage ? { type: 'image' as const, base64: attachedImage.base64, name: attachedImage.name } : null;
      if (onGenerate) {
        const result = await onGenerate(promptText, attachmentPayload);
        if (result === false || (result && typeof result === 'object' && (result as any).authRequired)) {
          shouldClear = false;
        }
      } else if (onSubmit) {
        const result = await onSubmit(promptText, attachmentPayload);
        if (result === false || (result && typeof result === 'object' && (result as any).authRequired)) {
          shouldClear = false;
        }
      } else {
        const res = await fetch('/api/compile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: promptText, maxPromptChars: maxChars, promptCharCount: promptText.length }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || errData.message || 'Strategy compilation failed.');
        }

        const data = await res.json();
        onSuccess?.(data);
      }

      if (shouldClear) {
        // Clear input after successful send
        draftRestoredRef.current = false;
        setInternalValue('');
        setAttachedImage(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem('crucible_draft_prompt');
            localStorage.removeItem('crucible_pending_strategy_prompt');
            sessionStorage.removeItem('crucible_draft_image');
          } catch (e) {}
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error generating strategy.');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('crucible-friction', {
            detail: {
              type: 'COMPILER_ERROR',
              message: err.message || 'Error generating strategy.',
              promptText,
              component: 'PromptInput',
              route: window.location.pathname,
            },
          })
        );
      }
    } finally {
      submitInFlightRef.current = false;
      setInternalLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.repeat && !e.nativeEvent.isComposing && !isComposingRef.current) {
      e.preventDefault();
      if (currentValue.trim().length > maxPromptChars) {
        showError(`Prompt exceeds the ${maxPromptChars.toLocaleString()}-character limit for your plan. Shorten it before sending.`);
        return;
      }
      handleSubmit();
    }
  };

  const userTier: 'starter' | 'pro' | 'institutional' =
    tier === 'institutional' || tier === 'pro' ? tier : 'starter';
  const tierName = tierDetails?.name || (userTier === 'institutional' ? 'Institutional' : userTier === 'pro' ? 'Pro' : 'Starter');

  const charCount = currentValue.length;
  const tokenEstimate = Math.max(1, Math.ceil(charCount / 4));
  const maxPromptChars = userTier === 'institutional' ? 8000 : userTier === 'pro' ? 4000 : 2000;
  const charRatio = Math.max(0, Math.min(1, (maxPromptChars - charCount) / maxPromptChars));
  const isOverLimit = charCount > maxPromptChars;
  const hasPrompt = currentValue.trim().length >= 3;
  const isSubmitDisabled = disabled || isLoading || isOverLimit || currentValue.trim().length < 3;
  const activeChips = MARKET_PROMPT_CHIPS[activeMarket] || MARKET_PROMPT_CHIPS.EQUITY;

  return (
    <form onSubmit={handleSubmit} className={`space-y-1 ${className}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        aria-label="Chart image attachment"
        tabIndex={-1}
        onChange={handleImageFileChange}
      />
      {/* ðŸ§­ Preset Quick Chips Row (Desktop / Tablet only) */}
      {showChips && (
        <div className="hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar scrollbar-none touch-scroll-x whitespace-nowrap w-full min-w-0 pb-0.5">
            {activeChips.map((chip, idx) => {
              const isExpanded = expandedChip === idx;
              if (isExpanded) {
                return (
                  <div key={idx} className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--qp-surface)] border border-orange-500/40 shadow-xs shrink-0">
                    <input
                      type="text"
                      value={expandedChipValue}
                      onChange={(e) => setExpandedChipValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleInsertSnippet(expandedChipValue || chip.snippet);
                          setExpandedChip(null);
                          setExpandedChipValue('');
                        }
                        if (e.key === 'Escape') {
                          setExpandedChip(null);
                          setExpandedChipValue('');
                        }
                      }}
                      className="bg-transparent text-[var(--qp-text)] font-sans text-[9.5px] w-32 focus:outline-none placeholder-[var(--qp-text-dim)]"
                      placeholder="Edit snippet..."
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleInsertSnippet(expandedChipValue || chip.snippet);
                        setExpandedChip(null);
                        setExpandedChipValue('');
                      }}
                      className="text-[9px] font-sans font-bold px-1 py-0.5 rounded bg-[var(--qp-text)] text-[var(--qp-surface)] cursor-pointer shrink-0 transition"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => { setExpandedChip(null); setExpandedChipValue(''); }}
                      aria-label="Cancel snippet edit"
                      className="text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] p-0.5 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setExpandedChip(idx);
                    setExpandedChipValue(chip.snippet.trim());
                  }}
                  disabled={disabled || isLoading}
                  className="px-1.5 py-0.5 rounded-md bg-[var(--qp-surface)] hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)] text-[9.5px] font-sans text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition cursor-pointer shrink-0 disabled:opacity-50 flex items-center gap-0.5"
                >
                  <Plus className="w-2 h-2 text-[var(--qp-text-dim)] shrink-0" />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        )}

      {/* Textarea Container with Integrated Bottom Controls */}
      {variant === 'gemini' ? (
        <div className="relative group w-full">
          {/* Subtle Ambient Accent (Restrained, No Text Glare) */}
          <div
            className="absolute -inset-1 rounded-3xl blur-lg opacity-15 group-focus-within:opacity-30 group-hover:opacity-25 transition-opacity duration-500 pointer-events-none z-0"
            style={{
              background: 'radial-gradient(ellipse at 50% 50%, rgba(255, 120, 30, 0.25) 0%, rgba(255, 90, 0, 0.08) 60%, transparent 80%)',
            }}
          />

          {/* Floating Capsule Double-Bezel */}
          <div className="relative z-10 rounded-2xl sm:rounded-3xl bg-[var(--qp-surface)] border border-white/10 group-focus-within:border-orange-500/40 group-focus-within:ring-1 group-focus-within:ring-orange-500/20 transition-all flex flex-col p-3.5 sm:p-4.5">
            {/* Attached Chart Image Preview */}
            {attachedImage && (
              <div className="flex items-center gap-2 mb-2 px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-amber-500/30 text-xs w-fit">
                <ImageIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-sans text-[11px] text-[var(--qp-text)] max-w-[220px] truncate">{attachedImage.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedImage(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                    try { sessionStorage.removeItem('crucible_draft_image'); } catch {}
                  }}
                  className="p-0.5 rounded text-[var(--qp-text-muted)] hover:text-rose-400 cursor-pointer ml-1"
                  title="Remove screenshot"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* YouTube Link Detection Badge */}
            {isYouTubeLink && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 mb-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 text-[11px] font-sans w-fit">
                <PlaySquare className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                <span>YouTube Strategy Link Detected â€¢ AI will extract rules from video</span>
              </div>
            )}

            {/* Main Textarea */}
            <textarea
              ref={textareaRef}
              value={currentValue}
              onChange={(e) => handleValueChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              onCompositionStart={() => { isComposingRef.current = true; }}
              onCompositionEnd={() => { isComposingRef.current = false; }}
              aria-label="Strategy prompt"
              aria-invalid={isOverLimit}
              aria-describedby={isOverLimit ? 'prompt-length-error' : errorMessage ? 'prompt-error' : undefined}
              placeholder={resolvedPlaceholder}
              disabled={disabled || isLoading}
              autoFocus={autoFocus}
              rows={2}
              style={{ minHeight: '52px', maxHeight: '180px' }}
              className="w-full bg-transparent text-[var(--qp-text)] placeholder-[var(--qp-text-dim)]/70 text-sm sm:text-base leading-relaxed focus:outline-none resize-none overflow-y-auto custom-scrollbar font-sans"
            />

            {/* Integrated Bottom Row */}
            <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-[var(--qp-border)]/50 gap-2 flex-wrap">
              {/* Left: Model / Engine Picker Pill */}
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--qp-bg-secondary)] border border-orange-500/20 text-[11px] font-sans text-[var(--qp-text)] shadow-2xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500/80" />
                  <span className="font-semibold text-[var(--qp-text)]">Furnace-1</span>
                  <span className="text-[10px] text-amber-500 font-medium hidden sm:inline">Quant AST</span>
                </div>

                {/* Quick Market Flag/Tag */}
                <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-sans text-[var(--qp-text-muted)] px-2 py-0.5 rounded-full bg-[var(--qp-bg)]/80 border border-[var(--qp-border)]">
                  <CountryFlag country={activeMarket === 'US_EQUITY' || activeMarket === 'COMMODITY' ? 'US' : 'IN'} className="w-3 h-2 rounded-2xs" />
                  <span>{activeMarket === 'US_EQUITY' ? 'US Equities & ETFs' : activeMarket === 'COMMODITY' ? 'US Macro ETFs' : 'NSE / BSE Cash & ETFs'}</span>
                </span>
              </div>

              {/* Right: Dictation Mic + Attachment + Submit Button */}
              <div className="flex items-center gap-2">
                {/* Chart Screenshot Attachment Button */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={disabled || isLoading}
                  title="Upload trading strategy screenshot or chart"
                  className={`w-8 h-8 rounded-full transition-all flex items-center justify-center cursor-pointer ${
                    attachedImage
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] hover:text-amber-400 hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]'
                  }`}
                >
                  <Paperclip className="w-3.5 h-3.5" />
                </button>

                {/* Mic Button */}
                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={disabled || isLoading || !isSupported}
                  title={isListening ? 'Stop voice recording' : 'Start voice dictation'}
                  className={`w-8 h-8 rounded-full transition-all flex items-center justify-center cursor-pointer ${
                    isListening
                      ? 'bg-rose-500 text-white'
                      : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-muted)] hover:text-orange-400 hover:bg-[var(--qp-surface-hover)] border border-[var(--qp-border)]'
                  }`}
                >
                  {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>

                {/* Clear Button if text present */}
                {currentValue.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="p-1 rounded-full text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] cursor-pointer"
                    title="Clear prompt"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Submit Arrow/Send Pill Button */}
                {showGenerateButton && (
                  <button
                    type="submit"
                    disabled={isSubmitDisabled}
                    className={`px-3.5 py-1.5 rounded-full font-sans font-semibold text-xs transition-all flex items-center gap-1.5 shadow-md cursor-pointer ${
                      disabled || isLoading || isOverLimit || currentValue.trim().length < 3
                        ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] border border-[var(--qp-border)] cursor-not-allowed opacity-50'
                        : 'bg-[#ff6a00] text-white hover:bg-[#e85d00] active:scale-95 transition-all'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        <span>Compiling...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3 h-3 shrink-0 text-amber-400" />
                        <span>{generateButtonText}</span>
                        <CornerDownLeft className="w-2.5 h-2.5 opacity-60 ml-0.5" />
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] focus-within:border-[var(--qp-text)]/35 focus-within:ring-2 focus-within:ring-[var(--qp-text)]/5 transition-all shadow-xs flex flex-col overflow-hidden">
          {/* Attached Chart Image Preview */}
          {attachedImage && (
            <div className="flex items-center gap-2 mx-3 mt-2 px-2.5 py-1 rounded-lg bg-[var(--qp-bg-secondary)] border border-amber-500/30 text-xs w-fit">
              <ImageIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="font-sans text-[10px] text-[var(--qp-text)] max-w-[200px] truncate">{attachedImage.name}</span>
              <button
                type="button"
                onClick={() => {
                  setAttachedImage(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="p-0.5 rounded text-[var(--qp-text-muted)] hover:text-rose-400 cursor-pointer"
                title="Remove image"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* YouTube Link Detection Badge */}
          {isYouTubeLink && (
            <div className="flex items-center gap-1.5 mx-3 mt-2 px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[10px] font-sans w-fit">
              <PlaySquare className="w-3 h-3 shrink-0 text-rose-500" />
              <span>YouTube Video Detected • Rules will be synthesized</span>
            </div>
          )}

          {/* Sleek Inline Rule Row */}
          <div className="flex items-end gap-1.5 px-3 py-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isLoading}
              title="Upload strategy chart screenshot"
              aria-label="Attach chart screenshot"
              className={`p-1.5 rounded-lg transition-colors flex items-center justify-center shrink-0 cursor-pointer ${
                attachedImage
                  ? 'bg-amber-500/15 text-amber-500'
                  : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
              }`}
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              value={currentValue}
              onChange={(e) => handleValueChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              onCompositionStart={() => { isComposingRef.current = true; }}
              onCompositionEnd={() => { isComposingRef.current = false; }}
              aria-label="Strategy prompt"
              aria-invalid={isOverLimit}
              aria-describedby={isOverLimit ? 'prompt-length-error' : errorMessage ? 'prompt-error' : undefined}
              placeholder={resolvedPlaceholder}
              disabled={disabled || isLoading}
              autoFocus={autoFocus}
              rows={1}
              style={{ minHeight: '28px', maxHeight: '140px' }}
              className="flex-1 min-w-0 bg-transparent text-[var(--qp-text)] placeholder-[var(--qp-text-dim)] py-1 font-sans text-sm sm:text-[13px] leading-snug focus:outline-none resize-none overflow-y-auto custom-scrollbar"
            />

            <div className="flex items-center gap-1 shrink-0">
              {isListening && (
                <span className="inline-flex items-center gap-1 px-1.5 text-[10px] text-rose-500 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  <span className="hidden sm:inline">Listening</span>
                </span>
              )}

              {charCount > maxPromptChars * 0.7 && (
                <span className="text-[10px] font-mono tabular-nums text-[var(--qp-text-dim)] px-1">
                  {charCount.toLocaleString()}/{maxPromptChars.toLocaleString()}
                </span>
              )}

              {currentValue.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear input"
                  className="p-1.5 rounded-lg text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)] transition-colors cursor-pointer flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {isSupported && (
                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={disabled || isLoading}
                  title={isListening ? 'Stop voice recording' : 'Start voice dictation'}
                  aria-label={isListening ? 'Stop voice recording' : 'Start voice dictation'}
                  className={`p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer ${
                    isListening
                      ? 'bg-rose-500/15 text-rose-500 animate-pulse'
                      : 'text-[var(--qp-text-dim)] hover:text-[var(--qp-text)] hover:bg-[var(--qp-surface-hover)]'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              )}

              {showGenerateButton && (
                isLoading && onStop ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onStop();
                    }}
                    title="Stop generation"
                    aria-label="Stop generation"
                    className="w-7 h-7 rounded-lg font-sans font-semibold transition-all flex items-center justify-center active:scale-95 cursor-pointer bg-rose-500/15 text-rose-500 hover:bg-rose-500/25"
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitDisabled}
                    title="Run rule"
                    aria-label="Send"
                    className={`w-7 h-7 rounded-lg font-sans font-semibold transition-all flex items-center justify-center active:scale-95 ${
                      disabled || isLoading || isOverLimit
                        ? 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] cursor-not-allowed'
                        : hasPrompt
                        ? 'bg-[#ff6a00] text-white hover:bg-[#e55f00] cursor-pointer'
                        : 'bg-[var(--qp-bg-secondary)] text-[var(--qp-text-dim)] cursor-not-allowed'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <ArrowUp className="w-3.5 h-3.5 shrink-0 stroke-[2.25]" />
                    )}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {isOverLimit && (
        <div id="prompt-length-error" role="alert" className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">
          Prompt is {charCount - maxPromptChars} characters over the {maxPromptChars.toLocaleString()}-character {tierName} plan limit. Shorten it to enable sending.
        </div>
      )}

      {/* Error Message Alert */}
      {errorMessage && (
        <div id="prompt-error" role="alert" className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-rose-400" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => showError(null)}
            className="p-1 rounded-md hover:bg-rose-500/20 text-rose-400 hover:text-rose-200 transition shrink-0 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </form>
  );
}

export default PromptInput;

