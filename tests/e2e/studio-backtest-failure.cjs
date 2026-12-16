/**
 * Studio failed-backtest regression against a running app.
 * Run: node tests/e2e/studio-backtest-failure.cjs
 * Optional: STUDIO_BASE_URL=http://localhost:3001
 * Execution is mocked; no runner, credentials, or live strategy is used.
 */
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const baseURL = process.env.STUDIO_BASE_URL || 'http://localhost:3001';
const ir = require(path.join(__dirname, '../../pilot/us_lean/ir_fixture.json'));
delete ir.execution;
delete ir.risk_management.breakeven_lock_threshold_pct;

const spec = {
  identified_archetype: ir.meta.archetype,
  confidence_score: 0.95,
  plain_english_summary: 'SPY EMA crossover with explicit stop loss and target profit.',
  hindi_summary: null,
  parsed_parameters: {
    assets: ['SPY'],
    timeframes: ['1d'],
    entry_conditions_summary: 'EMA 9 crosses above EMA 21.',
    exit_conditions_summary: 'Stop loss and target profit.',
    leg_structure_summary: 'One equity leg.',
    risk_rules_summary: 'One percent risk.',
    square_off_rule: 'No forced square-off.',
  },
  ambiguities_detected: [],
  assumptions_and_clarifications: [],
  unset_required_fields: [],
  compliance: { all_fields_user_specified: true, field_source_log: {} },
  resolved_strategy: ir,
};

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const requests = [];
    await page.route('**/api/ai-builder', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        synthesis_spec: spec,
        synthesisSpec: spec,
        data: {
          ...ir,
          strategyName: ir.meta.name,
          strategy_name: ir.meta.name,
          symbol: 'SPY',
          timeframe: '1d',
        },
        explanation: spec.plain_english_summary,
        unset_required_fields: [],
        is_backtest_ready: true,
      }),
    }));
    await page.route('**/api/ai-builder/outcome', route => route.fulfill({ status: 200, body: '{}' }));
    await page.route('**/api/strategies/save', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true }),
    }));
    await page.route('**/api/ai-builder/execute', async route => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Canonical backtest runner authentication is not configured.' }),
      });
    });

    await page.goto(`${baseURL}/builder`, { waitUntil: 'networkidle', timeout: 60000 });
    const cookieBanner = page.getByRole('dialog', { name: 'Cookie consent options' });
    if (await cookieBanner.count()) {
      await cookieBanner.getByRole('button', { name: 'Essential Only', exact: true }).click();
    }
    const skipTour = page.locator('div.fixed.inset-0').getByRole('button', { name: 'Skip', exact: true });
    await skipTour.waitFor({ state: 'visible', timeout: 15000 });
    await skipTour.click();
    await page.getByText('ALGO BOTS', { exact: true }).first().click();
    await page.getByText('Build a trading strategy', { exact: true }).first().click();
    await page.getByLabel('Strategy prompt').fill('SPY EMA crossover with 1% stop loss and 2% target');
    await page.waitForFunction(() => {
      const button = document.querySelector('button[aria-label="Send"]');
      return button && !button.disabled;
    });
    await page.locator('form').filter({ has: page.getByLabel('Strategy prompt') })
      .evaluate(form => form.requestSubmit());

    await page.getByRole('alert').filter({
      hasText: 'Canonical backtest runner authentication is not configured.',
    }).waitFor({ timeout: 30000 });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].strategy_spec.meta.name, ir.meta.name);
    assert.equal(requests[0].strategy_spec.pythonCode, undefined);

    const retry = page.getByRole('button', { name: 'Retry Backtest', exact: true });
    assert.equal(await retry.isDisabled(), false);
    const retryResponse = page.waitForResponse('**/api/ai-builder/execute');
    await retry.click();
    assert.equal((await retryResponse).status(), 503);
    assert.equal(requests.length, 2);
    console.log('PASS: Studio forwards IR, shows execution failure, and allows backtest retry.');
  } finally {
    await browser.close();
  }
}

void main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
