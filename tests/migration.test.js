// Data and logic checks: run with `node --test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { IRS_COLUMNS, IRS_ROWS } = require('../data.js');
const m = require('../migration.js');

const rows = m.toObjects(IRS_COLUMNS, IRS_ROWS);
const idx = m.indexRows(rows);
const CODES = idx.states.map((s) => s.code);
const { people: P, agi: A, returns: R } = m.MEASURES;

test('every state and DC, every income band crossed with every age group', () => {
  assert.equal(CODES.length, 51);
  assert.ok(CODES.includes('DC'));
  assert.equal(IRS_ROWS.length, 51 * 8 * 7);
  for (const s of CODES) for (let b = 0; b < 8; b++) for (let a = 0; a < 7; a++) assert.ok(idx.get(s, b, a), `${s} ${b} ${a}`);
  assert.deepEqual(idx.states.slice(0, 2).map((s) => s.name), ['Alabama', 'Alaska']);
});

test('Massachusetts totals match the IRS files', () => {
  const r = idx.get('MA', 0, 0);
  // 2324inmigall.csv: in, out, and 2023 = stayed 2854286 + within the state 99626 + out 99229
  assert.deepEqual(
    [r.in_returns_2023, r.in_people_2023, r.in_agi_k_2023, r.out_returns_2023, r.out_people_2023, r.out_agi_k_2023, r.base_returns_2023],
    [80951, 114350, 7739011, 99229, 145174, 11390822, 2854286 + 99626 + 99229]);
  // 1920inmigall.csv
  assert.deepEqual([r.base_people_2019, r.in_people_2019, r.out_people_2019], [5592644, 111808, 148638]);
});

test('income bands and age groups add up to each state total', () => {
  const cols = [2019, 2020, 2021, 2022, 2023].flatMap((y) => ['base', 'in', 'out'].flatMap((k) => [`${k}_returns_${y}`, `${k}_people_${y}`]));
  for (const s of CODES) {
    const t = idx.get(s, 0, 0);
    for (const k of cols) {
      let byInc = 0, byAge = 0;
      for (let b = 1; b < 8; b++) byInc += idx.get(s, b, 0)[k];
      for (let a = 1; a < 7; a++) byAge += idx.get(s, 0, a)[k];
      assert.equal(byInc, t[k], `${s} ${k} by income`);
      assert.equal(byAge, t[k], `${s} ${k} by age`);
    }
  }
});

test('2023 base, 2024 and the change', () => {
  const t = idx.get('MA', 0, 0);
  assert.equal(m.at(R, t, '2023'), 2854286 + 99626 + 99229);
  assert.equal(m.at(P, t, '2024') - m.at(P, t, '2023'), 114350 - 145174);
  assert.equal(m.net(R, t), -18278);
  assert.equal(m.net(A, t), -3651811000);
  assert.ok(Math.abs(m.rate(A, t) + 0.008964) < 1e-6);
  const fl = idx.get('FL', 0, 0);
  assert.equal(m.FMT.pct(m.rate(A, fl), true), '+1.64%');
});

test('every change is one file: the same returns, so end = start + in − out', () => {
  const t = idx.get('MA', 0, 0);
  assert.deepEqual(m.YEARS, ['2019', '2020', '2021', '2022', '2023', '2024']);
  assert.deepEqual(Object.values(m.PERIODS), [[2019, 2020], [2020, 2021], [2021, 2022], [2022, 2023], [2023, 2024]]);
  // 1920inmigall.csv
  assert.equal(m.net(P, t, [2019, 2020]), 111808 - 148638);
  assert.equal(m.after(P, t, [2019, 2020]), 5592644 + 111808 - 148638);
  assert.equal(m.rate(P, t, [2020, 2021]), (t.in_people_2020 - t.out_people_2020) / t.base_people_2020);
  // the next file's start is other returns, not the last file's end
  assert.notEqual(m.at(P, t, '2020'), m.after(P, t, [2019, 2020]));
  assert.equal(m.at(P, t, '2024'), m.after(P, t, [2023, 2024]));
  // a year view's change: the period that starts there (2024: ends there)
  assert.deepEqual(['2019', '2022', '2023', '2024', '2020-2021'].map(m.periodOf), [[2019, 2020], [2022, 2023], [2023, 2024], [2023, 2024], [2020, 2021]]);
  assert.deepEqual(['2022', '2022-2023'].map(m.yearOf), ['2022', '2022']);
});

test('the change color scale ignores the extremes and is capped', () => {
  const cells = [];
  for (let a = 1; a < 7; a++) for (let b = 1; b < 8; b++) cells.push(idx.get('MA', b, a));
  const s = m.scaleMax(P, cells);
  assert.ok(s > 0 && s <= 0.06);
  const fake = Array.from({ length: 10 }, (_, i) => ({ ...cells[0], in_people: i === 9 ? 1e7 : cells[0].in_people }));
  assert.ok(m.scaleMax(P, fake) <= 0.06);
  assert.equal(m.scaleMax(P, []), 0.01);
});

test('number formats', () => {
  const { usd, cnt, full, pct, pct0 } = m.FMT;
  assert.equal(usd(1001160000000), '$1T');
  assert.equal(usd(1949970000000), '$1.95T');
  assert.equal(usd(-3651811000, true), '−$3.65B');
  assert.equal(usd(2e9), '$2B');
  assert.equal(usd(250e6), '$250M');
  assert.equal(usd(5400), '$5K');
  assert.equal(cnt(1234567), '1.23M');
  assert.equal(cnt(-23456, true), '−23.5K');
  assert.equal(cnt(9999), '9,999');
  assert.equal(full(18278, true), '+18,278');
  assert.equal(full(0, true), '0');
  assert.equal(pct(0.0325), '3.25%');
  assert.equal(pct0(0.155), '16%');
  assert.equal(m.FMT.pctBox(0.10344), '10.3%');
  assert.equal(m.FMT.pctBox(0.0175), '1.8%');
  assert.equal(m.FMT.pctBox(-0.0016, true), '−0.16%');
  assert.equal(m.FMT.pctBox(0.00996), '1.0%');
});

test('URL state: defaults stay out of the address, bad values fall back', () => {
  const d = m.readState('', CODES);
  assert.deepEqual(d, { list: ['MA', 'FL'], view: '2023', size: 'people', nest: 'age', zoom: null });
  assert.equal(m.writeState(d), '');
  const s = m.readState('?s=ri,CA,XX,CA&view=2020-2021&size=agi&nest=inc&zoom=7', CODES);
  assert.deepEqual(s, { list: ['RI', 'CA'], view: '2020-2021', size: 'agi', nest: 'inc', zoom: 7 });
  assert.equal(m.writeState(s), '?s=RI,CA&view=2020-2021&size=agi&nest=inc&zoom=7');
  assert.equal(m.readState('?view=2019-2024', CODES).view, '2023');   // multi-year views are gone
  assert.equal(m.readState('?view=change', CODES).view, '2023-2024');   // older links
  assert.deepEqual(m.readState(m.writeState(s), CODES), s);
  assert.equal(m.readState('?zoom=7', CODES).zoom, null);   // ages have six blocks
  assert.deepEqual(m.readState('?s=XX&view=bogus', CODES).list, ['MA', 'FL']);
  const none = m.readState('?s=', CODES);
  assert.deepEqual(none.list, []);                       // every state removed
  assert.equal(m.writeState(none), '?s=');
  assert.deepEqual(m.readState(m.writeState(none), CODES).list, []);
});

test('average income of those who left, arrived and stayed', () => {
  const av = m.avgIncome(idx.get('MA', 0, 0));
  assert.equal(Math.round(av.left), Math.round(11390822000 / 99229));
  assert.equal(Math.round(av.arrived), Math.round(7739011000 / 80951));
  const t = idx.get('MA', 0, 0);
  assert.equal(Math.round(av.stayed), Math.round(((385105429 + (t.base_agi_k_2023 - 385105429 - 11390822)) * 1000) / (2854286 + 99626)));
  assert.equal(Math.round(av.stayed), 134063);
  assert.deepEqual(m.avgIncome({ ...t, out_returns_2023: 0 }).left, null);
  const early = m.avgIncome(t, [2020, 2021]);
  assert.equal(early.left, (t.out_agi_k_2020 * 1000) / t.out_returns_2020);
});

test('the numbers table: every cell and total, and its CSV', () => {
  const rows = m.tableRows(idx, 'MA');
  assert.equal(rows.length, 7 * 8);
  const total = rows.find((r) => r.age === 'All ages' && r.band === 'All incomes');
  assert.equal(total.people_net, 114350 - 145174);
  assert.equal(total.income_net, -3651811000);
  assert.equal(total.avg_left, 114793);
  const lines = m.toCSV(rows).trim().split('\n');
  assert.equal(lines.length, 57);
  assert.equal(lines[0].split(',')[0], 'State');
  assert.match(lines[0], /"Avg income per return, stayed, 2023–2024 \(\$\)"$/);
  assert.equal(lines[1], 'Massachusetts,All ages,All incomes,5660009,114350,145174,-30824,3053141,80951,99229,407401661000,7739011000,11390822000,-3651811000,114793,95601,134063');
  assert.equal(m.toCSV([{ state: 'A, "B"' }]).split('\n')[1].split(',')[0], '"A');   // quoted
  const early = m.tableRows(idx, 'MA', [2019, 2020])[0];
  assert.equal(early.people_start, 5592644);
  assert.equal(early.people_net, 111808 - 148638);
  assert.match(m.toCSV([early], [2019, 2020]).split('\n')[0], /"People, 2019","People moved in, 2019–2020"/);
});

test('Trend: each group\'s change in each year, and the every-year CSV headers', () => {
  const fl = idx.get('FL', 0, 0);
  assert.deepEqual(m.series(P, fl).map((v) => m.FMT.pct(v, true)), ['+1.01%', '+1.58%', '+1.47%', '+0.66%', '+0.28%']);
  assert.deepEqual([m.periodOf('trend'), m.yearOf('trend')], [[2023, 2024], '2023']);
  assert.equal(m.readState('?view=trend', CODES).view, 'trend');
  const cols = m.tableColumns(null).map(([, h]) => h);
  assert.deepEqual(cols.slice(0, 5), ['State', 'Years', 'Age', 'Income band', 'People, first year']);
  assert.ok(cols.every((h) => !/20\d\d/.test(h)));
  assert.match(m.toCSV(m.tableRows(idx, 'MA', [2019, 2020]).slice(0, 1), null).split('\n')[1], /^Massachusetts,2019–2020,All ages,All incomes,5592644,/);
});

test('a 0 means under 10 returns: flagged, and an empty group has no rate', () => {
  const nh = idx.get('NH', 7, 1);                          // $200K+, under 26: 0 in, 19 out in 2022–23 (2223inmigall.csv)
  assert.deepEqual(m.hidden(nh, [2022, 2023]), { in: true, out: false, base: false });
  assert.deepEqual(m.hidden(nh, [2021, 2022]), { in: false, out: false, base: false });
  const empty = { ...nh, base_returns_2023: 0, base_people_2023: 0 };
  assert.ok(Number.isNaN(m.rate(P, empty)));
  assert.equal(m.FMT.pct(NaN), '—');
  assert.ok(m.scaleMax(P, [empty, idx.get('MA', 7, 4)]) > 0);
});
