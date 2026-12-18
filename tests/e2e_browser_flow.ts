import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

async function main() {
  const screenshotsDir = path.resolve('tests/screenshots');
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  console.log('1. Launching Playwright Chromium...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  // Pre-seed localStorage to bypass one-time tour & cookie banner
  await context.addInitScript(() => {
    localStorage.setItem('crucible_product_tour_completed', 'true');
    localStorage.setItem('qp_cookie_consent', 'essential');
    sessionStorage.setItem('crucible_guest_prompt_count', '0');
  });

  console.log('2. Authenticating user test@cruciblealgo.com via /api/auth/login...');
  const loginRes = await context.request.post('http://localhost:3000/api/auth/login', {
    data: {
      email: 'test@cruciblealgo.com',
      password: 'CrucibleE2ETest2026!',
    },
  });
  console.log('Auth login status:', loginRes.status());
  if (loginRes.status() !== 200) {
    throw new Error(`Login failed with status ${loginRes.status()}`);
  }

  const page = await context.newPage();

  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log(`[Browser Console Error]: ${msg.text()}`);
    }
  });

  console.log('3. Navigating to http://localhost:3000/builder...');
  await page.goto('http://localhost:3000/builder', { waitUntil: 'networkidle', timeout: 30000 });
  await page.screenshot({ path: path.join(screenshotsDir, '1_initial_builder.png') });
  console.log('Captured: 1_initial_builder.png');

  console.log('4. Locating prompt textarea...');
  const textarea = page.locator('textarea[aria-label="Strategy prompt"]');
  await textarea.waitFor({ state: 'visible', timeout: 15000 });

  const promptText = 'Rebalance 50% RELIANCE, 50% TCS monthly with 5% drift';
  console.log(`5. Typing prompt: "${promptText}"...`);
  await textarea.fill(promptText);
  await page.screenshot({ path: path.join(screenshotsDir, '2_prompt_filled.png') });
  console.log('Captured: 2_prompt_filled.png');

  console.log('6. Submitting prompt via Enter...');
  await textarea.press('Enter');

  console.log('7. Waiting for strategy compilation and backtest execution...');
  // Wait for the strategy card or backtest execution to populate
  await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(screenshotsDir, '3_strategy_generated.png') });
  console.log('Captured: 3_strategy_generated.png');

  // Check if "Confirm & Run Backtest" button is present and needs to be clicked
  const confirmBtn = page.locator('button:has-text("Confirm & Run Backtest"), button:has-text("Run Backtest")').first();
  if (await confirmBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    console.log('Found Confirm & Run Backtest button. Clicking...');
    await confirmBtn.click({ force: true });
  }

  console.log('8. Waiting for Tearsheet rendering (metrics, equity curve)...');
  await page.waitForTimeout(8000);
  await page.screenshot({ path: path.join(screenshotsDir, '4_backtest_tearsheet.png') });
  console.log('Captured: 4_backtest_tearsheet.png');

  console.log('9. Checking for Deploy / Live Handoff button...');
  const deployBtn = page.locator('button:has-text("Deploy"), button:has-text("Execute"), button:has-text("Live Handoff")').first();
  if (await deployBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    console.log('Deploy button visible! Clicking...');
    await deployBtn.click({ force: true });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(screenshotsDir, '5_deploy_modal.png') });
    console.log('Captured: 5_deploy_modal.png');

    // Close deploy modal
    const closeDeploy = page.locator('button:has(svg.lucide-x)').first();
    if (await closeDeploy.isVisible({ timeout: 2000 }).catch(() => false)) {
      await closeDeploy.click({ force: true });
      await page.waitForTimeout(500);
    }
  }

  console.log('10. Navigating to Portfolio Canvas...');
  const portfolioCanvasBtn = page.locator('button:has-text("Portfolio Canvas"), button:has-text("View Nodes")').first();
  if (await portfolioCanvasBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await portfolioCanvasBtn.click({ force: true });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(screenshotsDir, '6_portfolio_canvas.png') });
    console.log('Captured: 6_portfolio_canvas.png');
  }

  await browser.close();
  console.log('SUCCESS: Browser interactive test completed cleanly!');
}

main().catch(err => {
  console.error('Browser flow error:', err);
  process.exit(1);
});
