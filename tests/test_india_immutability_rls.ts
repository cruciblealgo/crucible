import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const research = readFileSync('supabase/migrations/20261120120400_india_portfolio_research.sql', 'utf8');
assert.ok(research.includes('ALTER TABLE public.india_portfolio_research_releases ENABLE ROW LEVEL SECURITY'), 'research releases require RLS');
assert.ok(research.includes('ALTER TABLE public.india_portfolio_backtest_runs ENABLE ROW LEVEL SECURITY'), 'backtest runs require RLS');
assert.ok(research.includes('CREATE OR REPLACE FUNCTION public.india_reject_portfolio_research_mutation'), 'immutability trigger function required');
assert.ok(research.includes('BEFORE UPDATE OR DELETE ON public.india_portfolio_research_releases'), 'release update/delete must be blocked');
assert.ok(research.includes('BEFORE UPDATE OR DELETE ON public.india_portfolio_backtest_runs'), 'backtest run update/delete must be blocked');
assert.ok(research.includes('"Users read own portfolio backtests"'), 'user tenant RLS read policy required');
assert.ok(research.includes('(select auth.uid()) = user_id'), 'tenant isolation on user_id required');
assert.ok(research.includes("REVOKE ALL ON public.india_portfolio_research_releases FROM PUBLIC, anon, authenticated"), 'public access to raw releases revoked');

const revisions = readFileSync('supabase/migrations/20261120120300_india_portfolio_revisions.sql', 'utf8');
assert.ok(revisions.includes('ALTER TABLE public.india_portfolio_revisions ENABLE ROW LEVEL SECURITY'), 'revisions require RLS');
assert.ok(revisions.includes('BEFORE UPDATE OR DELETE ON public.india_portfolio_revisions'), 'revisions update/delete must be blocked');
assert.ok(revisions.includes('"Users read own portfolio revisions"'), 'revisions tenant isolation required');

console.log('PASS: India research releases, revisions, and backtest runs immutability triggers and tenant RLS policies verified.');
