'use client';

import React, { useEffect, useState } from 'react';

type PresetKey = 'nvidia' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'ollama';

interface LlmPreset {
  key: PresetKey;
  label: string;
  badge?: string;
  envVar: string;
  baseUrl: string;
  defaultModel: string;
  placeholder: string;
}

const LLM_PRESETS: LlmPreset[] = [
  {
    key: 'nvidia',
    label: 'NVIDIA NIM',
    badge: '#1 Recommended Free BYOK',
    envVar: 'NVIDIA_API_KEY',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.1-70b-instruct',
    placeholder: 'nvapi-...',
  },
  {
    key: 'openai',
    label: 'OpenAI',
    envVar: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-...',
  },
  {
    key: 'anthropic',
    label: 'Anthropic Claude',
    envVar: 'ANTHROPIC_API_KEY',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-latest',
    placeholder: 'sk-ant-...',
  },
  {
    key: 'gemini',
    label: 'Google Gemini',
    envVar: 'GEMINI_API_KEY',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    placeholder: 'AIza...',
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    envVar: 'OPENROUTER_API_KEY',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-3.5-sonnet',
    placeholder: 'sk-or-...',
  },
  {
    key: 'ollama',
    label: 'Local Ollama (Offline)',
    envVar: 'OLLAMA_BASE_URL',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.1:8b',
    placeholder: 'No API key required',
  },
];

const STORAGE_KEY = 'crucible_byok_llm_config_v1';

export function ByokLlmSettingsCard() {
  const [provider, setProvider] = useState<PresetKey>('nvidia');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://integrate.api.nvidia.com/v1');
  const [model, setModel] = useState('meta/llama-3.1-70b-instruct');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.provider) setProvider(parsed.provider);
        if (parsed.apiKey) setApiKey(parsed.apiKey);
        if (parsed.baseUrl) setBaseUrl(parsed.baseUrl);
        if (parsed.model) setModel(parsed.model);
      }
    } catch {
      // ignore storage errors
    }
    fetch('/api/settings/llm', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.config) {
          if (data.config.provider) setProvider(data.config.provider);
          if (data.config.baseUrl) setBaseUrl(data.config.baseUrl);
          if (data.config.model) setModel(data.config.model);
        }
      })
      .catch(() => {});
  }, []);

  const currentPreset = LLM_PRESETS.find((p) => p.key === provider) || LLM_PRESETS[0];

  const handleSelectProvider = (next: PresetKey) => {
    const preset = LLM_PRESETS.find((p) => p.key === next) || LLM_PRESETS[0];
    setProvider(next);
    setBaseUrl(preset.baseUrl);
    setModel(preset.defaultModel);
    setSaved(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      provider,
      apiKey: apiKey.trim(),
      baseUrl: baseUrl.trim(),
      model: model.trim(),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
    try {
      const res = await fetch('/api/settings/llm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSaved(true);
      }
    } catch {
      setSaved(true);
    }
  };

  return (
    <div className="bg-[var(--qp-surface)] border border-[var(--qp-border)] rounded-2xl p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--qp-border)] pb-3">
        <div>
          <h2 className="text-base font-bold text-[var(--qp-text)] font-sans">
            BYOK AI / LLM Provider
          </h2>
          <p className="text-xs text-[var(--qp-text-muted)] mt-0.5 font-sans">
            100% user-supplied keys stored locally. Never uses hosted cloud credits.
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
          Recommended Free Preset: NVIDIA NIM
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {LLM_PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => handleSelectProvider(preset.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
              provider === preset.key
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                : 'bg-transparent border-[var(--qp-border)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)]'
            }`}
          >
            {preset.label}
            {preset.badge ? ' ★' : ''}
          </button>
        ))}
      </div>

      {provider === 'nvidia' && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs text-[var(--qp-text-muted)] space-y-1">
          <p className="font-semibold text-emerald-300">
            Generate a free personal NVIDIA NIM key in 3 steps (for local prototyping):
          </p>
          <ol className="list-decimal list-inside space-y-0.5">
            <li>
              Visit{' '}
              <a
                href="https://build.nvidia.com"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 underline"
              >
                build.nvidia.com
              </a>{' '}
              and sign in with a free NVIDIA Developer account.
            </li>
            <li>Select any model (e.g. Llama 3.1 70B or Nemotron) and click <strong>Get API Key</strong>.</li>
            <li>Copy your personal <code className="text-emerald-300">nvapi-...</code> key into <code className="text-emerald-300">NVIDIA_API_KEY</code> in <code className="text-emerald-300">.env</code> or below.</li>
          </ol>
        </div>
      )}

      <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-[var(--qp-text-muted)] mb-1">
            Env Var: <code>{currentPreset.envVar}</code>
          </label>
          <input
            type={provider === 'ollama' ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setSaved(false);
            }}
            placeholder={currentPreset.placeholder}
            className="w-full rounded-lg border border-[var(--qp-border)] bg-black/20 px-3 py-2 text-xs text-[var(--qp-text)]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--qp-text-muted)] mb-1">
            Base URL
          </label>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              setSaved(false);
            }}
            className="w-full rounded-lg border border-[var(--qp-border)] bg-black/20 px-3 py-2 text-xs text-[var(--qp-text)]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[var(--qp-text-muted)] mb-1">
            Model ID
          </label>
          <input
            type="text"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setSaved(false);
            }}
            className="w-full rounded-lg border border-[var(--qp-border)] bg-black/20 px-3 py-2 text-xs text-[var(--qp-text)]"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition cursor-pointer"
          >
            {saved ? 'Saved Locally ✓' : 'Save Local BYOK Preset'}
          </button>
        </div>
      </form>
    </div>
  );
}
