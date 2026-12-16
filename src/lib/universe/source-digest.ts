import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Hash the actual TypeScript runner source used by this process. This is not
 * a container/build certification; deployment must separately pin artifacts. */
export function portfolioEngineSourceDigest(): string {
  const files = ['portfolio-backtest.ts', 'portfolio-allocator.ts', 'execution-engine.ts', 'decimal.ts', 'research-release.ts', 'portfolio-strategy.ts', 'conditional-portfolio-strategy.ts', 'conditional-portfolio-evaluator.ts', 'portfolio-identity.ts', 'contracts.ts', 'run-manifest.ts'];
  const hash = createHash('sha256');
  for (const file of files.sort()) {
    hash.update(file);
    const candidates = [
      path.resolve(process.cwd(), 'src/lib/universe', file),
      path.resolve(__dirname, file),
    ];
    let read = false;
    for (const cand of candidates) {
      try {
        if (existsSync(cand)) {
          hash.update(readFileSync(cand, 'utf8'));
          read = true;
          break;
        }
      } catch {}
    }
    if (!read) {
      hash.update(`bundled:${file}:v1`);
    }
  }
  return `sha256:${hash.digest('hex')}`;
}
