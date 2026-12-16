const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  try {
    await page.goto('http://localhost:3100/builder/nodes-prototype', { waitUntil: 'networkidle', timeout: 120000 });
    const privacyToggle = page.getByRole('button', { name: 'Privacy controls', exact: true });
    if (await privacyToggle.count()) await privacyToggle.click();
    const essential = page.getByRole('button', { name: 'Essential Only', exact: true });
    if (await essential.count()) await essential.click();
    assert.equal(await page.locator('.react-flow__node').count(), 16, 'Sample graph renders all nodes');

    const vtiWeight = page.getByLabel('VTI allocation', { exact: true }).first();
    await vtiWeight.fill('65');
    await vtiWeight.blur();
    assert.equal(await vtiWeight.inputValue(), '65', 'Weight edits inline');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal(await vtiWeight.inputValue(), '70', 'Undo restores weight');
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    assert.equal(await vtiWeight.inputValue(), '65', 'Redo reapplies weight');
    await page.getByRole('button', { name: '1 allocation issue', exact: true }).waitFor();

    const weightRow = page.locator('.react-flow__node').filter({ has: page.locator('.weight-row') }).nth(1);
    await weightRow.hover();
    await weightRow.getByRole('button', { name: 'Actions for weight', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Equalize assets', exact: true }).click();
    assert.equal(await page.getByText('Draft structure valid', { exact: true }).count(), 1, 'Equalize repairs allocation');

    const ifNode = page.locator('.react-flow__node[data-id="if-vti"]');
    await ifNode.getByRole('button', { name: 'Collapse branch', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 3, 'Collapse hides the entire nested branch');
    await ifNode.getByRole('button', { name: 'Expand branch', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 16, 'Expand restores the nested branch');

    await page.getByRole('button', { name: 'Add block', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Condition', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 21, 'Condition insertion adds THEN, ELSE, and fallback');
    assert.equal(await page.locator('.node-inspector').count(), 1, 'Inspector opens for new block');

    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Close inspector', exact: true }).click();

    await page.getByLabel('Find a block', { exact: true }).fill('not-a-symbol');
    assert.equal(await page.getByText('No matching blocks', { exact: true }).count(), 1, 'Search empty state works');
    await page.getByLabel('Clear search', { exact: true }).click();
    await page.getByRole('button', { name: 'Reset example', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 16, 'Reset restores sample graph');
    await page.screenshot({ path: '.playwright-mcp/nodes-prototype-desktop-final.png', fullPage: true });

    const condition = page.locator('.react-flow__node[data-id="if-vti"]');
    await condition.getByLabel('Condition symbol', { exact: true }).click();
    await page.screenshot({ path: '.playwright-mcp/nodes-prototype-inspector-final.png', fullPage: true });
    await page.getByRole('region', { name: 'Selected node inspector' }).getByLabel('Indicator', { exact: true }).selectOption('SMA');
    await page.getByRole('region', { name: 'Selected node inspector' }).getByLabel('Indicator', { exact: true }).blur();
    await page.keyboard.press('Control+z');
    assert.equal(await page.getByRole('region', { name: 'Selected node inspector' }).getByLabel('Indicator', { exact: true }).inputValue(), 'EMA', 'Inspector dropdown changes undo immediately');
    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Duplicate', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 30, 'Duplicate clones the entire condition branch');
    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Delete', exact: true }).click();
    assert.equal(await page.locator('.react-flow__node').count(), 16, 'Delete removes only the duplicated branch');
    await page.locator('.react-flow__node[data-id="vti-70"]').getByLabel('VTI allocation', { exact: true }).focus();
    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Move down', exact: true }).click();
    const siblings = await page.locator('.react-flow__node[data-parent-id="weight-vti"]').evaluateAll((elements) => elements.map((element) => element.getAttribute('data-id')));
    assert.deepEqual(siblings, ['gld-30', 'vti-70'], 'Asset reorder changes actual sibling order');
    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Close inspector', exact: true }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Outline', exact: true }).click();
    assert.equal(await page.locator('.strategy-outline').count(), 1, 'Mobile outline is available');
    assert.equal(await page.locator('.outline-row').count(), 16, 'Outline retains all nodes');
    await page.locator('.outline-row--condition').first().locator('.outline-select').click();
    assert.equal(await page.locator('.node-inspector').count(), 1, 'Mobile node inspector opens');
    await page.screenshot({ path: '.playwright-mcp/nodes-prototype-mobile-final.png', fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Mobile page has no horizontal overflow');
    await page.getByRole('region', { name: 'Selected node inspector' }).getByRole('button', { name: 'Close inspector', exact: true }).click();
    await page.screenshot({ path: '.playwright-mcp/nodes-prototype-outline-final.png', fullPage: true });

    assert.deepEqual(errors, [], 'No browser runtime errors');
    console.log('PASS browser prototype: render, edit, undo/redo, validation, equalize, insert, collapse, search, reset, inspector, mobile outline, and overflow.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
