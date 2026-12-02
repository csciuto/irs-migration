const { test, expect } = require('@playwright/test');

const card = (page, i) => page.locator('#pair figure').nth(i);
// a block's heading strip: the part of the block its cells don't cover
const block = (page, i, o) => card(page, i).locator(`rect[data-block="${o}"]`);
const clickBlock = (page, i, o) => block(page, i, o).click({ position: { x: 8, y: 8 } });

test('opens on Massachusetts and Florida, 2023, with real totals', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#pair figure')).toHaveCount(2);
  await expect(card(page, 0).locator('h2')).toHaveText('Massachusetts');
  await expect(card(page, 1).locator('h2')).toHaveText('Florida');
  await expect(card(page, 0).locator('.big')).toHaveText('5.66M people');
  await expect(card(page, 0).locator('.tot')).toHaveText('2023: 3.05M returns · $407.4B');
  await expect(card(page, 0).locator('rect[data-block]')).toHaveCount(6);
  await expect(card(page, 0).locator('rect[data-cell]')).toHaveCount(42);
});

test('2024 keeps every box in place; Change shows the moves', async ({ page }) => {
  await page.goto('/');
  const pos = () => card(page, 0).locator('rect[data-cell]').evaluateAll((rs) => rs.map((r) => +r.getAttribute('x') + +r.getAttribute('y')));
  const before = await pos();
  await page.getByRole('button', { name: '2024', exact: true }).click();
  await expect(page).toHaveURL(/view=2024/);
  await expect(card(page, 0).locator('.big')).toHaveText('5.63M people');
  const after = await pos();
  after.forEach((v, i) => expect(Math.abs(v - before[i])).toBeLessThanOrEqual(4));
  await page.getByRole('button', { name: '2023–24', exact: true }).click();
  await expect(card(page, 0).locator('.big')).toHaveText('−30.8K people (−0.54%)');
  await expect(card(page, 0).locator('.tot')).toHaveText('Total: in 114.3K · out 145.2K');
  await expect(page.locator('#key')).toContainText('Lost');
});

test('size by income', async ({ page }) => {
  await page.goto('/?view=change');
  await page.getByRole('button', { name: 'Income (AGI)' }).click();
  await expect(page).toHaveURL(/size=agi/);
  await expect(card(page, 1).locator('.big')).toHaveText('+$15.84B income (+1.64%)');
  await expect(card(page, 1).locator('.tot')).toHaveText('Total: in $40.39B · out $24.55B');
});

test('add and remove states', async ({ page }) => {
  await page.goto('/');
  await page.locator('#add').selectOption('RI');
  await expect(page.locator('#pair figure')).toHaveCount(3);
  await expect(card(page, 2).locator('h2')).toHaveText('Rhode Island');
  await expect(page).toHaveURL(/s=MA,FL,RI/);
  await expect(page.locator('#add option[value="RI"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Florida' }).click();
  await expect(page).toHaveURL(/s=MA,RI/);
  await page.getByRole('button', { name: 'Remove Massachusetts' }).click();
  await expect(page.locator('#pair figure')).toHaveCount(1);
  await expect(page.locator('.pill')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove Rhode Island' }).click();   // the last one can go too
  await expect(page.locator('.pill')).toHaveCount(0);
  await expect(page.locator('#pair .empty')).toHaveText('No states. Add one above.');
  await expect(page).toHaveURL(/\?s=$/);
  await page.reload();
  await expect(page.locator('.pill')).toHaveCount(0);   // stays empty, not back to the default pair
  await page.locator('#add').selectOption('TX');
  await expect(page.locator('#pair figure h2')).toHaveText('Texas');
});

test('all fifty states and DC can be added', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#add option:not([value=""])')).toHaveCount(49);
  await expect(page.locator('#add option[value="DC"]')).toHaveText('District of Columbia');
});

test('clicking a block zooms every state into it; Esc zooms out', async ({ page }) => {
  await page.goto('/');
  await clickBlock(page, 0, 4);
  await expect(page).toHaveURL(/zoom=4/);
  await expect(page.locator('#zoom-name')).toHaveText('45–54');
  for (const i of [0, 1]) {
    await expect(card(page, i).locator('.gtot')).toContainText('45–54:');
    await expect(card(page, i).locator('rect[data-cell]')).toHaveCount(7);
  }
  await expect(card(page, 0).locator('.gtot')).toContainText('(20%)');
  await page.keyboard.press('Escape');
  await expect(page.locator('#crumb')).toBeHidden();
  await expect(page).not.toHaveURL(/zoom/);
});

test('blocks zoom from the keyboard', async ({ page }) => {
  await page.goto('/');
  await block(page, 0, 6).focus();
  await expect(card(page, 0).locator('.tip')).toContainText('Massachusetts · 65+');
  await page.keyboard.press('Enter');
  await expect(page.locator('#zoom-name')).toHaveText('65+');
  await page.locator('#unzoom').click();
  await expect(page.locator('#crumb')).toBeHidden();
});

test('switching the blocks to incomes resets the zoom', async ({ page }) => {
  await page.goto('/?zoom=3');
  await page.getByRole('button', { name: 'Incomes → ages' }).click();
  await expect(page).toHaveURL(/nest=inc/);
  await expect(page).not.toHaveURL(/zoom/);
  await expect(card(page, 0).locator('rect[data-block]')).toHaveCount(7);
});

test('a shared link opens with its settings', async ({ page }) => {
  await page.goto('/?s=CA,TX,NY&view=change&size=agi&nest=inc&zoom=7');
  await expect(page.locator('#pair figure h2')).toHaveText(['California', 'Texas', 'New York']);
  await expect(page.getByRole('button', { name: '2023–24', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#zoom-name')).toHaveText('$200K+');
  await expect(card(page, 0).locator('.gtot')).toContainText('$200K+: −');
});

test('hovering a box shows its numbers @desktop', async ({ page }) => {
  await page.goto('/');
  await card(page, 0).locator('rect[data-cell="4-7"]').hover();
  const tip = card(page, 0).locator('.tip');
  await expect(tip).toContainText('Massachusetts · 45–54 · $200K+');
  await expect(tip).toContainText('People');
  await expect(tip).toContainText('Click to zoom in');
});

test('on a phone, the first tap shows numbers and the second zooms', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  await page.goto('/');
  const cell = card(page, 0).locator('rect[data-cell="3-6"]');
  await cell.tap();
  await expect(card(page, 0).locator('.tip')).toBeVisible();
  await expect(card(page, 0).locator('.tip')).toContainText('Tap again to zoom in');
  await expect(page.locator('#crumb')).toBeHidden();
  await cell.tap();
  await expect(page.locator('#zoom-name')).toHaveText('35–44');
});

test('buttons explain themselves @desktop', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '2024', exact: true }).hover();
  await expect(page.locator('#hint')).toContainText('where they were filed in 2024');
});

test('fits a phone screen without sideways scrolling', async ({ page }) => {
  await page.goto('/?s=MA,FL,RI');
  await expect(card(page, 2).locator('.tm svg')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the strip shows each state's real size side by side, on one scale", async ({ page }) => {
  await page.goto('/?s=CA,MA,RI');
  await expect(page.locator('.pill .pname')).toHaveText(['California', 'Massachusetts', 'Rhode Island']);
  const boxes = await page.locator('.pill').evaluateAll((ps) => ps.map((p) => `${p.offsetWidth}x${p.offsetHeight}`));
  expect(new Set(boxes).size).toBe(1);             // every pill the same size
  const r = await page.locator('.pill .sz circle').evaluateAll((cs) => cs.map((c) => +c.getAttribute('r')));
  expect(r[0]).toBeCloseTo(22, 1);                 // California is the largest state
  expect(r[0] > r[1] && r[1] > r[2]).toBe(true);
  expect((r[1] / r[0]) ** 2).toBeCloseTo(5.66 / 31.14, 2);   // area ∝ people
  await page.getByRole('button', { name: 'Income (AGI)' }).click();
  await expect(card(page, 1).locator('.big')).toHaveText('$407.4B income');
  await expect(page.locator('.pill').nth(1).locator('.pval').first()).toHaveText('$407.4B · −0.90% ’23–24');
  await clickBlock(page, 1, 6);
  await expect(page.locator('.pill').first().locator('circle')).toHaveCount(2);   // the group, inside the state
  await expect(page.locator('.pill').nth(1).locator('.pval').nth(1)).toHaveText('65+ $89.42B · −0.80%');
});

test('clicking a state in the strip jumps to its card', async ({ page }) => {
  await page.goto('/?s=MA,FL,RI,CA,TX');
  await page.locator('.pill .pname', { hasText: 'Texas' }).click();
  await expect(page).toHaveURL(/#card-TX$/);
  await expect(page.locator('#card-TX')).toBeInViewport();
});

test('every state name fits its pill', async ({ page }) => {
  await page.goto('/?s=DC,NC,SC,MA');
  // nothing spills out of a pill, whatever the font (long names wrap to a second line)
  const cut = await page.locator('.pill').evaluateAll((ps) => ps.filter((p) => p.scrollWidth > p.clientWidth + 1 || p.scrollHeight > p.clientHeight + 1)
    .map((p) => p.querySelector('.pname').textContent));
  expect(cut).toEqual([]);
  const sizes = await page.locator('.pill').evaluateAll((ps) => ps.map((p) => `${p.offsetWidth}x${p.offsetHeight}`));
  expect(new Set(sizes).size).toBe(1);
});

test('at most two cards per row, so labels have room @desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/?s=IA,OH,IN,KY,TN');
  const tops = await page.locator('#pair figure').evaluateAll((fs) => fs.map((f) => Math.round(f.getBoundingClientRect().top)));
  const perRow = Math.max(...Object.values(tops.reduce((a, t) => ({ ...a, [t]: (a[t] || 0) + 1 }), {})));
  expect(perRow).toBe(2);
  const w = await page.locator('#pair figure').first().evaluate((f) => f.offsetWidth);
  expect(w).toBeGreaterThanOrEqual(440);
});

test("the tooltip leads with the number the box's label shows @desktop", async ({ page }) => {
  await page.goto('/?size=agi');
  await card(page, 0).locator('rect[data-cell="4-7"]').hover();
  const first = card(page, 0).locator('.tip .shown');
  await expect(first).toHaveCount(1);
  await expect(first).toContainText('Income: $58.4B');
  await expect(first).toContainText('(14.33% of the state)');
  await expect(card(page, 0).locator('.tip div').first()).toHaveClass('shown');
  await page.getByRole('button', { name: '2023–24', exact: true }).click();
  await card(page, 0).locator('rect[data-cell="4-7"]').hover();
  await expect(card(page, 0).locator('.tip .shown')).toContainText('Net:');
});

test('box labels keep their % where it fits, one decimal from 1% up', async ({ page, isMobile }) => {
  await page.goto('/');
  const texts = await card(page, 0).locator('.tm text:not(.grp)').allTextContents();
  expect(texts).toContain('6.8%');                                  // 45–54 · $200K+: 6.77% of people
  if (!isMobile) expect(texts.filter((t) => /%/.test(t)).length).toBeGreaterThanOrEqual(18);
});

test('title and subtitle', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Interstate Migration');
  await expect(page.locator('h1')).toHaveText('Interstate Migration');
  await expect(page.locator('.sub-title')).toHaveText('IRS tax returns, 2019 → 2024');
});

test('Change view: average income of who left, arrived and stayed', async ({ page }) => {
  await page.goto('/?view=change');
  await expect(card(page, 0).locator('.avg')).toHaveText('Avg income: left $115K · arrived $96K · stayed $134K');
  await page.goto('/');
  await expect(card(page, 0).locator('.avg')).toBeHidden();
});

test('Change view tooltips include the averages @desktop', async ({ page }) => {
  await page.goto('/?view=change');
  await card(page, 0).locator('rect[data-cell="4-7"]').hover();
  await expect(card(page, 0).locator('.tip')).toContainText('Avg income: left $');
  await expect(card(page, 0).locator('.tip .shown')).toContainText('% change)');
  await expect(page.locator('#key')).toContainText('% change');
  await expect(card(page, 0).locator('.tip')).toContainText('stayed');
});

test('the numbers: a table per state, and a CSV', async ({ page }) => {
  await page.goto('/?s=MA,RI');
  await page.locator('#numbers summary').click();
  await expect(page.locator('#tables table')).toHaveCount(2);
  await expect(page.locator('#tables table').first().locator('caption')).toHaveText('Massachusetts, 2023–2024');
  await expect(page.locator('#tables table').first().locator('tbody tr')).toHaveCount(56);
  await expect(page.locator('#tables table').first().locator('tbody tr').first()).toContainText('5,660,009');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  expect(dl.suggestedFilename()).toBe('interstate-migration-MA-RI-2023-2024.csv');
  const text = require('fs').readFileSync(await dl.path(), 'utf8');
  expect(text.split('\n')[1]).toMatch(/^Massachusetts,All ages,All incomes,5660009,/);
  expect(text.trim().split('\n')).toHaveLength(1 + 2 * 56);
  await page.locator('#add').selectOption('FL');
  await expect(page.locator('#tables table')).toHaveCount(3);   // follows the chosen states
});

test('zoomed in, every header line says whether it is the state total or the group', async ({ page }) => {
  await page.goto('/?view=change&size=agi&zoom=4');
  const head = card(page, 0);
  await expect(head.locator('.big')).toHaveText('−$3.65B income (−0.90%)');
  await expect(head.locator('.tot')).toHaveText('Total: in $7.74B · out $11.39B');
  await expect(head.locator('.gtot')).toHaveText('45–54: −$484M (−0.56%) · in $858M · out $1.34B');
  await expect(head.locator('.avg')).toHaveText(/^45–54 avg income: left \$182K/);
  const tops = await head.locator('.tot, .gtot, .avg').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.className, e.getBoundingClientRect().top])));
  expect(tops.tot < tops.gtot && tops.gtot < tops.avg).toBe(true);   // state, then group, then the group's averages
});

test('pill changes are colored: blue up, orange down', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.pill').nth(0).locator('.down')).toHaveText('−0.54%');   // Massachusetts
  await expect(page.locator('.pill').nth(1).locator('.up')).toHaveText('+0.28%');     // Florida
});

test('every year from 2019, and the change in each year', async ({ page }) => {
  await page.goto('/');
  for (const y of ['2019', '2020', '2021', '2022', '2023', '2024']) await expect(page.getByRole('button', { name: y, exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2019', exact: true }).click();
  await expect(page).toHaveURL(/view=2019/);
  await expect(card(page, 0).locator('.big')).toHaveText('5.59M people');
  await expect(page.locator('.pill').nth(0).locator('.pval').first()).toHaveText('5.59M · −0.66% ’19–20');   // a year view names its period
  await page.getByRole('button', { name: '2020–21', exact: true }).click();
  await expect(page).toHaveURL(/view=2020-2021/);
  await expect(page.getByRole('button', { name: '2019', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(card(page, 0).locator('.big')).toHaveText('−44.7K people (−0.83%)');
  await expect(card(page, 1).locator('.big')).toHaveText('+259.3K people (+1.58%)');
  await expect(page.locator('.pill').nth(0).locator('.pval').first()).toHaveText('5.40M · −0.83%');
  await page.locator('#numbers summary').click();
  await expect(page.locator('#tables table').first().locator('caption')).toHaveText('Massachusetts, 2020–2021');
  await page.goto('/?view=change');   // older links open on 2023–24
  await expect(page.getByRole('button', { name: '2023–24', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('pill text is never cut off, even sized by income with the period named', async ({ page }) => {
  for (const q of ['?s=NY,TX,FL,MA&view=2021&size=agi', '?s=NY,TX,FL&view=2020-2021&size=agi&zoom=6']) {
    await page.goto('/' + q);
    await expect(page.locator('.pill')).not.toHaveCount(0);
    const cut = await page.locator('.pill .pval:not([hidden])').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(cut).toEqual([]);
  }
});

test('three states and the add button share one row on a desktop @desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto('/?s=MA,FL,RI');
  const tops = await page.locator('.pill, #add').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test('Trend: a line per block and the total, each point one year', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Trend', exact: true }).click();
  await expect(page).toHaveURL(/view=trend/);
  await expect(card(page, 0).locator('g[data-line]')).toHaveCount(7);            // six age groups and the total
  await expect(card(page, 0).locator('g[data-line="total"] circle')).toHaveCount(5);
  await expect(card(page, 0).locator('.big')).toBeHidden();                       // just the name: the lines carry the numbers
  await expect(card(page, 0).locator('.tot')).toBeHidden();
  await expect(page.locator('#key')).toContainText('Net moves each year, % of the group');
  await page.locator('#numbers summary').click();
  const fl = page.locator('#tables table').nth(1);
  await expect(fl.locator('caption')).toHaveText('Florida, net moves by year (people)');
  await expect(fl.locator('tbody tr').first()).toHaveText(/^Total\+167.5K \(\+1.01%\)\+259.3K \(\+1.58%\)/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  expect(dl.suggestedFilename()).toBe('interstate-migration-MA-FL-2019-2024-by-year.csv');
  const text = require('fs').readFileSync(await dl.path(), 'utf8').trim().split('\n');
  expect(text).toHaveLength(1 + 2 * 5 * 56);
  expect(text[0]).toMatch(/^State,Years,Age,Income band,"People, first year",/);
});

test('Trend: hover a line for that year, click it to zoom @desktop', async ({ page }) => {
  await page.goto('/?view=trend');
  const fl = card(page, 1);
  const pt = fl.locator('g[data-line="5"] circle').nth(1);                         // 55–64, 2020–21: on its own, above the rest
  await pt.hover({ force: true });
  await expect(fl.locator('.tip')).toContainText('Florida · 55–64 · 2020–2021');
  await expect(fl.locator('.tip .shown')).toContainText('% change)');
  await pt.click({ force: true });
  await expect(page.locator('#zoom-name')).toHaveText('55–64');
  await expect(fl.locator('g[data-line]')).toHaveCount(8);                         // seven bands and the group
  await expect(page).toHaveURL(/zoom=5/);
});

test('Trend: keyboard users tab to a line and press Enter to zoom', async ({ page }) => {
  await page.goto('/?view=trend');
  await card(page, 0).locator('g[data-line="6"] path.hit').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#zoom-name')).toHaveText('65+');
});

test('Trend zoomed in: every line its own shade, each named at its end', async ({ page }) => {
  await page.goto('/?view=trend&zoom=4');
  const fig = card(page, 1);
  await expect(fig.locator('text.lab')).toHaveCount(8);
  expect(await fig.locator('text.lab').allTextContents()).toEqual(expect.arrayContaining(['$200K+', '<$10K', 'All']));
  const colors = await fig.locator('g[data-line] path:not(.hit)').evaluateAll((ps) => ps.map((p) => getComputedStyle(p).stroke));
  expect(new Set(colors).size).toBe(colors.length);
});

test('Trend: moves under 10 returns show as hollow points and say so @desktop', async ({ page }) => {
  await page.goto('/?s=NH&view=trend&nest=inc&zoom=7');
  const fig = card(page, 0);
  const pt = fig.locator('g[data-line="7-1"] circle.few').first();
  await expect(pt).toBeVisible();
  await pt.hover({ force: true });
  await expect(fig.locator('.tip')).toContainText('under 10 returns');
  await expect(fig.locator('.tip')).toContainText('IRS: under 10 counted in another band');
  await expect(page.locator('#key')).toContainText('Under 10 moved in or out');
  await page.goto('/?s=NH&view=2022-2023&nest=inc&zoom=7');
  await page.locator('#numbers summary').click();
  const row = page.locator('#tables tbody tr').filter({ hasText: 'Under 26' }).filter({ hasText: '$200K+' });
  await expect(row.locator('td').nth(5)).toHaveText('<10');                      // returns moved in
});

test('Trend on a phone: a tap shows that year, a second tap zooms', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone only');
  await page.goto('/?view=trend');
  const fig = card(page, 0);
  const pt = fig.locator('g[data-line="1"] circle').nth(1);                         // Massachusetts, under 26, 2020–21
  await pt.scrollIntoViewIfNeeded();
  const bb = await pt.boundingBox(), x = bb.x + bb.width / 2, y = bb.y + bb.height / 2;
  await page.touchscreen.tap(x, y);
  await expect(fig.locator('.tip b')).toHaveText('Massachusetts · Under 26 · 2020–2021');   // not replaced by the last year
  await expect(fig.locator('.tip')).toContainText('Tap again to zoom in');
  await page.touchscreen.tap(x, y);
  await expect(page).toHaveURL(/zoom=1/);
});
