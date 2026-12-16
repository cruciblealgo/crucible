import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { invokeByokLlm, resolveSavedByokConfig } from '@/lib/byok-llm';

const DATA_DIR = path.join(process.cwd(), 'data');
const INTEL_FILE = path.join(DATA_DIR, 'telemetry_intel.json');

// Ensure data directory exists
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readTickets(): any[] {
  ensureDataDir();
  if (!fs.existsSync(INTEL_FILE)) return [];
  try {
    const raw = fs.readFileSync(INTEL_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveTicket(ticket: any): void {
  ensureDataDir();
  const existing = readTickets();
  // Keep max 200 most recent tickets
  const updated = [ticket, ...existing.filter((t) => t.id !== ticket.id)].slice(0, 200);
  fs.writeFileSync(INTEL_FILE, JSON.stringify(updated, null, 2), 'utf-8');
}

export async function POST(req: NextRequest) {
  try {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await req.json();
    const {
      type = 'RUNTIME_ERROR',
      message = 'Unknown client error',
      stack = '',
      component = '',
      route = '/',
      promptText = '',
      posthogSessionId = '',
      userId = '',
      userAgent = '',
      metadata = {},
    } = body;

    const ticketId = `INTEL-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const replayUrl = posthogSessionId
      ? `https://us.posthog.com/project/recordings/${posthogSessionId}`
      : undefined;

    let diagnosis: any = null;

    // AI Root Cause Analysis via User-Supplied BYOK LLM (if configured)
    const byok = await resolveSavedByokConfig();
    if (byok.provider) {
      try {
        const systemPrompt = `You are the Lead Quantitative Systems & UX Autonomous Doctor for Crucible Quant Algo SaaS.
Your job is to analyze real user friction events, broken session recordings, and runtime crashes from beta/production users.
You must return a rigorous technical diagnosis and concrete code fix formatted strictly as JSON with this schema:
{
  "summary": "Short 1-line headline of the user friction",
  "rootCause": "Deep technical explanation of why this error or friction occurred in the codebase",
  "affectedFiles": ["src/.../file.tsx"],
  "severity": "CRITICAL" | "HIGH" | "MEDIUM" | "LOW",
  "suggestedFix": "Step-by-step instructions for what to change",
  "codeDiff": "Unified git diff or TypeScript/Python code replacement block"
}
Output pure JSON with no markdown wrapping or preamble.`;

        const userPrompt = `A real user experienced this friction event:
Type: ${type}
Error Message: ${message}
Route: ${route}
Component: ${component || 'Unknown'}
User Prompt: ${promptText ? `"${promptText}"` : 'N/A'}
PostHog Session ID: ${posthogSessionId || 'N/A'}
Replay URL: ${replayUrl || 'N/A'}
User Agent: ${userAgent}
Metadata: ${JSON.stringify(metadata, null, 2)}
Stack Trace:
${stack ? stack.slice(0, 1500) : 'No stack trace provided'}

Diagnose this root cause, identify the files to edit, and write the exact code diff to permanently fix it.`;

        const aiResponse = await invokeByokLlm({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.1,
          timeoutMs: 12000,
        });

        try {
          diagnosis = JSON.parse(aiResponse.content);
          diagnosis.aiModelUsed = aiResponse.model;
        } catch {
          // If JSON parse fails, wrap as fallback
          diagnosis = {
            summary: message.slice(0, 100),
            rootCause: aiResponse.content.slice(0, 300),
            affectedFiles: ['src/components/strategy/PromptInput.tsx'],
            severity: 'HIGH',
            suggestedFix: aiResponse.content,
            aiModelUsed: aiResponse.model,
          };
        }
      } catch (aiErr: any) {
        console.warn('[Telemetry Sentinel] AI diagnostic cascade error:', aiErr?.message);
        diagnosis = {
          summary: message.slice(0, 100),
          rootCause: 'Runtime error occurred during user interaction',
          affectedFiles: [route],
          severity: type === 'COMPILER_ERROR' ? 'CRITICAL' : 'MEDIUM',
          suggestedFix: `Review component stack on route ${route}`,
          aiModelUsed: 'local-heuristic',
        };
      }
    } else {
      diagnosis = {
        summary: message.slice(0, 100),
        rootCause: 'Captured client-side friction event',
        affectedFiles: [route],
        severity: 'MEDIUM',
        suggestedFix: `Inspect session replay: ${replayUrl || 'N/A'}`,
        aiModelUsed: 'heuristic',
      };
    }

    const ticket = {
      id: ticketId,
      timestamp: new Date().toISOString(),
      type,
      message,
      route,
      userId,
      posthogSessionId,
      replayUrl,
      promptText,
      stack,
      diagnosis,
      status: 'NEW',
    };

    saveTicket(ticket);

    return NextResponse.json({ success: true, ticket });
  } catch (err: any) {
    console.error('[Telemetry Sentinel Route Error]:', err);
    return NextResponse.json({ error: err.message || 'Internal error' }, { status: 500 });
  }
}
