// Draws one treemap per chosen state with d3, and keeps every control in the URL. Logic lives in migration.js.
(function () {
  const F = FMT;
  const IDX = indexRows(toObjects(IRS_COLUMNS, IRS_ROWS));
  const get = IDX.get;
  const NAME = Object.fromEntries(IDX.states.map((s) => [s.code, s.name]));
  const CODES = IDX.states.map((s) => s.code);
  const S = readState(location.search, CODES);
  const P = MEASURES.people, A = MEASURES.agi, R = MEASURES.returns;
  const $ = (q) => document.querySelector(q);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmtOf = (m) => (m === A ? F.usd : F.cnt);

  const biggest = {};
  const maxTotal = (m, yr) => (biggest[m.unit + yr] ??= Math.max(...CODES.map((c) => at(m, get(c, 0, 0), yr))));

  // one hue per block (age group or income band); cells shade from light (young / low income) to dark
  const COLORS = ['#4e79a7', '#e0782c', '#4f9a47', '#d1474a', '#5a9e98', '#9c6b98', '#b8921d'];
  const shade = (i, n) => `brightness(${1.2 - 0.45 * (i - 1) / (n - 1)})`;
  const dims = () => (S.nest === 'age'
    ? { outer: [1, 2, 3, 4, 5, 6], inner: [1, 2, 3, 4, 5, 6, 7], oName: AGES, oShort: A_SHORT, iShort: B_SHORT, cell: (st, o, i) => get(st, i, o), group: (st, o) => get(st, 0, o) }
    : { outer: [1, 2, 3, 4, 5, 6, 7], inner: [1, 2, 3, 4, 5, 6], oName: BRACKETS, oShort: B_SHORT, iShort: A_SHORT, cell: (st, o, i) => get(st, o, i), group: (st, o) => get(st, o, 0) });

  // ---- tooltips ----
  function tipper(el) {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    el.appendChild(tip);
    return {
      // ev: a pointer event, or a focus event (placed by the focused element)
      show(ev, title, lines) {
        const b = document.createElement('b');
        b.textContent = title;
        tip.replaceChildren(b, ...lines.map(([k, v, shown]) => {
          const div = document.createElement('div');
          if (shown) div.className = 'shown';
          if (k) { const s = document.createElement('span'); s.className = 'k'; s.textContent = k + ': '; div.append(s); }
          div.append(document.createTextNode(v));
          return div;
        }));
        tip.hidden = false;
        let px, py;
        if (ev.clientX != null && ev.type !== 'focus') [px, py] = d3.pointer(ev, el);
        else { const r = ev.target.getBoundingClientRect(), e = el.getBoundingClientRect(); px = r.left - e.left + 10; py = r.top - e.top + 24; }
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

  // Hints on the buttons: hover, keyboard focus, or a tap (phones can't hover).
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

  // On a phone the first tap on a box shows its numbers, a second tap on the same box zooms in.
  let lastPointer = 'mouse', lastTap = null;
  function tapOrZoom(ev, key, show, zoom) {
    lastPointer = ev.pointerType;
    if (ev.pointerType === 'mouse') return;
    if (lastTap === key) { lastTap = null; zoom(); return; }
    lastTap = key;
    show(ev);
  }
  const zoomHint = () => (matchMedia('(hover: none)').matches ? 'Tap again to zoom in' : 'Click to zoom in');

  // Tooltip rows for one year's moves; the net (what the label or point shows) first, in bold.
  // A count under 10 returns is published as 0 (and added to another income band), so it reads "under 10 returns".
  function moveRows(m, f, r, p) {
    const av = avgIncome(r, p), u = (v) => (v == null ? '—' : F.usd(v)), h = hidden(r, p);
    const few = 'under 10 returns';
    const rows = [['Net', (h.in || h.out ? '≈ ' : '') + f(net(m, r, p), true) + '  (' + F.pct(rate(m, r, p), true) + ' change)', true],
      ['Moved in', h.in ? few : f(movedIn(m, r, p))], ['Moved out', h.out ? few : f(movedOut(m, r, p))],
      [`${p[0]} → ${p[1]}`, h.base ? few : f(m.base(r, p[0])) + ' → ' + f(after(m, r, p))],
      ['Avg income', 'left ' + u(av.left) + ' · arrived ' + u(av.arrived) + ' · stayed ' + u(av.stayed)]];
    if (h.in || h.out || h.base) rows.push(['', 'IRS: under 10 counted in another band']);
    return rows;
  }

  // Layout keeps the 2023 arrangement for the other years (resquarify), so switching years leaves every box in place.
  function layout(st, W, H) {
    const m = MEASURES[S.size], D = dims();
    const data = S.zoom != null
      ? { children: D.inner.map((i) => ({ o: S.zoom, i, r: D.cell(st, S.zoom, i) })) }
      : { children: D.outer.map((o) => ({ o, r: D.group(st, o), children: D.inner.map((i) => ({ o, i, r: D.cell(st, o, i) })) })) };
    const tm = d3.treemap().size([W, H]).round(true).tile(d3.treemapResquarify.ratio(1.3)).paddingInner(1)
      .paddingOuter((d) => (d.depth && S.zoom == null ? 2 : 0)).paddingTop((d) => (d.depth === 1 && S.zoom == null ? 20 : 0));
    const root = d3.hierarchy(data);
    tm(root.sum((d) => (d.children ? 0 : at(m, d.r, '2023'))));
    const yr = yearOf(S.view);
    if (yr !== '2023') tm(root.sum((d) => (d.children ? 0 : at(m, d.r, yr))));
    return root;
  }

  function draw(st, fig, maxRate) {
    if (S.view === TREND) { drawTrend(st, fig, maxRate); return; }
    const el = fig.querySelector('.tm');
    fig.querySelector('.big').hidden = fig.querySelector('.tot').hidden = false;
    const m = MEASURES[S.size], f = fmtOf(m), D = dims(), chg = isChange(S.view), yr = yearOf(S.view), p = periodOf(S.view);
    const total = get(st, 0, 0);
    const whole = S.zoom != null ? D.group(st, S.zoom) : total;
    const wholeName = S.zoom != null ? 'the group' : 'the state';
    // in the Change view the headline number is the change, written like the block headings: −$3.65B (−0.90%)
    const change = (r) => `${f(net(m, r, p), true)} (${F.pct(rate(m, r, p), true)})`;
    const inOut = (r) => `in ${f(movedIn(m, r, p))} · out ${f(movedOut(m, r, p))}`;
    // the gray line: whatever the bold total above it doesn't already say
    const sizes = (r) => [m !== P && `${F.cnt(at(P, r, yr))} people`, `${F.cnt(at(R, r, yr))} returns`, m !== A && F.usd(at(A, r, yr))].filter(Boolean).join(' · ');
    fig.querySelector('.tot').textContent = chg ? 'Total: ' + inOut(total) : `${yr}: ${sizes(total)}`;
    const avgEl = fig.querySelector('.avg'), av = avgIncome(S.zoom != null ? D.group(st, S.zoom) : total, p);
    avgEl.hidden = !chg;
    avgEl.textContent = `${S.zoom != null ? D.oName[S.zoom] + ' avg' : 'Avg'} income: left ${F.usd(av.left)} · arrived ${F.usd(av.arrived)} · stayed ${F.usd(av.stayed)}`;
    // the state's total, in bold
    const big = at(m, total, yr), what = m === A ? ' income' : ' people';
    fig.querySelector('.big').textContent = chg ? `${f(net(m, total, p), true)}${what} (${F.pct(rate(m, total, p), true)})` : f(big) + what;
    const gt = fig.querySelector('.gtot');
    gt.hidden = S.zoom == null;
    if (S.zoom != null) {
      const g = whole, share = (mm) => F.pct0(at(mm, g, yr) / at(mm, total, yr));
      gt.textContent = (chg ? `${D.oName[S.zoom]}: ${change(g)} · ${inOut(g)}` : `${D.oName[S.zoom]}: `
        + `${F.cnt(at(P, g, yr))} people (${share(P)}) · ${F.cnt(at(R, g, yr))} returns (${share(R)}) · ${F.usd(at(A, g, yr))} (${share(A)})`);
    }

    const W = el.clientWidth, H = el.clientHeight;
    const root = layout(st, W, H);
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'group')
      .attr('aria-label', `${NAME[st]}: ${chg ? 'change from moves' : yr + ' filers'}, sized by ${m.unit}`);
    const tip = tipper(el);
    const fits = (t, w) => t.node().getComputedTextLength() <= w;
    const neutral = css('--chip'), inC = css('--in'), outC = css('--out');
    const heat = (v) => { const t = Math.min(1, Math.abs(v) / maxRate); return { fill: d3.interpolateRgb(neutral, v >= 0 ? inC : outC)(t), ink: t > 0.55 ? '#fff' : 'var(--fg)' }; };
    // tooltip rows; the one the box's label shows (the Size by measure, or the net) comes first, in bold
    const rows = (r) => {
      if (chg) return moveRows(m, f, r, p);
      const share = (mm, fmt, name) => [name, fmt(at(mm, r, yr)) + '  (' + F.pct(at(mm, r, yr) / at(mm, whole, yr)) + ' of ' + wholeName + ')', mm === m];
      const list = [share(P, F.full, 'People'), share(R, F.full, 'Returns'), share(A, F.usd, 'Income')];
      list.sort((a, b) => b[2] - a[2]);
      return list.concat([['Average income per return', F.usd(at(A, r, yr) / at(R, r, yr))]]);
    };
    // a box's label: its name, then its number and share (or its net and % change), as many lines as fit
    const lines = (r, name) => (chg ? [name, f(net(m, r, p), true), F.pctBox(rate(m, r, p), true)] : [name, f(at(m, r, yr)), F.pctBox(at(m, r, yr) / at(m, whole, yr))]);
    // Try the roomiest layout first and keep the first that fits the box, so the number and % survive in
    // short or narrow boxes: three lines; the number and % sharing a line; all on one line; then dropping the %.
    const label = (x, y, w, h, [a, b, c], ink) => {
      const layouts = [[a, b, c], [a, `${b} · ${c}`], [`${a} ${b} · ${c}`], [a, b], [`${a} ${b}`], [a]];
      for (const ls of layouts) {
        if (4 + 12 * ls.length > h) continue;
        const ts = ls.map((txt, k) => svg.append('text').attr('x', x + 4).attr('y', y + 1 + 12 * (k + 1)).text(txt).style('fill', ink || null));
        if (ts.every((t) => fits(t, w - 7))) return;
        ts.forEach((t) => t.remove());
      }
    };
    const leaf = (c, o, onZoom) => {
      const r = c.data.r, w = c.x1 - c.x0, h = c.y1 - c.y0;
      const hc = chg ? heat(rate(m, r, p)) : null;
      const title = `${NAME[st]} · ${AGES[S.nest === 'age' ? o : c.data.i]} · ${BRACKETS[S.nest === 'age' ? c.data.i : o]}`;
      const show = (ev) => tip.show(ev, title, onZoom ? rows(r).concat([['', zoomHint()]]) : rows(r));
      const rect = svg.append('rect').attr('x', c.x0).attr('y', c.y0).attr('width', w).attr('height', h)
        .attr('data-cell', `${o}-${c.data.i}`).style('stroke', 'var(--panel)').style('stroke-width', 0.5)
        .style('fill', chg ? hc.fill : COLORS[o - 1]).style('filter', chg ? null : shade(c.data.i, D.inner.length))
        .on('pointermove', (ev) => { if (ev.pointerType === 'mouse') show(ev); })
        .on('pointerleave', (ev) => { if (ev.pointerType === 'mouse') tip.hide(); })
        .on('pointerdown', (ev) => { if (!onZoom && ev.pointerType !== 'mouse') show(ev); });
      if (onZoom) {
        rect.attr('class', 'zoomable').on('pointerup', (ev) => tapOrZoom(ev, `${st}-${o}-${c.data.i}`, show, onZoom))
          .on('click', () => { if (lastPointer === 'mouse') onZoom(); });
      }
      label(c.x0, c.y0, w, h, lines(r, D.iShort[c.data.i]), chg ? hc.ink : null);
    };

    if (S.zoom != null) { root.leaves().forEach((c) => leaf(c, S.zoom, null)); return; }
    root.children.forEach((g) => {
      const o = g.data.o, gr = g.data.r;
      const zoom = () => { tip.hide(); set({ zoom: o }); };
      const gshow = (ev) => tip.show(ev, `${NAME[st]} · ${D.oName[o]}`, rows(gr).slice(0, chg ? 4 : 3).concat([['', zoomHint()]]));
      // each block is a button: keyboard users tab to it and press Enter to zoom
      svg.append('rect').attr('class', 'zoomable').attr('data-block', o).attr('x', g.x0).attr('y', g.y0).attr('width', g.x1 - g.x0).attr('height', g.y1 - g.y0)
        .attr('tabindex', 0).attr('role', 'button').attr('aria-label', `${D.oName[o]}: zoom in`)
        .style('fill', chg ? 'var(--chip)' : COLORS[o - 1]).style('stroke', chg ? 'var(--fg)' : 'none').style('stroke-width', 1.5)
        .on('pointermove', (ev) => { if (ev.pointerType === 'mouse') gshow(ev); }).on('pointerleave', (ev) => { if (ev.pointerType === 'mouse') tip.hide(); })
        .on('pointerup', (ev) => tapOrZoom(ev, `${st}-g${o}`, gshow, zoom)).on('click', () => { if (lastPointer === 'mouse') zoom(); })
        .on('focus', (ev) => gshow(ev)).on('blur', () => tip.hide())
        .on('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); zoom(); } });
      const v = chg ? `${f(net(m, gr, p), true)} (${F.pct(rate(m, gr, p), true)})` : `${f(at(m, gr, yr))} (${F.pct0(at(m, gr, yr) / at(m, total, yr))})`;
      const gw = g.x1 - g.x0 - 9;
      const t = svg.append('text').attr('class', 'grp').attr('x', g.x0 + 5).attr('y', g.y0 + 14).style('fill', chg ? 'var(--fg)' : null);
      for (const s of [`${D.oName[o]}  ${v}`, `${D.oShort[o]} ${v}`, D.oShort[o], '']) { t.text(s); if (fits(t, gw)) break; }
      g.children.forEach((c) => leaf(c, o, zoom));
    });
  }

  // Trend: each year's net moves as a share of the group, one line per block (zoomed in: the group and each of its
  // cells) and the state total in bold. Every point is one year's file; nothing is added up across years.
  const PS = Object.values(PERIODS);
  const plab = (p) => `${p[0]}–${String(p[1]).slice(2)}`;
  function trendLines(st) {
    const D = dims(), full = (o, i) => (S.nest === 'age' ? `${AGES[o]} · ${BRACKETS[i]}` : `${BRACKETS[o]} · ${AGES[i]}`);
    if (S.zoom != null) {
      // the group's hue from light (young / low income) to dark, spread wide enough to tell apart; each line is labeled
      const c = COLORS[S.zoom - 1], n = D.inner.length;
      const ramp = d3.interpolateRgb(d3.interpolateRgb(c, '#fff')(0.6), d3.interpolateRgb(c, '#000')(0.55));
      return [...D.inner.map((i) => ({ key: `${S.zoom}-${i}`, title: full(S.zoom, i), short: D.iShort[i], r: D.cell(st, S.zoom, i), color: ramp((i - 1) / (n - 1)) })),
        { key: 'g', title: D.oName[S.zoom], short: 'All', r: D.group(st, S.zoom), color: 'var(--fg)', bold: true }];
    }
    return [...D.outer.map((o) => ({ key: String(o), o, title: D.oName[o], short: D.oShort[o], r: D.group(st, o), color: COLORS[o - 1] })),
      { key: 'total', title: 'Total', short: 'Total', r: get(st, 0, 0), color: 'var(--fg)', bold: true }];
  }
  const trendMax = () => {
    const m = MEASURES[S.size];
    const all = S.list.flatMap((st) => trendLines(st).flatMap((L) => series(m, L.r).map(Math.abs)));
    return Math.max(0.005, ...all.filter(Number.isFinite));
  };
  const tick = (d) => (d > 0 ? '+' : d < 0 ? '−' : '') + d3.format('.1~f')(Math.abs(d) * 100) + '%';

  function drawTrend(st, fig, yMax) {
    const el = fig.querySelector('.tm'), m = MEASURES[S.size], f = fmtOf(m), D = dims();
    const first = PS[0], last = PS[PS.length - 1];
    // just the state's name: the bold line, its label and the tooltips carry the numbers
    fig.querySelectorAll('.big, .tot, .avg, .gtot').forEach((e) => { e.hidden = true; });

    const W = el.clientWidth, H = el.clientHeight, M = { t: 10, r: 74, b: 26, l: 48 };
    el.replaceChildren();
    const svg = d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'group')
      .attr('aria-label', `${NAME[st]}: net moves each year, ${plab(first)} to ${plab(last)}, as a share of each group`);
    const x = d3.scalePoint(PS.map(plab), [M.l, W - M.r]).padding(0.35);
    const y = d3.scaleLinear([-yMax, yMax], [H - M.b, M.t]).nice();
    const ticks = y.ticks(H < 300 ? 4 : 6);
    svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', M.l).attr('x2', W - M.r).attr('y1', y).attr('y2', y)
      .style('stroke', (d) => (d === 0 ? 'var(--muted)' : 'var(--rule)'));
    svg.append('g').selectAll('text').data(ticks).join('text').attr('class', 'ax').attr('x', M.l - 6).attr('y', (d) => y(d) + 4).attr('text-anchor', 'end').text(tick);
    // narrow cards: ’19–20 so the five years fit
    const xlab = x.step() < 62 ? (p) => `’${String(p[0]).slice(2)}–${String(p[1]).slice(2)}` : plab;
    svg.append('g').selectAll('text').data(PS).join('text').attr('class', 'ax').attr('x', (p) => x(plab(p))).attr('y', H - 8).attr('text-anchor', 'middle').text(xlab);
    const tip = tipper(el), line = d3.line().defined(Number.isFinite).x((d, k) => x(plab(PS[k]))).y((d) => y(d));
    const xs = PS.map((p) => x(plab(p)));
    const nearest = (ev) => { const [px] = d3.pointer(ev, svg.node()); return d3.leastIndex(xs, (a, b) => Math.abs(a - px) - Math.abs(b - px)); };
    const lines = trendLines(st);
    // a name at each line's end, nudged apart so none overlap
    const ends = lines.map((L, k) => ({ k, y: y(series(m, L.r).findLast(Number.isFinite) ?? 0) })).sort((a, b) => a.y - b.y);
    for (let pass = 0; pass < 20; pass++) for (let j = 1; j < ends.length; j++) {
      const gap = ends[j].y - ends[j - 1].y;
      if (gap < 12) { ends[j - 1].y -= (12 - gap) / 2; ends[j].y += (12 - gap) / 2; }
    }
    ends.forEach((e) => {
      const L = lines[e.k];
      svg.append('text').attr('class', 'lab' + (L.bold ? ' bold' : '')).attr('x', xs.at(-1) + 9).attr('y', e.y + 4).text(L.short);
      svg.append('line').attr('x1', xs.at(-1) + 3).attr('x2', xs.at(-1) + 7).attr('y1', y(series(m, L.r).findLast(Number.isFinite) ?? 0)).attr('y2', e.y)
        .style('stroke', L.color).style('stroke-width', 1.5);
    });
    lines.forEach((L) => {
      const v = series(m, L.r);
      const g = svg.append('g').attr('data-line', L.key);
      g.append('path').attr('d', line(v)).style('fill', 'none').style('stroke', L.color).style('stroke-width', L.bold ? 3 : 2);
      // hollow where moves in or out were under 10 returns (published as 0): that year's value is approximate
      const pts = v.map((d, k) => ({ d, k, few: Object.values(hidden(L.r, PS[k])).some(Boolean) })).filter((q) => Number.isFinite(q.d));
      g.selectAll('circle').data(pts).join('circle').attr('cx', (q) => xs[q.k]).attr('cy', (q) => y(q.d)).attr('r', (q) => (q.few ? 3.5 : L.bold ? 4 : 3))
        .attr('class', (q) => (q.few ? 'few' : null))
        .style('fill', (q) => (q.few ? 'var(--panel)' : L.color)).style('stroke', L.color).style('stroke-width', (q) => (q.few ? 1.5 : 0));
      const zoom = L.o != null ? () => { tip.hide(); set({ zoom: L.o }); } : null;
      const show = (ev, k) => {
        const rows = moveRows(m, f, L.r, PS[k]);
        tip.show(ev, `${NAME[st]} · ${L.title} · ${PS[k][0]}–${PS[k][1]}`, zoom ? rows.concat([['', zoomHint()]]) : rows);
      };
      // a wide invisible stroke to hover, tap or click; unzoomed, each block's line is a button that zooms in
      const hit = g.append('path').attr('class', 'hit' + (zoom ? ' zoomable' : '')).attr('d', line(v))
        .on('pointermove', (ev) => { if (ev.pointerType === 'mouse') show(ev, nearest(ev)); })
        .on('pointerleave', (ev) => { if (ev.pointerType === 'mouse') tip.hide(); })
        .on('pointerup', (ev) => { if (zoom) tapOrZoom(ev, `${st}-t${L.key}`, (e) => show(e, nearest(e)), zoom); else if (ev.pointerType !== 'mouse') show(ev, nearest(ev)); })
        .on('click', () => { if (zoom && lastPointer === 'mouse') zoom(); });
      if (zoom) {
        hit.attr('tabindex', 0).attr('role', 'button').attr('aria-label', `${L.title}: zoom in`)
          // keyboard focus only: a tap also focuses the line, after the tap, and would replace the tapped year
          .on('focus', (ev) => { if (ev.target.matches(':focus-visible')) show(ev, PS.length - 1); }).on('blur', () => tip.hide())
          .on('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); zoom(); } });
      }
    });
  }

  function cards() {
    if (!S.list.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'No states. Add one above.';
      $('#pair').replaceChildren(p);
      return;
    }
    $('#pair').replaceChildren(...S.list.map((st) => {
      const fig = document.createElement('figure');
      fig.className = 'card';
      fig.dataset.st = st;
      fig.id = 'card-' + st;
      fig.innerHTML = '<div class="tm-head"><h2></h2><b class="big"></b><span class="tot"></span><span class="avg" hidden></span><span class="gtot" hidden></span></div><div class="tm"></div>';
      fig.querySelector('h2').textContent = NAME[st];
      return fig;
    }));
  }

  // The strip at the top: one pill per state with its circle to scale (area ∝ total, the largest state = full size),
  // its total, and × to remove it; then "+ Add a state". Zoomed in, the group fills part of each circle.
  function strip() {
    const m = MEASURES[S.size], f = fmtOf(m), yr = yearOf(S.view), p = periodOf(S.view), D = dims();
    const R0 = 22, rad = (v) => R0 * Math.sqrt(v / maxTotal(m, yr));
    const add = $('#add');
    const pills = S.list.map((st) => {
      const total = get(st, 0, 0), v = at(m, total, yr);
      const pill = document.createElement('div');
      pill.className = 'pill';
      pill.dataset.st = st;
      const r0 = Math.max(1.5, rad(v)), c = R0 + 1;   // every pill the same size; the circle centered in a fixed box
      const svg = d3.create('svg').attr('class', 'sz').attr('width', 2 * c).attr('height', 2 * c).attr('aria-hidden', 'true');
      svg.append('circle').attr('cx', c).attr('cy', c).attr('r', r0).style('fill', 'var(--chip)').style('stroke', 'var(--fg)').style('stroke-width', 1.25);
      if (S.zoom != null) svg.append('circle').attr('cx', c).attr('cy', c).attr('r', rad(at(m, D.group(st, S.zoom), yr))).style('fill', COLORS[S.zoom - 1]);
      const name = document.createElement('a');
      name.className = 'pname';
      name.href = '#card-' + st;
      name.textContent = NAME[st];
      name.title = NAME[st];
      const val = document.createElement('span');
      val.className = 'pval';
      // the size and its change from moves; zoomed in, a line for the group the same way
      // the % is blue when it went up, orange when it went down
      const pctSpan = (x) => { const s = document.createElement('span'); s.className = x > 0 ? 'up' : x < 0 ? 'down' : ''; s.textContent = F.pct(x, true); return s; };
      // in a year view, the period is named: the change it refers to isn't otherwise on screen
      const span = document.createElement('span');
      span.className = 'per';
      span.textContent = ` ’${String(p[0]).slice(2)}–${String(p[1]).slice(2)}`;
      val.append(`${f(v)} · `, pctSpan(rate(m, total, p)));
      if (!isChange(S.view)) val.append(span);
      const grp = document.createElement('span');
      grp.className = 'pval';
      if (S.zoom != null) { const g = D.group(st, S.zoom); grp.append(`${D.oShort[S.zoom]} ${f(at(m, g, yr))} · `, pctSpan(rate(m, g, p))); }
      grp.hidden = S.zoom == null;
      const txt = document.createElement('span');
      txt.className = 'ptxt';
      txt.append(name, val, grp);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.textContent = '×';
      x.setAttribute('aria-label', 'Remove ' + NAME[st]);
      x.addEventListener('click', () => set({ list: S.list.filter((s) => s !== st) }));
      pill.append(svg.node(), txt, x);
      return pill;
    });
    $('#pills').replaceChildren(...pills, add);
    add.replaceChildren(new Option('+ Add a state', ''), ...IDX.states.filter((s) => !S.list.includes(s.code)).map((s) => new Option(s.name, s.code)));
  }

  function key(maxRate) {
    const D = dims();
    const label = (txt) => { const s = document.createElement('span'); s.textContent = txt; return s; };
    const k = $('#key');
    if (isChange(S.view)) {
      const ramp = (c, txt) => {
        const sp = document.createElement('span'), rr = document.createElement('span');
        rr.className = 'ramp';
        for (let t = 1; t <= 5; t++) { const i = document.createElement('i'); i.style.background = d3.interpolateRgb(css('--chip'), css(c))(t / 5); rr.appendChild(i); }
        sp.append(rr, txt);
        return sp;
      };
      k.replaceChildren(ramp('--out', 'Lost'), ramp('--in', 'Gained'), label(`darkest ±${(maxRate * 100).toFixed(1)}%`), label('% change'));
    } else {
      const show = S.zoom != null ? [S.zoom] : D.outer;
      const items = show.map((o) => { const s = document.createElement('span'), i = document.createElement('i'); i.style.background = COLORS[o - 1]; s.append(i, D.oName[o]); return s; });
      if (S.view === TREND) {
        const tot = document.createElement('span'), i = document.createElement('i');
        i.style.background = 'var(--fg)';
        tot.append(i, S.zoom == null ? 'Total (bold)' : `All ${D.oName[S.zoom]} (bold)`);
        const few = document.createElement('span');
        few.innerHTML = '<svg width="11" height="11" aria-hidden="true"><circle cx="5.5" cy="5.5" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
        few.append('Under 10 moved in or out');
        k.replaceChildren(...(S.zoom == null ? items : []), tot, few, label(S.zoom == null ? '' : (S.nest === 'age' ? 'Shade: lower → higher income' : 'Shade: younger → older')), label('Net moves each year, % of the group'));
        [...k.children].forEach((c) => { if (!c.textContent) c.remove(); });
      } else {
        k.replaceChildren(...items, label(S.nest === 'age' ? 'Shade: lower → higher income' : 'Shade: younger → older'), label(S.zoom == null ? '% of state' : '% of group'));
      }
    }
    $('#bar2').hidden = S.zoom == null;
    $('#zoom-name').textContent = S.zoom != null ? D.oName[S.zoom] : '';
  }

  // The numbers behind the treemaps: one table per chosen state, and the same rows as a CSV download.
  function numbers() {
    if (S.view === TREND) { trendNumbers(); return; }
    const wrap = $('#tables'), p = periodOf(S.view), COLS = tableColumns(p);
    const money = new Set(['income_start', 'income_in', 'income_out', 'income_net', 'avg_left', 'avg_arrived', 'avg_stayed']);
    const signed = new Set(['people_net', 'income_net']);
    const show = (k, v) => (v == null ? '—' : typeof v === 'string' ? v : (money.has(k) ? (v < 0 ? '−$' : signed.has(k) && v > 0 ? '+$' : '$') + F.full(Math.abs(v)) : F.full(v, signed.has(k))));
    wrap.replaceChildren(...S.list.map((st) => {
      const t = document.createElement('table');
      const cap = document.createElement('caption');
      cap.textContent = `${NAME[st]}, ${p[0]}–${p[1]}`;
      const head = document.createElement('tr');
      COLS.slice(1).forEach(([, h]) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; head.appendChild(th); });
      const thead = document.createElement('thead');
      thead.appendChild(head);
      const tbody = document.createElement('tbody');
      tableRows(IDX, st, p).forEach((r) => {
        const tr = document.createElement('tr');
        // moves the IRS published as 0 (under 10 returns): "<10" for the count, "—" for people and income
        const few = (k) => (/_in$/.test(k) && r.returns_in === 0) || (/_out$/.test(k) && r.returns_out === 0);
        COLS.slice(1).forEach(([k], i) => {
          const c = document.createElement(i < 2 ? 'th' : 'td');
          if (i < 2) c.scope = 'row';
          c.textContent = few(k) ? (k === 'returns_in' || k === 'returns_out' ? '<10' : '—') : (/_net$/.test(k) && (r.returns_in === 0 || r.returns_out === 0) ? '≈ ' : '') + show(k, r[k]);
          tr.appendChild(c);
        });
        tbody.appendChild(tr);
      });
      t.append(cap, thead, tbody);
      const box = document.createElement('div');
      box.className = 'table-wrap';
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', NAME[st] + ' numbers');
      box.appendChild(t);
      return box;
    }));
    $('#csv').disabled = !S.list.length;
  }

  // Trend numbers: each line's net moves by year, as on the chart.
  function trendNumbers() {
    const m = MEASURES[S.size], f = fmtOf(m);
    $('#tables').replaceChildren(...S.list.map((st) => {
      const t = document.createElement('table');
      const cap = document.createElement('caption');
      cap.textContent = `${NAME[st]}, net moves by year (${m.unit})`;
      const head = document.createElement('tr');
      ['Group', ...PS.map((p) => `${p[0]}–${p[1]}`)].forEach((h) => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = h; head.appendChild(th); });
      const thead = document.createElement('thead');
      thead.appendChild(head);
      const tbody = document.createElement('tbody');
      trendLines(st).reverse().forEach((L) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = L.title;
        tr.appendChild(th);
        PS.forEach((p) => {
          const td = document.createElement('td'), h = hidden(L.r, p);
          td.textContent = `${h.in || h.out ? '≈ ' : ''}${f(net(m, L.r, p), true)} (${F.pct(rate(m, L.r, p), true)})`;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      t.append(cap, thead, tbody);
      const box = document.createElement('div');
      box.className = 'table-wrap';
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', NAME[st] + ' numbers');
      box.appendChild(t);
      return box;
    }));
    $('#csv').disabled = !S.list.length;
  }

  function render() {
    document.querySelectorAll('.seg[data-ctl]').forEach((grp) => grp.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S[grp.dataset.ctl]))));
    const D = dims(), m = MEASURES[S.size];
    const shown = S.list.flatMap((st) => (S.zoom != null ? D.inner.map((i) => D.cell(st, S.zoom, i)) : D.outer.flatMap((o) => D.inner.map((i) => D.cell(st, o, i)))));
    const maxRate = S.view === TREND ? trendMax() : scaleMax(m, shown, periodOf(S.view));
    strip();
    cards();
    if ($('#numbers').open) numbers();
    key(maxRate);
    document.querySelectorAll('#pair figure').forEach((fig) => draw(fig.dataset.st, fig, maxRate));
  }

  function set(change) {
    Object.assign(S, change);
    history.replaceState(null, '', location.pathname + writeState(S) + location.hash);
    render();
  }

  hints();
  document.addEventListener('pointerdown', (e) => {
    // a tap outside the boxes (or Trend's lines) forgets the first tap and hides the numbers
    if (e.pointerType !== 'mouse' && !e.target.closest('.tm rect, .tm path.hit')) { lastTap = null; document.querySelectorAll('.tm .tip').forEach((t) => { t.hidden = true; }); }
  });
  document.querySelectorAll('.seg[data-ctl]').forEach((grp) => grp.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    const k = grp.dataset.ctl, change = { [k]: b.dataset.v };
    if (k === 'nest' && S.nest !== b.dataset.v) change.zoom = null;
    set(change);
  }));
  $('#add').addEventListener('change', (e) => { if (e.target.value) set({ list: S.list.concat(e.target.value) }); });
  $('#unzoom').addEventListener('click', () => set({ zoom: null }));
  $('#numbers').addEventListener('toggle', () => { if ($('#numbers').open) numbers(); });
  $('#csv').addEventListener('click', () => {
    // Trend: every year's rows, with a Years column
    const trend = S.view === TREND, p = trend ? [2019, 2024] : periodOf(S.view);
    const rows = S.list.flatMap((st) => (trend ? PS.flatMap((q) => tableRows(IDX, st, q)) : tableRows(IDX, st, p)));
    const blob = new Blob([toCSV(rows, trend ? null : p)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `interstate-migration-${S.list.join('-') || 'none'}-${p[0]}-${p[1]}${trend ? '-by-year' : ''}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.zoom != null) set({ zoom: null }); });
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth !== lastW) { lastW = window.innerWidth; render(); } });
  render();
})();
