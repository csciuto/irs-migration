const { test, expect } = require('@playwright/test');

test('the headline and the state table come from the data', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#takeaway')).toContainText('Florida had the biggest net gain in movers’ income (+$15.84B)');
  await expect(page.locator('#takeaway')).toContainText('Massachusetts came out −18,278 returns');
  const rows = page.locator('#state-table tbody tr');
  await expect(rows).toHaveCount(8);
  await expect(rows.first()).toHaveClass(/hl/);
  await expect(rows.first().locator('td').nth(3)).toHaveText('−18,278');
});

test('every chart draws, with eight panels by income and by age', async ({ page }) => {
  await page.goto('/');
  for (const d of ['ov', 'grp', 'combo', 'heat']) await expect(page.locator(`[data-draw="${d}"] svg`)).toHaveCount(1);
  await expect(page.locator('[data-panels="inc"] svg')).toHaveCount(8);
  await expect(page.locator('[data-panels="age"] svg')).toHaveCount(8);
  await expect(page.locator('[data-draw="heat"] svg rect')).toHaveCount(42);
});

test('measure buttons redraw and go into the URL', async ({ page }) => {
  await page.goto('/');
  const ov = page.locator('.seg[data-ctl="ov"]');
  await expect(ov.getByRole('button', { name: 'Income (AGI)' })).toHaveAttribute('aria-pressed', 'true');
  await ov.getByRole('button', { name: 'Returns' }).click();
  await expect(ov.getByRole('button', { name: 'Returns' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/\?ov=returns$/);
  await expect(page.locator('[data-draw="ov"] svg')).toHaveAttribute('aria-label', /^Returns moving into each state/);
});

test('group pickers fill the group table', async ({ page }) => {
  await page.goto('/');
  await page.locator('#grp-age').selectOption('6');
  await page.locator('#grp-inc').selectOption('0');
  await expect(page).toHaveURL(/ga=6/);
  await expect(page).toHaveURL(/gi=0/);
  await expect(page.locator('#group-table tbody tr')).toHaveCount(8);
  await expect(page.locator('#group-table tbody tr').first().locator('td').first()).toHaveText('Massachusetts');
});

test('state picker and grid measure switch the combined charts and legend', async ({ page }) => {
  await page.goto('/');
  await page.locator('#combo-state').selectOption('FL');
  await expect(page.locator('[data-draw="combo"] svg')).toHaveAttribute('aria-label', /Florida/);
  await page.locator('.seg[data-ctl="heat"]').getByRole('button', { name: "Leavers' income vs. stayers'" }).click();
  await expect(page.locator('[data-heat-legend="rich"]')).toBeVisible();
  await expect(page.locator('[data-heat-legend="net"]')).toBeHidden();
  await expect(page).toHaveURL(/st=FL/);
  await expect(page).toHaveURL(/heat=rich/);
});

test('a shared link opens with its settings', async ({ page }) => {
  await page.goto('/?inc=rate&incSame=1&st=NY&heat=ratio&ga=1&gi=3');
  await expect(page.locator('.seg[data-ctl="inc"] button[data-v="rate"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('input[data-same="incSame"]')).toBeChecked();
  await expect(page.locator('#combo-state')).toHaveValue('NY');
  await expect(page.locator('#grp-age')).toHaveValue('1');
  await expect(page.locator('#grp-inc')).toHaveValue('3');
  await expect(page.locator('[data-heat-legend="ratio"]')).toBeVisible();
});

test('pointing at a bar shows its numbers @desktop', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-draw="ov"] rect.hit').first().hover();
  const tip = page.locator('[data-draw="ov"] .tip');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Massachusetts');
  await expect(tip).toContainText('Net');
});

test('charts fit a phone screen without sideways scrolling', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#takeaway b').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('measure buttons explain what they count @desktop', async ({ page }) => {
  await page.goto('/');
  await page.locator('.seg[data-ctl="ov"] button[data-v="rate"]').hover();
  await expect(page.locator('#hint')).toBeVisible();
  await expect(page.locator('#hint')).toHaveText("Returns that moved ÷ all of the state's 2023 returns.");
  await page.locator('.seg[data-ctl="heat"] button[data-v="people"], .seg[data-ctl="age"] button[data-v="people"]').first().hover();
  await expect(page.locator('#hint')).toContainText('dependents');
  await page.mouse.move(0, 0);
  await expect(page.locator('#hint')).toBeHidden();
});

test('a tap shows the hint on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  await page.goto('/');
  const b = page.locator('.seg[data-ctl="heat"] button[data-v="ratio"]');
  await b.tap();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hint')).toBeVisible();
  await expect(page.locator('#hint')).toContainText('twice as likely');
});

test('table headers with a % explain the division, from the keyboard too', async ({ page }) => {
  await page.goto('/');
  const h = page.locator('#group-table [data-tip]').filter({ hasText: 'Left, % of group' });
  await h.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('#hint')).toContainText("÷ that group's 2023 returns in the state");
  await expect(h).toHaveAttribute('aria-describedby', 'hint');
});

test('each control sits with the chart it changes', async ({ page }) => {
  await page.goto('/');
  // chart controls: inside the card that holds their chart
  const inCard = { ov: '[data-draw="ov"]', inc: '[data-panels="inc"]', age: '[data-panels="age"]', combo: '[data-draw="combo"]', heat: '[data-draw="heat"]' };
  for (const [ctl, chart] of Object.entries(inCard)) {
    await expect(page.locator(`figure.card:has(.seg[data-ctl="${ctl}"]) ${chart}`), ctl).toHaveCount(1);
  }
  for (const [box, chart] of [['incSame', '[data-panels="inc"]'], ['ageSame', '[data-panels="age"]']]) {
    await expect(page.locator(`figure.card:has(input[data-same="${box}"]) ${chart}`), box).toHaveCount(1);
  }
  // section-wide pickers: in the heading of the section whose charts they change
  for (const [sel, sec, charts] of [['#grp-age', '#groups', ['grp']], ['#grp-inc', '#groups', ['grp']], ['#combo-state', '#combined', ['combo', 'heat']]]) {
    await expect(page.locator(`${sec} h2 ${sel}`), sel).toHaveCount(1);
    for (const c of charts) await expect(page.locator(`${sec} [data-draw="${c}"]`)).toHaveCount(1);
  }
});

test('all-state views come first, then pick-a-group, then one state', async ({ page }) => {
  await page.goto('/');
  const ids = await page.locator('main > section').evaluateAll((els) => els.map((e) => e.id));
  expect(ids).toEqual(['overview', 'income', 'age', 'groups', 'combined']);
});

test('heading dropdowns read as part of the question', async ({ page }) => {
  await page.goto('/');
  const shown = await page.locator('#h-groups').evaluate((h) => {
    const c = h.cloneNode(true);
    c.querySelectorAll('select').forEach((sel, i) => sel.replaceWith(h.querySelectorAll('select')[i].selectedOptions[0].text));
    return c.textContent.replace(/\s+/g, ' ').trim();
  });
  expect(shown).toBe('Is 26–34 at $200K+ leaving faster than average?');
  const short = await page.locator('#grp-age').evaluate((e) => e.offsetWidth);
  await page.locator('#grp-age').selectOption('0');
  const long = await page.locator('#grp-age').evaluate((e) => e.offsetWidth);
  expect(long).toBeGreaterThan(short);   // sized to the chosen option
});
