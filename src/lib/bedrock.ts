/**
 * AWS Bedrock has been completely removed from Crucible Community Edition.
 * All LLM inference runs strictly through user-supplied BYOK providers in `@/lib/byok-llm`.
 */

export type BedrockTaskType =
  | 'QUANT_REASONING'
  | 'STRATEGY_COMPILER'
  | 'COPILOT_CHAT'
  | 'VISION_ANALYSIS'
  | 'SAFEGUARD'
  | 'DEFAULT';

export interface BedrockChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface BedrockInvokeOptions {
  task?: BedrockTaskType;
  model?: string;
  systemPrompt?: string;
  messages: BedrockChatMessage[];
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export function isBedrockConfigured(): boolean {
  return false;
}

export async function invokeBedrockWithHopping(_options: BedrockInvokeOptions): Promise<string> {
  throw new Error('AWS Bedrock is disabled. Configure a BYOK LLM key (e.g. NVIDIA_API_KEY) in Settings.');
}
