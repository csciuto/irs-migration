const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

// Every page, checked with axe. Add new pages here: [name, path, selector that appears once it has rendered].
const PAGES = [['App', '/', '#pair figure svg rect'], ['Trend', '/?view=trend', '#pair figure svg path.hit'], ['Notes', '/help.html', '#help h1']];

for (const [name, path, ready] of PAGES) {
  test(`${name}: no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(ready).first()).toBeVisible();
    const r = await new AxeBuilder({ page }).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0].target}`)).toEqual([]);
  });
}

test('Numbers tables: no accessibility violations', async ({ page }) => {
  await page.goto('/?s=MA,RI');
  await page.locator('#numbers summary').click();
  await expect(page.locator('#tables table')).toHaveCount(2);
  const r = await new AxeBuilder({ page }).include('#numbers').analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.nodes[0].target}`)).toEqual([]);
});
