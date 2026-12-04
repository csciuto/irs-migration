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

// Each IRS file counts returns filed in two straight years (matched by taxpayer ID); data.js keeps, per file and
// named by its first year Y: the size in Y (stayed + moved within the state + moved out), moves in and moves out.
// AGI is from the second-year returns (tax year Y), in thousands in the file.
// A year's size comes from the file that starts that year; 2024 is the 2023 file's second year (2023 + in − out).
// Changes are one file each: the same returns, sorted the same way, so end = start + in − out exactly. Files
// aren't added up: each counts a different set of returns, sorted by that year's age and income.
const col = (r, k, y) => r[`${k}_${y}`];
const measure = (key, mult, unit) => ({
  base: (r, y = 2023) => col(r, 'base_' + key, y) * mult,
  in: (r, y = 2023) => col(r, 'in_' + key, y) * mult,
  out: (r, y = 2023) => col(r, 'out_' + key, y) * mult,
  unit,
});
const MEASURES = { people: measure('people', 1, 'people'), agi: measure('agi_k', 1000, 'income'), returns: measure('returns', 1, 'returns') };

// What can be shown: six years, and the change from moves in each of the five files.
const YEARS = ['2019', '2020', '2021', '2022', '2023', '2024'];
const PERIODS = Object.fromEntries([2019, 2020, 2021, 2022, 2023].map((y) => [`${y}-${y + 1}`, [y, y + 1]]));
const isChange = (view) => view in PERIODS;
// Trend: every year's change side by side, one line per group (each point is still one file)
const TREND = 'trend';
// the period a view's change refers to: its own, or for a year, the one that starts (2024: ends) there; Trend: the latest
const periodOf = (view) => PERIODS[view] || (view === '2024' || view === TREND ? [2023, 2024] : [Number(view), Number(view) + 1]);
const yearOf = (view) => (view === TREND ? '2023' : String(isChange(view) ? PERIODS[view][0] : view));

const at = (m, r, year) => (Number(year) === 2024 ? after(m, r, [2023, 2024]) : m.base(r, Number(year)));
// a period's file: [2019, 2020] is the 2019–20 file
const movedIn = (m, r, p = [2023, 2024]) => m.in(r, p[0]);
const movedOut = (m, r, p = [2023, 2024]) => m.out(r, p[0]);
const net = (m, r, p = [2023, 2024]) => movedIn(m, r, p) - movedOut(m, r, p);
const rate = (m, r, p = [2023, 2024]) => (m.base(r, p[0]) ? net(m, r, p) / m.base(r, p[0]) : NaN);
// The IRS shows 0 for any count under 10 returns and adds those returns to another income band in the same age
// group and state. So a 0 here means "fewer than 10", and a net built on one is approximate.
const hidden = (r, p = [2023, 2024]) => {
  const R = MEASURES.returns, y = p[0];
  return { in: R.in(r, y) === 0, out: R.out(r, y) === 0, base: R.base(r, y) === 0 };
};
// the same returns at the end of the period: start + in − out (not the next file's start, which is other returns)
const after = (m, r, p = [2023, 2024]) => m.base(r, p[0]) + net(m, r, p);
// a group's change in each year, as a share of that year's group
const series = (m, r) => Object.values(PERIODS).map((p) => rate(m, r, p));

// Average income per return of those who left the state, arrived in it, and stayed (including those who moved
// within the state), in a period's file. null where a group has no returns.
function avgIncome(r, p = [2023, 2024]) {
  const A = MEASURES.agi, R = MEASURES.returns, y = p[0];
  const per = (agi, n) => (n ? agi / n : null);
  return {
    left: per(A.out(r, y), R.out(r, y)),
    arrived: per(A.in(r, y), R.in(r, y)),
    stayed: per(A.base(r, y) - A.out(r, y), R.base(r, y) - R.out(r, y)),
  };
}

// The numbers behind one state's treemaps for a period: every age × income cell plus the totals, as plain values.
function tableColumns(p) {
  if (!p) {
    // every year in one file: a Years column, and headers without years
    return tableColumns([2023, 2024]).map(([k, h]) => [k, h.replace(/, 2023–2024/, '').replace(/, 2023/, ', first year')])
      .flatMap((c) => (c[0] === 'state' ? [c, ['period', 'Years']] : [c]));
  }
  const [y0, y1] = p, span = `${y0}–${y1}`;
  return [
    ['state', 'State'], ['age', 'Age'], ['band', 'Income band'],
    ['people_start', `People, ${y0}`], ['people_in', `People moved in, ${span}`], ['people_out', `People moved out, ${span}`], ['people_net', `People, net, ${span}`],
    ['returns_start', `Returns, ${y0}`], ['returns_in', `Returns moved in, ${span}`], ['returns_out', `Returns moved out, ${span}`],
    ['income_start', `Income, ${y0} ($)`], ['income_in', `Income moved in, ${span} ($)`], ['income_out', `Income moved out, ${span} ($)`], ['income_net', `Income, net, ${span} ($)`],
    ['avg_left', `Avg income per return, left, ${span} ($)`], ['avg_arrived', `Avg income per return, arrived, ${span} ($)`], ['avg_stayed', `Avg income per return, stayed, ${span} ($)`],
  ];
}
function tableRows(idx, st, p = [2023, 2024]) {
  const out = [];
  for (let a = 0; a < 7; a++) {
    for (let b = 0; b < 8; b++) {
      const r = idx.get(st, b, a), P = MEASURES.people, R = MEASURES.returns, A = MEASURES.agi, avg = avgIncome(r, p);
      const whole = (v) => (v == null ? null : Math.round(v));
      out.push({
        state: r.state_name, period: `${p[0]}–${p[1]}`, age: AGES[a], band: BRACKETS[b],
        people_start: P.base(r, p[0]), people_in: movedIn(P, r, p), people_out: movedOut(P, r, p), people_net: net(P, r, p),
        returns_start: R.base(r, p[0]), returns_in: movedIn(R, r, p), returns_out: movedOut(R, r, p),
        income_start: A.base(r, p[0]), income_in: movedIn(A, r, p), income_out: movedOut(A, r, p), income_net: net(A, r, p),
        avg_left: whole(avg.left), avg_arrived: whole(avg.arrived), avg_stayed: whole(avg.stayed),
      });
    }
  }
  return out;
}
// p = null: rows from every year, with a Years column
function toCSV(rows, p = [2023, 2024]) {
  const TABLE_COLUMNS = tableColumns(p);
  const cell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  return [TABLE_COLUMNS.map(([, h]) => cell(h)).join(','), ...rows.map((r) => TABLE_COLUMNS.map(([k]) => cell(r[k])).join(','))].join('\n') + '\n';
}

// Color scale for the change view: the 90th percentile of |change| among the boxes shown, capped at 6%,
// so a few extreme small boxes don't wash out the rest.
function scaleMax(m, rows, p = [2023, 2024]) {
  const v = rows.map((r) => Math.abs(rate(m, r, p))).filter(Number.isFinite).sort((a, b) => a - b);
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
const pct = (v, signed) => (!Number.isFinite(v) ? '—' : sign(v, signed) + (Math.abs(v) * 100).toFixed(2) + '%');
const pct0 = (v) => Math.round(v * 100) + '%';
// for box labels: one decimal from 1% up, two below it so small changes don't round to zero
const pctBox = (v, signed) => (!Number.isFinite(v) ? '—' : sign(v, signed) + (Math.abs(v) * 100).toFixed(Math.abs(v) >= 0.00995 ? 1 : 2) + '%');
const FMT = { usd, cnt, full, pct, pct0, pctBox };

// Page state, all of it in the URL: ?s=MA,FL&view=2020-2021&size=agi&nest=inc&zoom=7
const DEFAULT_STATES = ['MA', 'FL'];
const VIEWS = [...YEARS, ...Object.keys(PERIODS), TREND];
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
    view: q.get('view') === 'change' ? '2023-2024' : pick('view', VIEWS, '2023'),   // 'change' from older links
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
  module.exports = { BRACKETS, AGES, B_SHORT, A_SHORT, toObjects, indexRows, MEASURES, YEARS, PERIODS, isChange, TREND, series, hidden, periodOf, yearOf, at, after, movedIn, movedOut, net, rate, avgIncome, tableColumns, tableRows, toCSV, scaleMax, FMT, DEFAULT_STATES, readState, writeState };
}
