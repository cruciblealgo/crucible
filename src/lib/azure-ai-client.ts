/**
 * Azure AI Foundry has been completely removed from Crucible Community Edition.
 * All LLM inference runs strictly through user-supplied BYOK providers in `@/lib/byok-llm`.
 */

export interface AzureChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AzureAICascadeOptions {
  messages: AzureChatMessage[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  modelOverride?: string[];
}

export interface AzureAICascadeResult {
  content: string;
  model: string;
  durationMs: number;
}

export function isAzureAIConfigured(): boolean {
  return false;
}

export async function invokeAzureAICascade(_options: AzureAICascadeOptions): Promise<AzureAICascadeResult> {
  throw new Error('Azure AI Foundry is disabled. Configure a BYOK LLM key (e.g. NVIDIA_API_KEY) in Settings.');
}

export async function callAzureAISynthesis(_contextualPrompt: string, _systemPrompt?: string): Promise<any> {
  throw new Error('Azure AI Foundry is disabled. Configure a BYOK LLM key (e.g. NVIDIA_API_KEY) in Settings.');
}
