/**
 * 100% BYOK (Bring Your Own Key) LLM Provider Router
 *
 * Supports:
 * - NVIDIA NIM (`NVIDIA_API_KEY`, base URL `https://integrate.api.nvidia.com/v1`) — #1 Recommended Free BYOK Preset
 * - OpenAI (`OPENAI_API_KEY`, optional `OPENAI_BASE_URL` for compatible endpoints)
 * - Local Ollama (`OLLAMA_BASE_URL`, default `http://localhost:11434/v1`, `OLLAMA_MODEL`)
 * - Anthropic (`ANTHROPIC_API_KEY`)
 * - Google Gemini (`GEMINI_API_KEY` or `GOOGLE_API_KEY`)
 * - OpenRouter (`OPENROUTER_API_KEY`)
 *
 * Reads environment variables first, then falls back to user-saved local BYOK settings
 * in `user_llm_settings` (SQLite / Postgres). Never calls AWS Bedrock or Azure AI.
 */

import { createServiceClient } from '@/lib/supabase/service';
import { LOCAL_USER_ID } from '@/lib/self-hosted';

export type ByokProvider = 'nvidia' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'ollama';

export interface ByokLlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ByokLlmOptions {
  provider?: ByokProvider;
  model?: string;
  messages: ByokLlmMessage[];
  temperature?: number;
  maxTokens?: number;
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export interface ByokLlmResult {
  provider: ByokProvider;
  model: string;
  content: string;
}

export function detectConfiguredByokProvider(): ByokProvider | null {
  const preferred = process.env.LLM_PROVIDER?.trim().toLowerCase() as ByokProvider | undefined;
  if (preferred && ['nvidia', 'openai', 'anthropic', 'gemini', 'openrouter', 'ollama'].includes(preferred)) {
    return preferred;
  }
  if (process.env.NVIDIA_API_KEY?.trim()) return 'nvidia';
  if (process.env.OPENAI_API_KEY?.trim()) return 'openai';
  if (process.env.ANTHROPIC_API_KEY?.trim()) return 'anthropic';
  if (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()) return 'gemini';
  if (process.env.OPENROUTER_API_KEY?.trim()) return 'openrouter';
  if (process.env.OLLAMA_BASE_URL?.trim() || process.env.OLLAMA_MODEL?.trim()) return 'ollama';
  return null;
}

export async function resolveSavedByokConfig(): Promise<{
  provider: ByokProvider | null;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}> {
  const envProvider = detectConfiguredByokProvider();
  if (envProvider) {
    return { provider: envProvider };
  }

  try {
    const db = createServiceClient();
    const { data } = await db
      .from('user_llm_settings')
      .select('provider, api_key, base_url, model')
      .eq('user_id', LOCAL_USER_ID)
      .maybeSingle();

    if (data?.provider) {
      const p = String(data.provider).toLowerCase() as ByokProvider;
      if (['nvidia', 'openai', 'anthropic', 'gemini', 'openrouter', 'ollama'].includes(p)) {
        if (p === 'ollama' || (data.api_key && String(data.api_key).trim().length > 0)) {
          return {
            provider: p,
            apiKey: data.api_key ? String(data.api_key).trim() : undefined,
            baseUrl: data.base_url ? String(data.base_url).trim() : undefined,
            model: data.model ? String(data.model).trim() : undefined,
          };
        }
      }
    }
  } catch {
    // Ignore DB lookup errors and fall through cleanly
  }

  return { provider: null };
}

export async function invokeByokLlm(options: ByokLlmOptions): Promise<ByokLlmResult> {
  const saved = options.provider ? { provider: options.provider } : await resolveSavedByokConfig();
  const provider = options.provider || saved.provider;
  if (!provider) {
    throw new Error(
      'No BYOK LLM provider configured. Add your free NVIDIA NIM key (https://build.nvidia.com) or local Ollama URL in Crucible Settings.'
    );
  }

  const effectiveApiKey = options.apiKey || saved.apiKey;
  const effectiveBaseUrl = options.baseUrl || saved.baseUrl;
  const effectiveModel = options.model || saved.model;

  const timeoutMs = options.timeoutMs ?? 30_000;
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? 2048;

  if (provider === 'nvidia' || provider === 'openai' || provider === 'openrouter' || provider === 'ollama') {
    const baseUrl = (
      effectiveBaseUrl ||
      (provider === 'nvidia'
        ? process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1'
        : provider === 'ollama'
          ? process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1'
          : provider === 'openrouter'
            ? 'https://openrouter.ai/api/v1'
            : process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1')
    ).replace(/\/+$/, '');

    const apiKey =
      effectiveApiKey ||
      (provider === 'nvidia'
        ? process.env.NVIDIA_API_KEY
        : provider === 'ollama'
          ? process.env.OLLAMA_API_KEY || 'ollama'
          : provider === 'openrouter'
            ? process.env.OPENROUTER_API_KEY
            : process.env.OPENAI_API_KEY);

    if (!apiKey && provider !== 'ollama') {
      throw new Error(`Missing API key for BYOK provider "${provider}".`);
    }

    const model =
      effectiveModel ||
      (provider === 'nvidia'
        ? process.env.NVIDIA_MODEL || 'meta/llama-3.1-70b-instruct'
        : provider === 'ollama'
          ? process.env.OLLAMA_MODEL || 'llama3.1:8b'
          : provider === 'openrouter'
            ? process.env.OPENROUTER_MODEL || 'anthropic/claude-3.5-sonnet'
            : process.env.OPENAI_MODEL || 'gpt-4o-mini');

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey.trim()}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: options.messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`[BYOK ${provider}] HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || '';
    return { provider, model, content };
  }

  if (provider === 'anthropic') {
    const apiKey = options.apiKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('Missing ANTHROPIC_API_KEY for BYOK Anthropic.');
    const model = options.model || process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest';
    const systemMsg = options.messages.find((m) => m.role === 'system')?.content;
    const chatMsgs = options.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey.trim(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: chatMsgs,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`[BYOK anthropic] HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    }

    const data = await res.json();
    const content = Array.isArray(data?.content)
      ? data.content.map((c: any) => c?.text || '').join('')
      : '';
    return { provider, model, content };
  }

  // Google Gemini
  const geminiKey = options.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!geminiKey) throw new Error('Missing GEMINI_API_KEY for BYOK Gemini.');
  const model = options.model || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const promptText = options.messages.map((m) => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    }
  );

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`[BYOK gemini] HTTP ${res.status}: ${errBody.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return { provider: 'gemini', model, content };
}
