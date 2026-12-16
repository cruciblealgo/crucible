import { createHash } from 'node:crypto';
import { canonicalJson } from './canonical-json';
import { parseUsPortfolioContract, type UsPortfolioContract } from './us-portfolio-contract';

export function hashUsPortfolioContract(contract: UsPortfolioContract): string {
  return `sha256:${createHash('sha256').update(canonicalJson(parseUsPortfolioContract(contract)), 'utf8').digest('hex')}`;
}
