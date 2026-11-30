// Pure logic: IRS rows → flows, state totals, the headline finding, number formats and URL state. No DOM.
const STATES = ['MA', 'NH', 'FL', 'NY', 'CA', 'TX', 'IL', 'NC'];
const BRACKETS = ['All incomes', 'Under $10K', '$10K–25K', '$25K–50K', '$50K–75K', '$75K–100K', '$100K–200K', '$200K+'];
const AGES = ['All ages', 'Under 26', '26–34', '35–44', '45–54', '55–64', '65+'];
const B_SHORT = ['All', '<$10K', '$10–25K', '$25–50K', '$50–75K', '$75–100K', '$100–200K', '$200K+'];
const A_SHORT = ['All', '<26', '26–34', '35–44', '45–54', '55–64', '65+'];

// IRS rows as objects, from data.js's column list and row arrays.
function toObjects(columns, rows) {
  return rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])));
}

// 2023 filers in a group: didn't move + moved to another county in the state + moved out.
const baseOf = (r) => r.stay_returns + r.within_state_movers + r.out_returns;
const div = (a, b) => (b ? a / b : 0);

// One row per IRS row, with nets, dollars, rates and the comparisons the page shows.
function flows(irs) {
  const total = {};
  irs.forEach((r) => { if (r.agi_stub === 0 && r.age === 0) total[r.state] = r; });
  return irs.map((r) => {
    const base = baseOf(r);
    const t = total[r.state], tb = t ? baseOf(t) : 0;
    const stOut = t ? div(t.out_returns, tb) : 0, stIn = t ? div(t.in_returns, tb) : 0;
    const stNet = t ? t.in_returns - t.out_returns : 0;
    const net = r.in_returns - r.out_returns;
    const outRate = div(r.out_returns, base);
    return {
      key: `${r.state}-${r.agi_stub}-${r.age}`,
      state: r.state, state_name: r.state_name, agi_stub: r.agi_stub, age: r.age,
      bracket: BRACKETS[r.agi_stub], age_group: AGES[r.age],
      in_returns: r.in_returns, out_returns: r.out_returns, net_returns: net,
      in_people: r.in_people, out_people: r.out_people, net_people: r.in_people - r.out_people,
      in_agi: r.in_agi_k * 1000, out_agi: r.out_agi_k * 1000, net_agi: (r.in_agi_k - r.out_agi_k) * 1000,
      base_returns: base,
      in_rate: div(r.in_returns, base), out_rate: outRate, net_rate: div(net, base),
      state_out_rate: stOut, state_in_rate: stIn,
      out_ratio: div(outRate, stOut),
      net_share_of_state: div(net, stNet),
      avg_out_agi: div(r.out_agi_k * 1000, r.out_returns),
      avg_stay_agi: div(r.stay_agi_k * 1000, r.stay_returns),
      avg_in_agi: div(r.in_agi_k * 1000, r.in_returns),
      out_vs_stay_agi: r.out_returns && r.stay_agi_k ? (r.out_agi_k / r.out_returns) / (r.stay_agi_k / r.stay_returns) : 0,
    };
  });
}

const find = (fl, state, stub, age) => fl.find((r) => r.state === state && r.agi_stub === stub && r.age === age);

// All incomes and ages, one row per state, plus the $200K+ bracket's share of the net income change
// (null where that bracket and the state move in opposite directions).
function stateTotals(fl) {
  return STATES.map((s) => {
    const t = find(fl, s, 0, 0), top = find(fl, s, 7, 0);
    if (!t) return null;
    const sameDir = top && t.net_agi !== 0 && Math.sign(top.net_agi) === Math.sign(t.net_agi);
    return {
      state: s, state_name: t.state_name,
      in_returns: t.in_returns, out_returns: t.out_returns, net_returns: t.net_returns, net_people: t.net_people,
      in_agi: t.in_agi, out_agi: t.out_agi, net_agi: t.net_agi,
      out_rate: t.out_rate, in_rate: t.in_rate,
      top_share: sameDir ? top.net_agi / t.net_agi : null,
    };
  }).filter(Boolean);
}

// Number formats. Minus is a real minus sign.
const sign = (v, signed) => (v < 0 ? '−' : (signed && v > 0 ? '+' : ''));
const commas = (n) => Math.round(n).toLocaleString('en-US');
const usd = (v, signed) => {
  const a = Math.abs(v);
  const s = a >= 1e9 ? (a / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B'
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
const pctAxis = (v) => (Math.abs(v) * 100).toFixed(Math.abs(v) >= 0.01 ? 0 : 1) + '%';
const pct0 = (v) => Math.round(v * 100) + '%';
const times = (v) => v.toFixed(2) + '×';
const FMT = { usd, cnt, full, pct, pctAxis, pct0, times };

// The headline: biggest net income gain and loss, and Massachusetts. Parts are text, or [state, field, text]
// for a number (the page sets those in bold).
function takeaway(totals) {
  if (!totals.length) return [];
  const gain = totals.reduce((a, b) => (b.net_agi > a.net_agi ? b : a));
  const loss = totals.reduce((a, b) => (b.net_agi < a.net_agi ? b : a));
  const ma = totals.find((r) => r.state === 'MA');
  const parts = [
    `Of these eight states, ${gain.state_name} had the biggest net gain in movers’ income (`, [gain.state, 'net_agi', usd(gain.net_agi, true)],
    `) and ${loss.state_name} the biggest net loss (`, [loss.state, 'net_agi', usd(loss.net_agi, true)], '). ',
  ];
  if (ma) {
    parts.push('Massachusetts came out ', ['MA', 'net_returns', full(ma.net_returns, true)], ' returns and ',
      ['MA', 'net_agi', usd(ma.net_agi, true)], ' in income');
    if (ma.top_share != null) {
      parts.push(', and filers making $200K or more account for ', ['MA', 'top_share', pct0(ma.top_share)], ' of that income change.');
    } else parts.push('.');
  }
  return parts;
}

// Page state, all of it in the URL. Each key: [default, allowed values].
const MEASURES = ['returns', 'people', 'agi', 'rate'];
const STATE_SPEC = {
  ov: ['agi', MEASURES],
  ga: ['2', ['0', '1', '2', '3', '4', '5', '6']],
  gi: ['7', ['0', '1', '2', '3', '4', '5', '6', '7']],
  inc: ['agi', MEASURES],
  incSame: ['0', ['0', '1']],
  age: ['returns', MEASURES],
  ageSame: ['0', ['0', '1']],
  st: ['MA', STATES],
  combo: ['returns', ['returns', 'people', 'agi']],
  heat: ['returns', ['returns', 'agi', 'rate', 'out', 'ratio', 'comp', 'rich']],
};

function readState(search) {
  const q = new URLSearchParams(search);
  const s = {};
  for (const [k, [def, ok]] of Object.entries(STATE_SPEC)) s[k] = ok.includes(q.get(k)) ? q.get(k) : def;
  return s;
}

// Only what differs from the defaults, so the plain address stays plain.
function writeState(s) {
  const q = new URLSearchParams();
  for (const [k, [def]] of Object.entries(STATE_SPEC)) if (s[k] != null && s[k] !== def) q.set(k, s[k]);
  const str = q.toString();
  return str ? '?' + str : '';
}

if (typeof module !== 'undefined') {
  module.exports = { STATES, BRACKETS, AGES, B_SHORT, A_SHORT, toObjects, flows, stateTotals, takeaway, FMT, STATE_SPEC, readState, writeState };
}
