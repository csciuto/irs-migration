// Pure logic: IRS rows → lookups, measures, number formats and URL state. No DOM.
const BRACKETS = ['All incomes', 'Under $10K', '$10K–25K', '$25K–50K', '$50K–75K', '$75K–100K', '$100K–200K', '$200K+'];
const AGES = ['All ages', 'Under 26', '26–34', '35–44', '45–54', '55–64', '65+'];
const B_SHORT = ['All', '<$10K', '$10–25K', '$25–50K', '$50–75K', '$75–100K', '$100–200K', '$200K+'];
const A_SHORT = ['All', '<26', '26–34', '35–44', '45–54', '55–64', '65+'];

// IRS rows as objects, from data.js's column list and row arrays.
function toObjects(columns, rows) {
  return rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
}

// Lookup by state, AGI class (0 = all) and age (0 = all), and the states sorted by name.
function indexRows(rows) {
  const map = new Map(rows.map((r) => [`${r.state}|${r.agi_stub}|${r.age}`, r]));
  const names = new Map(rows.map((r) => [r.state, r.state_name]));
  return {
    get: (st, b, a) => map.get(`${st}|${b}|${a}`),
    states: [...names].map(([code, name]) => ({ code, name })).sort((x, y) => x.name.localeCompare(y.name)),
  };
}

// The file counts returns filed in both 2023 and 2024. A state's 2023 count is those that stayed, moved within the
// state, or left; 2024 is the same returns by where they filed in 2024 = 2023 + in − out. AGI is from the 2024
// returns (the 2023 tax year), in thousands in the file.
const MEASURES = {
  people: { base: (r) => r.stay_people + r.within_state_people + r.out_people, in: (r) => r.in_people, out: (r) => r.out_people, unit: 'people' },
  agi: { base: (r) => (r.stay_agi_k + r.within_state_agi_k + r.out_agi_k) * 1000, in: (r) => r.in_agi_k * 1000, out: (r) => r.out_agi_k * 1000, unit: 'income' },
  returns: { base: (r) => r.stay_returns + r.within_state_movers + r.out_returns, in: (r) => r.in_returns, out: (r) => r.out_returns, unit: 'returns' },
};
const at = (m, r, year) => (year === '2024' ? m.base(r) + m.in(r) - m.out(r) : m.base(r));
const net = (m, r) => m.in(r) - m.out(r);
const rate = (m, r) => net(m, r) / m.base(r);

// Average 2024-return income per return of those who left the state, arrived in it, and stayed (including
// those who moved within the state). null where a group has no returns.
function avgIncome(r) {
  const per = (agiK, n) => (n ? (agiK * 1000) / n : null);
  return {
    left: per(r.out_agi_k, r.out_returns),
    arrived: per(r.in_agi_k, r.in_returns),
    stayed: per(r.stay_agi_k + r.within_state_agi_k, r.stay_returns + r.within_state_movers),
  };
}

// The numbers behind one state's treemaps: every age × income cell plus the totals, as plain values.
const TABLE_COLUMNS = [
  ['state', 'State'], ['age', 'Age'], ['band', 'Income band'],
  ['people_2023', 'People, 2023'], ['people_in', 'People moved in'], ['people_out', 'People moved out'], ['people_net', 'People, net'],
  ['returns_2023', 'Returns, 2023'], ['returns_in', 'Returns moved in'], ['returns_out', 'Returns moved out'],
  ['income_2023', 'Income, 2023 ($)'], ['income_in', 'Income moved in ($)'], ['income_out', 'Income moved out ($)'], ['income_net', 'Income, net ($)'],
  ['avg_left', 'Avg income per return, left ($)'], ['avg_arrived', 'Avg income per return, arrived ($)'], ['avg_stayed', 'Avg income per return, stayed ($)'],
];
function tableRows(idx, st) {
  const out = [];
  for (let a = 0; a < 7; a++) {
    for (let b = 0; b < 8; b++) {
      const r = idx.get(st, b, a), P = MEASURES.people, R = MEASURES.returns, A = MEASURES.agi, avg = avgIncome(r);
      const whole = (v) => (v == null ? null : Math.round(v));
      out.push({
        state: r.state_name, age: AGES[a], band: BRACKETS[b],
        people_2023: P.base(r), people_in: P.in(r), people_out: P.out(r), people_net: net(P, r),
        returns_2023: R.base(r), returns_in: R.in(r), returns_out: R.out(r),
        income_2023: A.base(r), income_in: A.in(r), income_out: A.out(r), income_net: net(A, r),
        avg_left: whole(avg.left), avg_arrived: whole(avg.arrived), avg_stayed: whole(avg.stayed),
      });
    }
  }
  return out;
}
function toCSV(rows) {
  const cell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  return [TABLE_COLUMNS.map(([, h]) => cell(h)).join(','), ...rows.map((r) => TABLE_COLUMNS.map(([k]) => cell(r[k])).join(','))].join('\n') + '\n';
}

// Color scale for the change view: the 90th percentile of |change| among the boxes shown, capped at 6%,
// so a few extreme small boxes don't wash out the rest.
function scaleMax(m, rows) {
  const v = rows.map((r) => Math.abs(rate(m, r))).sort((a, b) => a - b);
  if (!v.length) return 0.01;
  const q = v[Math.min(v.length - 1, Math.floor(0.9 * (v.length - 1)))];
  return Math.min(0.06, q || 0.01);
}

// Number formats. Minus is a real minus sign.
const sign = (v, signed) => (v < 0 ? '−' : (signed && v > 0 ? '+' : ''));
const commas = (n) => Math.round(n).toLocaleString('en-US');
const trim = (s) => s.replace(/\.?0+$/, '');
const usd = (v, signed) => {
  const a = Math.abs(v);
  const s = a >= 1e12 ? trim((a / 1e12).toFixed(2)) + 'T'
    : a >= 1e9 ? trim((a / 1e9).toFixed(2)) + 'B'
    : a >= 1e8 ? Math.round(a / 1e6) + 'M'
    : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M'
    : a >= 1e3 ? Math.round(a / 1e3) + 'K' : String(Math.round(a));
  return sign(v, signed) + '$' + s;
};
const cnt = (v, signed) => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? (a / 1e3).toFixed(1) + 'K' : commas(a);
  return sign(v, signed) + s;
};
const full = (v, signed) => sign(v, signed) + commas(Math.abs(v));
const pct = (v, signed) => sign(v, signed) + (Math.abs(v) * 100).toFixed(2) + '%';
const pct0 = (v) => Math.round(v * 100) + '%';
// for box labels: one decimal from 1% up, two below it so small changes don't round to zero
const pctBox = (v, signed) => sign(v, signed) + (Math.abs(v) * 100).toFixed(Math.abs(v) >= 0.00995 ? 1 : 2) + '%';
const FMT = { usd, cnt, full, pct, pct0, pctBox };

// Page state, all of it in the URL: ?s=MA,FL&view=change&size=agi&nest=inc&zoom=7
const DEFAULT_STATES = ['MA', 'FL'];
const VIEWS = ['2023', '2024', 'change'];
const SIZES = ['people', 'agi'];
const NESTS = ['age', 'inc'];
const outerCount = (nest) => (nest === 'age' ? 6 : 7);

function readState(search, codes) {
  const q = new URLSearchParams(search);
  const pick = (k, ok, def) => (ok.includes(q.get(k)) ? q.get(k) : def);
  const list = [...new Set((q.get('s') || '').toUpperCase().split(',').filter((c) => codes.includes(c)))];
  const s = {
    // ?s= (empty) means every state was removed; no s at all means the default pair
    list: list.length || q.get('s') === '' ? list : DEFAULT_STATES.filter((c) => codes.includes(c)),
    view: pick('view', VIEWS, '2023'),
    size: pick('size', SIZES, 'people'),
    nest: pick('nest', NESTS, 'age'),
    zoom: null,
  };
  const z = Number(q.get('zoom'));
  if (Number.isInteger(z) && z >= 1 && z <= outerCount(s.nest)) s.zoom = z;
  return s;
}

// Only what differs from the defaults, so the plain address stays plain.
function writeState(s) {
  const q = new URLSearchParams();
  if (s.list.join(',') !== DEFAULT_STATES.join(',')) q.set('s', s.list.join(','));
  if (s.view !== '2023') q.set('view', s.view);
  if (s.size !== 'people') q.set('size', s.size);
  if (s.nest !== 'age') q.set('nest', s.nest);
  if (s.zoom != null) q.set('zoom', String(s.zoom));
  const str = q.toString().replace(/%2C/g, ',').replace(/^s=$/, 's=');
  return str ? '?' + str : '';
}

if (typeof module !== 'undefined') {
  module.exports = { BRACKETS, AGES, B_SHORT, A_SHORT, toObjects, indexRows, MEASURES, at, net, rate, avgIncome, TABLE_COLUMNS, tableRows, toCSV, scaleMax, FMT, DEFAULT_STATES, readState, writeState };
}
