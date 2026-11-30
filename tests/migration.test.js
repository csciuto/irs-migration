// Data and logic checks: run with `node --test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const { IRS_COLUMNS, IRS_ROWS } = require('../data.js');
const m = require('../migration.js');

const irs = m.toObjects(IRS_COLUMNS, IRS_ROWS);
const fl = m.flows(irs);
const totals = m.stateTotals(fl);
const get = (state, stub, age) => fl.find((r) => r.state === state && r.agi_stub === stub && r.age === age);

test('eight states, every income bracket crossed with every age group', () => {
  assert.equal(IRS_ROWS.length, 8 * 8 * 7);
  for (const s of m.STATES) for (let b = 0; b < 8; b++) for (let a = 0; a < 7; a++) assert.ok(get(s, b, a), `${s} ${b} ${a}`);
});

test('Massachusetts totals match the IRS file', () => {
  const r = irs.find((x) => x.state === 'MA' && x.agi_stub === 0 && x.age === 0);
  assert.deepEqual(
    [r.in_returns, r.in_people, r.in_agi_k, r.out_returns, r.out_people, r.out_agi_k, r.stay_returns, r.stay_agi_k, r.within_state_movers],
    [80951, 114350, 7739011, 99229, 145174, 11390822, 2854286, 385105429, 99626]);
});

test('brackets and age groups add up to each state total', () => {
  const keys = ['in_returns', 'out_returns', 'in_people', 'out_people'];
  for (const s of m.STATES) {
    const t = get(s, 0, 0);
    for (const k of keys) {
      const byInc = fl.filter((r) => r.state === s && r.age === 0 && r.agi_stub > 0).reduce((a, r) => a + r[k], 0);
      const byAge = fl.filter((r) => r.state === s && r.agi_stub === 0 && r.age > 0).reduce((a, r) => a + r[k], 0);
      assert.equal(byInc, t[k], `${s} ${k} by income`);
      assert.equal(byAge, t[k], `${s} ${k} by age`);
    }
  }
});

test('rates divide by the group\'s 2023 filers', () => {
  const r = get('MA', 7, 2);   // 26–34, $200K+
  assert.equal(r.base_returns, 42521);
  assert.ok(Math.abs(r.out_rate - 0.069283) < 1e-6);
  assert.ok(Math.abs(r.out_ratio - 2.13176) < 1e-5);
  const t = get('MA', 0, 0);
  assert.equal(t.base_returns, 2854286 + 99626 + 99229);
  assert.equal(t.out_ratio, 1);
});

test('cell shares of the state\'s net change add up to 100%', () => {
  for (const s of m.STATES) {
    const sum = fl.filter((r) => r.state === s && r.age > 0 && r.agi_stub > 0).reduce((a, r) => a + r.net_share_of_state, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${s}: ${sum}`);
  }
});

test('state totals, and the $200K+ share only where it moves with the state', () => {
  assert.deepEqual(totals.map((t) => t.state), m.STATES);
  const ma = totals.find((t) => t.state === 'MA');
  assert.equal(ma.net_returns, -18278);
  assert.equal(ma.net_agi, -3651811000);
  assert.equal(m.FMT.pct0(ma.top_share), '64%');
  const fake = m.stateTotals(fl.map((r) => (r.state === 'MA' && r.agi_stub === 7 && r.age === 0 ? { ...r, net_agi: 1 } : r)));
  assert.equal(fake.find((t) => t.state === 'MA').top_share, null);
});

test('the headline reads from the data', () => {
  const text = m.takeaway(totals).map((p) => (typeof p === 'string' ? p : p[2])).join('');
  assert.equal(text, 'Of these eight states, Florida had the biggest net gain in movers’ income (+$15.84B) and California the biggest net loss (−$15.47B). '
    + 'Massachusetts came out −18,278 returns and −$3.65B in income, and filers making $200K or more account for 64% of that income change.');
});

test('number formats', () => {
  const { usd, cnt, full, pct, pctAxis, times } = m.FMT;
  assert.equal(usd(-3651811000, true), '−$3.65B');
  assert.equal(usd(2e9), '$2B');
  assert.equal(usd(250e6), '$250M');
  assert.equal(usd(4.25e6), '$4.3M');
  assert.equal(usd(5400), '$5K');
  assert.equal(cnt(1234567), '1.23M');
  assert.equal(cnt(-23456, true), '−23.5K');
  assert.equal(cnt(9999), '9,999');
  assert.equal(full(18278, true), '+18,278');
  assert.equal(full(0, true), '0');
  assert.equal(pct(0.0325), '3.25%');
  assert.equal(pctAxis(0.005), '0.5%');
  assert.equal(pctAxis(0.05), '5%');
  assert.equal(times(2.1317), '2.13×');
});

test('URL state: defaults stay out of the address, bad values fall back', () => {
  const d = m.readState('');
  assert.equal(m.writeState(d), '');
  assert.deepEqual(d, { ov: 'agi', ga: '2', gi: '7', inc: 'agi', incSame: '0', age: 'returns', ageSame: '0', st: 'MA', combo: 'returns', heat: 'returns' });
  const s = m.readState('?st=FL&heat=rich&ga=9&ov=bogus&ageSame=1');
  assert.equal(s.st, 'FL');
  assert.equal(s.heat, 'rich');
  assert.equal(s.ga, '2');
  assert.equal(s.ov, 'agi');
  assert.equal(m.writeState(s), '?ageSame=1&st=FL&heat=rich');
  assert.deepEqual(m.readState(m.writeState(s)), s);
});
