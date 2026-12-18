/**
 * src/lib/furnace-compiler-client.ts — Client & Runtime Bridge for Furnace-1 SOTA Compiler
 * Crucible Technologies Pvt Ltd — CONFIDENTIAL
 *
 * Connects Next.js endpoints directly to:
 * 1. High-throughput vLLM microservice with guided XGrammar BNF decoding (sub-second P99)
 * 2. Local deterministic AST compiler fallback
 */

import { spawn } from 'child_process';

export const FURNACE_SERVICE_URL = process.env.FURNACE_SERVICE_URL || 'http://127.0.0.1:8000';

export interface FurnaceCompileResponse {
  status: 'SUCCESS' | 'REFUSE' | 'CLARIFY' | 'ERROR';
  dsl?: string;
  ast?: any;
  message?: string;
  source: 'vLLM_SERVICE' | 'LOCAL_PYTHON_COMPILER';
  latency_ms: number;
  tokens_generated: number;
}

/**
 * Execute Python fallback compiler locally when vLLM microservice is offline
 */
export async function runLocalPythonCompiler(
  prompt: string,
  marketRegime?: string,
  refinement?: string,
  previousDsl?: string
): Promise<FurnaceCompileResponse> {
  const t0 = performance.now();

  // In serverless production (AWS Amplify / Vercel), Python and local venv are not bundled
  if (process.env.NODE_ENV === 'production' || process.env.AWS_EXECUTION_ENV || process.env.VERCEL) {
    return {
      status: 'ERROR',
      message: 'Local Python compiler disabled in serverless cloud environment. Using deterministic quant engine.',
      source: 'LOCAL_PYTHON_COMPILER',
      latency_ms: 0,
      tokens_generated: 0,
    };
  }

  return new Promise((resolve) => {
    const cwd = process.cwd();
    const refinementArg = refinement || '';
    const previousDslArg = previousDsl || '';
    const script = `
import json, sys
from furnace.dsl_grammar import parse_crucible_dsl, OutputType
from furnace.dsl_to_json import compile_dsl_to_json
from furnace.serving.serve import FurnaceInferenceEngine

prompt = sys.argv[1]
regime = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "None" else None
refinement = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else None
previous_dsl = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] else None

engine = FurnaceInferenceEngine(use_gpu=False)
raw_dsl, tokens = engine.generate_dsl(prompt, regime, refinement=refinement, previous_dsl=previous_dsl)
ir = parse_crucible_dsl(raw_dsl)

if ir.output_type == OutputType.REFUSE:
    print(json.dumps({"status": "REFUSE", "dsl": raw_dsl, "ast": None, "message": ir.message, "tokens": tokens}))
elif ir.output_type == OutputType.CLARIFY:
    print(json.dumps({"status": "CLARIFY", "dsl": raw_dsl, "ast": None, "message": ir.message, "tokens": tokens}))
elif not ir.is_valid:
    print(json.dumps({"status": "ERROR", "dsl": raw_dsl, "ast": None, "message": str(ir._parse_errors), "tokens": tokens}))
else:
    try:
        ast = compile_dsl_to_json(ir, market_regime=regime, validate=True)
        print(json.dumps({"status": "SUCCESS", "dsl": raw_dsl, "ast": ast, "message": None, "tokens": tokens}))
    except Exception as e:
        print(json.dumps({"status": "ERROR", "dsl": raw_dsl, "ast": None, "message": str(e), "tokens": tokens}))
`;

    let py: any;
    try {
      py = spawn('python', ['-c', script, prompt, marketRegime || 'None', refinementArg, previousDslArg], {
        cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (spawnErr: any) {
      return resolve({
        status: 'ERROR',
        message: `Failed to spawn Python compiler: ${spawnErr?.message || spawnErr}`,
        source: 'LOCAL_PYTHON_COMPILER',
        latency_ms: Math.round(performance.now() - t0),
        tokens_generated: 0,
      });
    }

    let stdout = '';
    let stderr = '';
    let resolved = false;

    const killTimer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        try { py.kill(); } catch (e) {}
        resolve({
          status: 'ERROR',
          message: 'Python compiler timed out after 3000ms',
          source: 'LOCAL_PYTHON_COMPILER',
          latency_ms: 3000,
          tokens_generated: 0,
        });
      }
    }, 3000);

    py.on('error', (err: any) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(killTimer);
        resolve({
          status: 'ERROR',
          message: `Python process error: ${err?.message || err}`,
          source: 'LOCAL_PYTHON_COMPILER',
          latency_ms: Math.round(performance.now() - t0),
          tokens_generated: 0,
        });
      }
    });

    py.stdout?.on('data', (data: any) => {
      stdout += data.toString();
    });
    py.stderr?.on('data', (data: any) => {
      stderr += data.toString();
    });

    py.on('close', (code: number) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(killTimer);

      const latency = Math.round(performance.now() - t0);
      if (code !== 0) {
        return resolve({
          status: 'ERROR',
          message: `Python compiler exited with code ${code}: ${stderr}`,
          source: 'LOCAL_PYTHON_COMPILER',
          latency_ms: latency,
          tokens_generated: 0,
        });
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve({
          status: parsed.status,
          dsl: parsed.dsl,
          ast: parsed.ast,
          message: parsed.message,
          source: 'LOCAL_PYTHON_COMPILER',
          latency_ms: latency,
          tokens_generated: parsed.tokens || 0,
        });
      } catch (err: any) {
        resolve({
          status: 'ERROR',
          message: `Failed to parse compiler output: ${stdout}`,
          source: 'LOCAL_PYTHON_COMPILER',
          latency_ms: latency,
          tokens_generated: 0,
        });
      }
    });
  });
}

/**
 * Universal Furnace-1 compiler client with automatic vLLM -> local fallback
 */
export async function compileWithFurnace(
  prompt: string,
  marketRegime?: 'US' | 'INDIA',
  refinement?: string,
  previousDsl?: string
): Promise<FurnaceCompileResponse> {
  const t0 = performance.now();

  const isLocalUrl = !FURNACE_SERVICE_URL || FURNACE_SERVICE_URL.includes('127.0.0.1') || FURNACE_SERVICE_URL.includes('localhost');
  const isServerless = process.env.NODE_ENV === 'production' || process.env.AWS_EXECUTION_ENV || process.env.VERCEL;

  // In cloud serverless, skip attempting to connect to localhost/127.0.0.1 (prevents 5s timeout on dead port)
  const shouldAttemptHttp = !isServerless || !isLocalUrl;

  if (shouldAttemptHttp) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000); // 2s fast timeout

      const res = await fetch(`${FURNACE_SERVICE_URL}/v1/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          market_regime: marketRegime,
          refinement: refinement || undefined,
          previous_dsl: previousDsl || undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        return {
          ...data,
          source: 'vLLM_SERVICE',
          latency_ms: Math.round(performance.now() - t0),
        };
      }
    } catch (serviceErr) {
      // vLLM service offline or unreachable — fall back seamlessly
    }
  }

  // Attempt 2: Local Python deterministic engine (only in dev/local environment)
  return runLocalPythonCompiler(prompt, marketRegime, refinement, previousDsl);
}
