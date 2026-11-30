// Draws the page from data.js with d3, and keeps the controls in the URL. Logic lives in migration.js.
(function () {
  const F = FMT;
  const ROWS = flows(toObjects(IRS_COLUMNS, IRS_ROWS));
  const TOTALS = stateTotals(ROWS);
  const NAME = Object.fromEntries(TOTALS.map((t) => [t.state, t.state_name]));
  const S = readState(location.search);

  const M = {
    returns: { in: 'in_returns', out: 'out_returns', net: 'net_returns', name: 'Returns', f: F.cnt, t: F.full },
    people: { in: 'in_people', out: 'out_people', net: 'net_people', name: 'People', f: F.cnt, t: F.full },
    agi: { in: 'in_agi', out: 'out_agi', net: 'net_agi', name: 'Income (AGI)', f: F.usd, t: F.usd },
    rate: { in: 'in_rate', out: 'out_rate', net: 'net_rate', name: '% of group', f: F.pctAxis, t: F.pct },
  };
  const H = {
    returns: { v: (r) => r.net_returns, f: (v) => F.full(v, true), center: 0, color: (r, v) => (v >= 0 ? 'in' : 'out'), legend: 'net', name: 'Net returns' },
    agi: { v: (r) => r.net_agi, f: (v) => F.usd(v, true), center: 0, color: (r, v) => (v >= 0 ? 'in' : 'out'), legend: 'net', name: 'Net income' },
    rate: { v: (r) => r.net_rate, f: (v) => F.pct(v, true), center: 0, color: (r, v) => (v >= 0 ? 'in' : 'out'), legend: 'net', name: 'Net as % of group' },
    out: { v: (r) => r.out_rate, f: (v) => F.pct(v), center: 0, color: () => 'out', legend: 'out', name: 'Left as % of group' },
    ratio: { v: (r) => r.out_ratio, f: F.times, center: 1, color: (r, v) => (v >= 1 ? 'out' : 'in'), legend: 'ratio', name: 'Departure rate vs. state average' },
    rich: { v: (r) => r.out_vs_stay_agi, f: F.times, center: 1, color: (r, v) => (v >= 1 ? 'out' : 'in'), legend: 'rich', name: 'Average income of leavers vs. stayers' },
    comp: { v: (r) => r.net_share_of_state, f: (v) => F.pct(v), center: 0, color: (r) => (r.net_returns >= 0 ? 'in' : 'out'), legend: 'comp', name: 'Share of state net change' },
  };
  const row = (st, stub, age) => ROWS.find((r) => r.state === st && r.agi_stub === stub && r.age === age);
  const $ = (q) => document.querySelector(q);

  // ---- chart helpers ----
  function tipper(el) {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    el.appendChild(tip);
    return {
      show(ev, title, lines) {
        const b = document.createElement('b');
        b.textContent = title;
        tip.replaceChildren(b, ...lines.map(([k, v]) => {
          const div = document.createElement('div');
          const s = document.createElement('span');
          s.className = 'k';
          s.textContent = k + ': ';
          div.append(s, document.createTextNode(v));
          return div;
        }));
        tip.hidden = false;
        const [px, py] = d3.pointer(ev, el);
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        let left = px + 14;
        if (left + tw > el.clientWidth) left = Math.max(0, px - tw - 14);
        let top = py - th - 10;
        if (top < 0) top = py + 16;
        tip.style.left = left + 'px';
        tip.style.top = top + 'px';
      },
      hide() { tip.hidden = true; },
    };
  }

  function measure(svg, labels) {
    const g = svg.append('g');
    let w = 0;
    labels.forEach((t) => { w = Math.max(w, g.append('text').text(t).node().getComputedTextLength()); });
    g.remove();
    return w;
  }

  function xLabels(svg, x, labels, ly, rot) {
    const g = svg.append('g');
    labels.forEach((lab) => {
      const cx = x(lab) + x.bandwidth() / 2;
      const t = g.append('text').text(lab);
      if (rot) t.attr('transform', `translate(${cx},${ly - 4}) rotate(-35)`).attr('text-anchor', 'end');
      else t.attr('x', cx).attr('y', ly).attr('text-anchor', 'middle');
    });
  }

  function axisY(g, y, ticks, ML, x2, f) {
    g.selectAll('line.gl').data(ticks).join('line').attr('class', 'gl')
      .attr('x1', ML).attr('x2', x2).attr('y1', (t) => y(t)).attr('y2', (t) => y(t))
      .style('stroke', (t) => (t === 0 ? 'var(--axis)' : 'var(--grid)'))
      .style('stroke-width', (t) => (t === 0 ? 1.25 : 1));
    g.selectAll('text.tick').data(ticks).join('text').attr('class', 'tick')
      .attr('x', ML - 6).attr('y', (t) => y(t)).attr('dy', '0.32em').attr('text-anchor', 'end')
      .text((t) => f(Math.abs(t)));
  }

  const diamond = (bw) => d3.symbol(d3.symbolDiamond, Math.max(24, Math.min(64, bw * 1.3)))();

  // Bars: moves in above zero, moves out below, net as a diamond.
  function diverge(el, items, o) {
    el.replaceChildren();
    const m = o.m;
    const W = Math.max(240, el.clientWidth), Ht = o.height;
    const maxIn = o.max ? o.max[0] : d3.max(items, (d) => Math.max(d.in, o.refs ? d.refIn : 0)) || 0;
    const maxOut = o.max ? o.max[1] : d3.max(items, (d) => Math.max(d.out, o.refs ? d.refOut : 0)) || 0;
    const y = d3.scaleLinear().domain([-(maxOut || 1e-9), maxIn || 1e-9]).nice(4);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Ht).attr('role', 'img').attr('aria-label', o.aria);
    const ticks = y.ticks(4);
    const ML = measure(svg, ticks.map((t) => m.f(Math.abs(t)))) + 12, MR = 6;
    const x = d3.scaleBand().domain(items.map((d) => d.label)).range([ML, W - MR]).paddingInner(0.3).paddingOuter(0.15);
    const lw = measure(svg, items.map((d) => d.label));
    const rot = lw > x.step() - 6;
    const vals = !!o.values;
    const MT = vals ? 18 : 8;
    const MB = (rot ? lw * 0.62 + 14 : 20) + (vals ? 16 : 0);
    y.range([Ht - MB, MT]);
    const g = svg.append('g');
    axisY(g, y, ticks, ML, W - MR, m.f);
    const bw = x.bandwidth();
    const col = g.selectAll('g.col').data(items).join('g').attr('class', 'col').attr('transform', (d) => `translate(${x(d.label)},0)`);
    col.append('rect').attr('width', bw).attr('y', (d) => y(d.in)).attr('height', (d) => Math.max(0, y(0) - y(d.in))).style('fill', 'var(--in)');
    col.append('rect').attr('width', bw).attr('y', y(0)).attr('height', (d) => Math.max(0, y(-d.out) - y(0))).style('fill', 'var(--out)');
    col.append('path').attr('d', diamond(bw)).attr('transform', (d) => `translate(${bw / 2},${y(d.net)})`)
      .style('fill', 'var(--fg)').style('stroke', 'var(--panel)').style('stroke-width', 1.5);
    if (o.refs) {
      [(d) => y(d.refIn), (d) => y(-d.refOut)].forEach((fy) => {
        col.append('line').attr('x1', -4).attr('x2', bw + 4).attr('y1', fy).attr('y2', fy)
          .style('stroke', 'var(--fg)').style('stroke-width', 2).style('stroke-dasharray', '4 3');
      });
    }
    if (vals) {
      const vf = o.vf || m.f;
      col.append('text').attr('class', 'val').attr('x', bw / 2).attr('y', (d) => y(d.in) - 5).attr('text-anchor', 'middle').text((d) => vf(d.in));
      col.append('text').attr('class', 'val').attr('x', bw / 2).attr('y', (d) => y(-d.out) + 13).attr('text-anchor', 'middle').text((d) => vf(d.out));
    }
    xLabels(svg, x, items.map((d) => d.label), Ht - MB + (vals ? 16 : 0) + 14, rot);
    const tip = tipper(el);
    const pad = (x.step() - bw) / 2;
    col.append('rect').attr('class', 'hit').attr('x', -pad).attr('width', x.step()).attr('y', MT).attr('height', Ht - MB - MT).style('fill', 'transparent')
      .on('pointermove pointerdown', (ev, d) => tip.show(ev, d.full, [['Moved in', m.t(d.in)], ['Moved out', m.t(d.out)], ['Net', m.t(d.net, true)]].concat(d.extra || [])))
      .on('pointerleave', () => tip.hide());
  }

  // One state's age groups, each stacked by income bracket: in above, out below.
  const opacity = (s) => 0.22 + 0.78 * (s - 1) / 6;
  function stack(el, rows, m, o) {
    el.replaceChildren();
    const ages = [1, 2, 3, 4, 5, 6], stubs = [1, 2, 3, 4, 5, 6, 7];
    const cell = (a, s) => rows.find((r) => r.age === a && r.agi_stub === s);
    const sumOf = (a, k) => d3.sum(stubs, (s) => (cell(a, s) ? cell(a, s)[k] : 0));
    const W = Math.max(240, el.clientWidth), Ht = o.height;
    const maxIn = d3.max(ages, (a) => sumOf(a, m.in)) || 1e-9, maxOut = d3.max(ages, (a) => sumOf(a, m.out)) || 1e-9;
    const y = d3.scaleLinear().domain([-maxOut, maxIn]).nice(4);
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', Ht).attr('role', 'img').attr('aria-label', o.aria);
    const ticks = y.ticks(4);
    const ML = measure(svg, ticks.map((t) => m.f(Math.abs(t)))) + 12, MR = 6, MT = 8, MB = 22;
    y.range([Ht - MB, MT]);
    const labels = ages.map((a) => A_SHORT[a]);
    const x = d3.scaleBand().domain(labels).range([ML, W - MR]).paddingInner(0.3).paddingOuter(0.15);
    const g = svg.append('g');
    axisY(g, y, ticks, ML, W - MR, m.f);
    const bw = x.bandwidth();
    const tip = tipper(el);
    ages.forEach((a) => {
      const gx = g.append('g').attr('transform', `translate(${x(A_SHORT[a])},0)`);
      let up = 0, down = 0;
      stubs.forEach((s) => {
        const r = cell(a, s);
        if (!r) return;
        const vin = r[m.in], vout = r[m.out];
        const show = (ev) => tip.show(ev, `${r.age_group} · ${r.bracket}`, [['Moved in', m.t(vin)], ['Moved out', m.t(vout)], ['Net', m.t(r[m.net], true)]]);
        gx.append('rect').attr('width', bw).attr('y', y(up + vin)).attr('height', Math.max(0, y(up) - y(up + vin)))
          .style('fill', 'var(--in)').style('fill-opacity', opacity(s)).style('stroke', 'var(--panel)').style('stroke-width', 0.5)
          .on('pointermove pointerdown', show).on('pointerleave', () => tip.hide());
        gx.append('rect').attr('width', bw).attr('y', y(-down)).attr('height', Math.max(0, y(-(down + vout)) - y(-down)))
          .style('fill', 'var(--out)').style('fill-opacity', opacity(s)).style('stroke', 'var(--panel)').style('stroke-width', 0.5)
          .on('pointermove pointerdown', show).on('pointerleave', () => tip.hide());
        up += vin; down += vout;
      });
      const t = rows.find((r) => r.age === a && r.agi_stub === 0);
      if (t) {
        gx.append('path').attr('d', diamond(bw)).attr('transform', `translate(${bw / 2},${y(t[m.net])})`)
          .style('fill', 'var(--fg)').style('stroke', 'var(--panel)').style('stroke-width', 1.5)
          .on('pointermove pointerdown', (ev) => tip.show(ev, `${t.age_group} · all incomes`, [['Moved in', m.t(t[m.in])], ['Moved out', m.t(t[m.out])], ['Net', m.t(t[m.net], true)]]))
          .on('pointerleave', () => tip.hide());
      }
    });
    xLabels(svg, x, labels, Ht - MB + 14, false);
  }

  // One value for each age × income cell.
  function heat(el, rows, m, o) {
    el.replaceChildren();
    const ages = [1, 2, 3, 4, 5, 6], stubs = [1, 2, 3, 4, 5, 6, 7];
    const W = Math.max(240, el.clientWidth);
    const svg = d3.select(el).append('svg').attr('width', W).attr('role', 'img').attr('aria-label', o.aria);
    const rowLab = ages.map((a) => A_SHORT[a]), colLab = stubs.map((s) => B_SHORT[s]);
    const ML = measure(svg, rowLab) + 10, MR = 4, MT = 4;
    const x = d3.scaleBand().domain(colLab).range([ML, W - MR]).padding(0.06);
    const lw = measure(svg, colLab);
    const rot = lw > x.step() - 6;
    const ch = 34;
    const yb = d3.scaleBand().domain(rowLab).range([MT, MT + ch * ages.length]).padding(0.06);
    const MB = rot ? lw * 0.62 + 14 : 20;
    svg.attr('height', MT + ch * ages.length + MB);
    const cells = rows.filter((r) => r.age > 0 && r.agi_stub > 0);
    const dev = (r) => Math.abs(m.v(r) - m.center);
    const vmax = d3.max(cells, dev) || 1;
    const tip = tipper(el);
    const g = svg.append('g');
    cells.forEach((r) => {
      const v = m.v(r);
      const cx = x(B_SHORT[r.agi_stub]), cy = yb(A_SHORT[r.age]);
      const show = (ev) => tip.show(ev, `${r.state} · ${r.age_group} · ${r.bracket}`, [
        ['Returns in / out', F.full(r.in_returns) + ' / ' + F.full(r.out_returns)], ['Net returns', F.full(r.net_returns, true)],
        ['Net income', F.usd(r.net_agi, true)], ['Group’s 2023 filers', F.full(r.base_returns)],
        ['Left, % of group', F.pct(r.out_rate)], ['Net, % of group', F.pct(r.net_rate, true)],
        ['Leaves vs. state average', F.times(r.out_ratio)], ['% of state’s net change', F.pct(r.net_share_of_state)],
        ['Avg income: left / stayed / arrived', F.usd(r.avg_out_agi) + ' / ' + F.usd(r.avg_stay_agi) + ' / ' + F.usd(r.avg_in_agi)]]);
      g.append('rect').attr('x', cx).attr('y', cy).attr('width', x.bandwidth()).attr('height', yb.bandwidth()).attr('rx', 2)
        .style('fill', m.color(r, v) === 'in' ? 'var(--in)' : 'var(--out)').style('fill-opacity', 0.07 + 0.83 * dev(r) / vmax)
        .on('pointermove pointerdown', show).on('pointerleave', () => tip.hide());
      if (x.bandwidth() >= 40) {
        g.append('text').attr('class', 'val').attr('x', cx + x.bandwidth() / 2).attr('y', cy + yb.bandwidth() / 2).attr('dy', '0.32em')
          .attr('text-anchor', 'middle').style('pointer-events', 'none').style('font-size', x.bandwidth() < 54 ? '10px' : '11px')
          .text(m.f(v));
      }
    });
    rowLab.forEach((lab) => svg.append('text').attr('x', ML - 6).attr('y', yb(lab) + yb.bandwidth() / 2).attr('dy', '0.32em').attr('text-anchor', 'end').text(lab));
    xLabels(svg, x, colLab, MT + ch * ages.length + 14, rot);
  }

  function fillRow(tbody, cells, hl) {
    const tr = document.createElement('tr');
    if (hl) tr.className = 'hl';
    cells.forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
    tbody.appendChild(tr);
  }

  // ---- drawings ----
  const draw = {
    take() {
      const el = $('#takeaway');
      el.replaceChildren(...takeaway(TOTALS).map((p) => {
        if (typeof p === 'string') return document.createTextNode(p);
        const b = document.createElement('b');
        b.dataset.state = p[0];
        b.dataset.field = p[1];
        b.textContent = p[2];
        return b;
      }));
    },
    tbl() {
      const tb = $('#state-table tbody');
      tb.replaceChildren();
      TOTALS.forEach((r) => fillRow(tb, [r.state_name, F.full(r.in_returns), F.full(r.out_returns), F.full(r.net_returns, true),
        F.full(r.net_people, true), F.usd(r.net_agi, true), F.pct(r.out_rate), F.pct(r.in_rate),
        r.top_share == null ? '—' : F.pct0(r.top_share)], r.state === 'MA'));
    },
    ov() {
      const m = M[S.ov];
      const items = STATES.map((s) => {
        const r = row(s, 0, 0);
        return r && { label: s, full: r.state_name, in: r[m.in], out: r[m.out], net: r[m.net],
          extra: S.ov === 'returns' ? [] : [['Returns in / out', F.full(r.in_returns) + ' / ' + F.full(r.out_returns)]] };
      }).filter(Boolean);
      diverge($('[data-draw="ov"]'), items, { m, height: 300, values: true, aria: m.name + ' moving into each state (up) and out of it (down), 2023 to 2024' });
    },
    grp() {
      const a = Number(S.ga), s = Number(S.gi);
      const items = STATES.map((st) => {
        const r = row(st, s, a);
        return r && { label: st, full: r.state_name + ' · ' + r.age_group + ' · ' + r.bracket,
          in: r.in_rate, out: r.out_rate, net: r.net_rate, refIn: r.state_in_rate, refOut: r.state_out_rate,
          extra: [['Group’s 2023 filers', F.full(r.base_returns)], ['Left, all filers in state', F.pct(r.state_out_rate)], ['Leaves vs. state average', F.times(r.out_ratio)]] };
      }).filter(Boolean);
      diverge($('[data-draw="grp"]'), items, { m: M.rate, vf: (v) => (v * 100).toFixed(1) + '%', height: 300, values: true, refs: true,
        aria: 'Share of one age and income group arriving in and leaving each state, against the state average' });
      const tb = $('#group-table tbody');
      tb.replaceChildren();
      STATES.map((st) => row(st, s, a)).filter(Boolean).forEach((r) => fillRow(tb, [r.state_name, F.full(r.base_returns), F.pct(r.out_rate),
        F.pct(r.in_rate), F.pct(r.net_rate, true), F.pct(r.state_out_rate), F.times(r.out_ratio)], r.state === 'MA'));
    },
    panels(kind) {
      const key = kind;   // 'inc' or 'age'
      const m = M[S[key]];
      const pick = (r) => (kind === 'inc' ? r.age === 0 && r.agi_stub > 0 : r.agi_stub === 0 && r.age > 0);
      let max = null;
      if (S[key + 'Same'] === '1') {
        const all = ROWS.filter(pick);
        max = [d3.max(all, (r) => r[m.in]), d3.max(all, (r) => r[m.out])];
      }
      document.querySelectorAll(`[data-panels="${kind}"] .chart`).forEach((el) => {
        const st = el.dataset.state;
        const mine = ROWS.filter((r) => r.state === st && pick(r)).sort((a, b) => (kind === 'inc' ? a.agi_stub - b.agi_stub : a.age - b.age));
        const items = mine.map((r) => ({
          label: kind === 'inc' ? B_SHORT[r.agi_stub] : A_SHORT[r.age],
          full: r.state_name + ' · ' + (kind === 'inc' ? r.bracket : r.age_group),
          in: r[m.in], out: r[m.out], net: r[m.net],
          extra: S[key] === 'returns' ? [] : [['Returns in / out', F.full(r.in_returns) + ' / ' + F.full(r.out_returns)]],
        }));
        diverge(el, items, { m, height: 230, max, aria: m.name + ' moving in and out of ' + NAME[st] + ' by ' + (kind === 'inc' ? 'income bracket' : 'age group') });
      });
    },
    inc() { draw.panels('inc'); },
    age() { draw.panels('age'); },
    combo() {
      const m = M[S.combo];
      stack($('[data-draw="combo"]'), ROWS.filter((r) => r.state === S.st), m, { height: 320, aria: m.name + ' moving in and out of ' + NAME[S.st] + ' by age group, stacked by income bracket' });
    },
    heat() {
      const m = H[S.heat];
      document.querySelectorAll('[data-heat-legend]').forEach((lg) => { lg.hidden = lg.dataset.heatLegend !== m.legend; });
      heat($('[data-draw="heat"]'), ROWS.filter((r) => r.state === S.st), m, { aria: m.name + ' for ' + NAME[S.st] + ' by age group and income bracket' });
    },
  };
  const CHARTS = ['ov', 'grp', 'inc', 'age', 'combo', 'heat'];
  // which drawings each URL key affects
  const AFFECTS = { ov: ['ov'], ga: ['grp'], gi: ['grp'], inc: ['inc'], incSame: ['inc'], age: ['age'], ageSame: ['age'], st: ['combo', 'heat'], combo: ['combo'], heat: ['heat'] };

  function set(key, value) {
    S[key] = value;
    history.replaceState(null, '', location.pathname + writeState(S) + location.hash);
    syncControls();
    AFFECTS[key].forEach((d) => draw[d]());
  }

  function syncControls() {
    document.querySelectorAll('.seg[data-ctl]').forEach((grp) => {
      grp.querySelectorAll('button[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S[grp.dataset.ctl])));
    });
    $('#grp-age').value = S.ga;
    $('#grp-inc').value = S.gi;
    $('#combo-state').value = S.st;
    document.querySelectorAll('input[data-same]').forEach((box) => { box.checked = S[box.dataset.same] === '1'; });
    document.querySelectorAll('h2.pick select').forEach(fitSelect);
  }

  // A heading dropdown reads as part of the sentence: as wide as its chosen option, not its longest one.
  function fitSelect(sel) {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:inherit';
    probe.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
    sel.parentNode.appendChild(probe);
    const cs = getComputedStyle(sel);
    sel.style.width = Math.ceil(probe.getBoundingClientRect().width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 1) + 'px';
    probe.remove();
  }

  // Hints on measure buttons and table headers: hover, keyboard focus, or a tap (phones can't hover).
  function hints() {
    const hint = document.createElement('div');
    hint.className = 'tip hint';
    hint.id = 'hint';
    hint.setAttribute('role', 'tooltip');
    hint.hidden = true;
    document.body.appendChild(hint);
    let owner = null, timer;
    const show = (el, ms) => {
      clearTimeout(timer);
      if (owner && owner !== el) owner.removeAttribute('aria-describedby');
      owner = el;
      hint.textContent = el.dataset.tip;
      hint.hidden = false;
      el.setAttribute('aria-describedby', 'hint');
      const r = el.getBoundingClientRect();
      const w = hint.offsetWidth;
      const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), document.documentElement.clientWidth - w - 8);
      hint.style.left = left + window.scrollX + 'px';
      hint.style.top = r.bottom + window.scrollY + 6 + 'px';
      if (ms) timer = setTimeout(hide, ms);
    };
    const hide = () => {
      clearTimeout(timer);
      hint.hidden = true;
      if (owner) owner.removeAttribute('aria-describedby');
      owner = null;
    };
    document.querySelectorAll('[data-tip]').forEach((el) => {
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(el); });
      el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
      el.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') show(el, 4000); });
      el.addEventListener('focus', () => { if (el.matches(':focus-visible')) show(el); });
      el.addEventListener('blur', hide);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    window.addEventListener('scroll', () => { if (owner && !owner.matches(':focus')) hide(); }, { passive: true });
  }

  // ---- build ----
  function build() {
    hints();
    ['inc', 'age'].forEach((kind) => {
      const grid = $(`[data-panels="${kind}"]`);
      STATES.forEach((st) => {
        const p = document.createElement('div');
        p.className = 'panel';
        p.id = `${kind === 'inc' ? 'income' : 'age'}-${st}`;
        const h = document.createElement('h3');
        h.textContent = NAME[st];
        const c = document.createElement('div');
        c.className = 'chart';
        c.dataset.state = st;
        p.append(h, c);
        grid.appendChild(p);
      });
    });
    const sel = $('#combo-state');
    STATES.forEach((st) => sel.add(new Option(NAME[st], st)));
    document.querySelectorAll('[data-ramp]').forEach((ramp) => {
      for (let s = 1; s <= 7; s++) {
        const i = document.createElement('i');
        i.className = 'sw ' + ramp.dataset.ramp;
        i.style.opacity = opacity(s);
        ramp.appendChild(i);
      }
    });
    document.querySelectorAll('.seg[data-ctl]').forEach((grp) => {
      grp.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (b) set(grp.dataset.ctl, b.dataset.v);
      });
    });
    document.querySelectorAll('input[data-same]').forEach((box) => box.addEventListener('change', () => set(box.dataset.same, box.checked ? '1' : '0')));
    $('#grp-age').addEventListener('change', (e) => set('ga', e.target.value));
    $('#grp-inc').addEventListener('change', (e) => set('gi', e.target.value));
    $('#combo-state').addEventListener('change', (e) => set('st', e.target.value));
    let lastW = 0, timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (window.innerWidth === lastW) return;
        lastW = window.innerWidth;
        CHARTS.forEach((d) => draw[d]());
      }, 150);
    });
    lastW = window.innerWidth;
    syncControls();
    draw.take();
    draw.tbl();
    CHARTS.forEach((d) => draw[d]());
    document.body.classList.add('ready');
  }
  build();
})();
