/* Travel Wallet — schedule image drawn straight onto a canvas (no page-capture library, so it is instant).
   drawPlanImage(data, sel): sel < 0 → all days side by side, otherwise the timeline of day `sel`. */
'use strict';
const drawPlanImage = (() => {
  const C = { bg: '#f4f6f3', card: '#ffffff', ink: '#1d2a2a', muted: '#6b7a78', line: '#e3e8e6', pri: '#0e8a7e', priInk: '#ffffff',
    priSoft: '#e2f3f0', acc: '#ff6b4a', accSoft: '#ffece7', warn: '#c77700' };
  const FAMILY = '-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",Pretendard,"Noto Sans KR","Malgun Gothic",sans-serif';
  const F = (w, px) => `${w} ${px}px ${FAMILY}`;
  const MEAL = ['아침', '점심', '저녁', '야식', '브런치', '간식'];
  let g; // 2d context (measuring + drawing)

  // ---------- text ----------
  const tw = (font, s) => { g.font = font; return g.measureText(s).width; };
  // greedy word wrap; words wider than the line are broken by character (Korean often has long runs)
  function wrap(font, text, max, first = max, pre = false) {
    g.font = font;
    const W = s => g.measureText(s).width, out = [];
    for (let para of String(text || '').replace(/\r/g, '').split('\n')) {
      if (!pre) para = para.replace(/[ \t\u00a0]+/g, ' ').trim();
      let line = '';
      const lim = () => (out.length ? max : first);
      for (let tok of para.match(/\S+\s*|\s+/g) || ['']) {
        if (W((line + tok).trimEnd()) <= lim()) { line += tok; continue; }
        if (line.trim()) { out.push(line.trimEnd()); line = ''; }
        tok = tok.trimStart();
        while (tok && W(tok.trimEnd()) > lim()) {
          let i = 1; while (i < tok.length && W(tok.slice(0, i + 1)) <= lim()) i++;
          out.push(tok.slice(0, i)); tok = tok.slice(i);
        }
        line = tok;
      }
      out.push(line.trimEnd());
    }
    return out;
  }
  function rr(x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) { g.roundRect(x, y, w, h, r); return; }
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function text(s, x, y, font, color) { g.font = font; g.fillStyle = color; g.fillText(s, x, y); }
  function badge(s, x, y, font, fg, bg, border) { // y = top; returns width
    const w = tw(font, s) + 12, h = 17;
    rr(x, y, w, h, 6);
    if (bg) { g.fillStyle = bg; g.fill(); }
    if (border) { g.strokeStyle = border; g.lineWidth = 1; g.stroke(); }
    text(s, x + 6, y + 12.5, font, fg);
    return w;
  }
  function card(x, y, w, h) {
    g.save(); g.shadowColor = 'rgba(20,40,40,.07)'; g.shadowBlur = 10; g.shadowOffsetY = 2;
    rr(x, y, w, h, 16); g.fillStyle = C.card; g.fill(); g.restore();
    rr(x + .5, y + .5, w - 1, h - 1, 16); g.strokeStyle = C.line; g.lineWidth = 1; g.stroke();
  }

  // ---------- pieces (each returns its height; draws only when `draw`) ----------
  function headInfo(d) { // same wording as the on-screen header (summary.js)
    const auto = (window.daySummary && window.daySummary(d.events)) || d.summary || '';
    return { title: d.theme || auto || '자유 일정', sub: d.theme && auto && auto !== d.theme ? auto : '' };
  }
  function dayHead(d, x, y, w, draw) {
    const { title, sub } = headInfo(d), mw = w - 28 - 46 - 12;
    const tl = wrap(F(800, 15), title, mw), sl = sub ? wrap(F(400, 12), sub, mw) : [];
    const mh = (d.alt ? 19 : 0) + tl.length * 19.5 + (sl.length ? 2 + sl.length * 16.2 : 0);
    const h = Math.max(46, mh) + 24;
    if (!draw) return h;
    g.save(); rr(x + 1, y + 1, w - 2, h + 16, 15); g.clip(); g.fillStyle = C.priSoft; g.fillRect(x, y, w, h); g.restore();
    const by = y + (h - 46) / 2;
    rr(x + 14, by, 46, 46, 12); g.fillStyle = C.pri; g.fill();
    g.textAlign = 'center';
    text(d.date, x + 37, by + 22, F(800, 16), C.priInk);
    text(d.wdShort || '', x + 37, by + 36, F(600, 11), 'rgba(255,255,255,.9)');
    g.textAlign = 'left';
    let ty = y + (h - mh) / 2;
    const mx = x + 14 + 46 + 12;
    if (d.alt) { badge(d.alt, mx, ty, F(700, 11), C.acc, C.accSoft); ty += 19; }
    tl.forEach(l => { text(l, mx, ty + 15, F(800, 15), C.ink); ty += 19.5; });
    if (sl.length) { ty += 2; sl.forEach(l => { text(l, mx, ty + 12, F(400, 12), C.muted); ty += 16.2; }); }
    return h;
  }
  function sunLine(d, x, y, w, draw) {
    if (!d.sun) return 0;
    const ls = wrap(F(400, 11), '☀ ' + d.sun, w - 28);
    if (draw) ls.forEach((l, i) => text(l, x + 14, y + 8 + 11 + i * 15, F(400, 11), C.muted));
    return 8 + ls.length * 15;
  }
  // event title with an optional tag chip in front and a move chip after (inline, wrapped)
  function titleBlock(e, x, y, w, font, lh, draw, noMove) {
    if (noMove) e = { ...e, move: '' };
    const tagW = e.tag ? tw(F(700, 11), e.tag) + 12 + 4 : 0;
    const ls = wrap(font, e.title || '', w, w - tagW);
    let moveOwn = false;
    if (e.move) {
      const mw = tw(F(400, 11), e.move) + 12 + 4, last = ls[ls.length - 1];
      moveOwn = (ls.length === 1 ? tagW : 0) + tw(font, last) + mw > w;
    }
    const n = ls.length + (moveOwn ? 1 : 0);
    if (draw) {
      ls.forEach((l, i) => {
        let lx = x;
        if (i === 0 && e.tag) lx += badge(e.tag, x, y + i * lh + (lh - 17) / 2, F(700, 11), MEAL.includes(e.tag) ? C.acc : C.pri, MEAL.includes(e.tag) ? C.accSoft : C.priSoft) + 4;
        text(l, lx, y + i * lh + lh * .72, font, C.ink);
        if (i === ls.length - 1 && e.move && !moveOwn) badge(e.move, lx + tw(font, l) + 4, y + i * lh + (lh - 17) / 2, F(400, 11), C.muted, null, C.line);
      });
      if (moveOwn) badge(e.move, x, y + ls.length * lh + (lh - 17) / 2, F(400, 11), C.muted, null, C.line);
    }
    return n * lh;
  }
  function miniList(d, x, y, w, draw) { // all-days card body
    let h = 8;
    const evs = d.events.length ? d.events : [{ time: '', title: '일정 없음' }];
    evs.forEach(e => {
      const rowH = 8 + titleBlock(e, x + 14 + 48, y + h + 4, w - 28 - 48, F(400, 13), 17.6, false, true);
      if (draw) {
        if (e.time) text(e.time, x + 14, y + h + 4 + 13, F(700, 13), C.pri);
        titleBlock(e, x + 14 + 48, y + h + 4, w - 28 - 48, F(400, 13), 17.6, true, true);
      }
      h += rowH;
    });
    return h + 12;
  }
  function timeline(d, x, y, w, draw) { // single-day card body
    let h = 12;
    const bx = x + 14 + 48 + 8 + 14 + 8, bw = w - (bx - x) - 14;
    if (!d.events.length) { if (draw) text('일정 없음', x + 14, y + h + 18, F(400, 14), C.muted); return h + 40; }
    d.events.forEach((e, i) => {
      const th = titleBlock(e, bx, y + h, bw, F(700, 15), 20.3, false);
      let sh = 0;
      const subs = e.subs.map(s => ({ s, ls: wrap(F(400, 13), s.text, bw - 12) }));
      if (subs.length) sh = 4 + subs.reduce((a, o) => a + o.ls.length * 18.9, 0);
      const last = i === d.events.length - 1, rowH = th + sh + (last ? 0 : 14);
      if (draw) {
        text(e.time, x + 14, y + h + 14, F(800, 13), C.pri);
        const cx = x + 14 + 48 + 8 + 7;
        if (!last) { g.fillStyle = C.line; g.fillRect(cx - 1, y + h + 16, 2, rowH - 16 + 4); }
        g.beginPath(); g.arc(cx, y + h + 8.5, 4.5, 0, Math.PI * 2); g.fillStyle = C.pri; g.fill();
        titleBlock(e, bx, y + h, bw, F(700, 15), 20.3, true);
        let sy = y + h + th + 4;
        subs.forEach(({ s, ls }) => ls.forEach((l, j) => {
          const col = s.star ? C.warn : C.muted;
          if (j === 0) text(s.star ? '※' : '·', bx + (s.star ? 0 : 2), sy + 13.5, F(400, s.star ? 10 : 13), col);
          text(l, bx + 12, sy + 13.5, F(400, 13), col); sy += 18.9;
        }));
      }
      h += rowH;
    });
    return h + 14;
  }
  function memo(data, x, y, w, draw) {
    if (!data.notes || !data.notes.length) return 0;
    const ls = wrap(F(400, 13), data.notes.join('\n\n'), w - 28, w - 28, true);
    const h = 12 + 18 + ls.length * 20.2 + 12;
    if (draw) {
      card(x, y, w, h);
      text('메모', x + 14, y + 12 + 13, F(700, 13), C.pri);
      ls.forEach((l, i) => text(l, x + 14, y + 12 + 18 + i * 20.2 + 14.5, F(400, 13), C.ink));
    }
    return h;
  }

  // ---------- page ----------
  function layout(data, sel, draw) {
    const P = 16;
    if (sel < 0) { // all days in one row, equal-height cards
      const n = data.days.length, CW = 300, GAP = 12, W = P * 2 + n * CW + (n - 1) * GAP;
      const tl = wrap(F(800, 16), data.title || '여행 일정', W - P * 2 - 4);
      let y = P + 4;
      if (draw) tl.forEach((l, i) => text(l, P + 2, y + 16 + i * 21.6, F(800, 16), C.ink));
      y += tl.length * 21.6 + 12;
      const ch = Math.max(...data.days.map(d => dayHead(d, 0, 0, CW, false) + sunLine(d, 0, 0, CW, false) + miniList(d, 0, 0, CW, false)));
      if (draw) data.days.forEach((d, i) => {
        const x = P + i * (CW + GAP);
        card(x, y, CW, ch);
        let yy = y + dayHead(d, x, y, CW, true);
        yy += sunLine(d, x, yy, CW, true);
        miniList(d, x, yy, CW, true);
      });
      y += ch;
      const mh = memo(data, P, y + 12, W - P * 2, false);
      if (mh) { if (draw) memo(data, P, y + 12, W - P * 2, true); y += 12 + mh; }
      return { W, H: Math.ceil(y + P) };
    }
    const d = data.days[sel], W = 440, CW = W - P * 2;
    const dates = [...new Set(data.days.map(x => x.date))];
    const title = `DAY ${dates.indexOf(d.date) + 1} · ${d.date} (${d.wdShort})${d.alt ? ' · ' + d.alt : ''}`;
    const tl = wrap(F(800, 16), title, CW - 4);
    let y = P + 4;
    if (draw) tl.forEach((l, i) => text(l, P + 2, y + 16 + i * 21.6, F(800, 16), C.ink));
    y += tl.length * 21.6 + 12;
    const ch = dayHead(d, 0, 0, CW, false) + sunLine(d, 0, 0, CW, false) + timeline(d, 0, 0, CW, false);
    if (draw) {
      card(P, y, CW, ch);
      let yy = y + dayHead(d, P, y, CW, true);
      yy += sunLine(d, P, yy, CW, true);
      timeline(d, P, yy, CW, true);
    }
    y += ch;
    if (sel === data.days.length - 1 || data.days.length === 1) {
      const mh = memo(data, P, y + 12, CW, false);
      if (mh) { if (draw) memo(data, P, y + 12, CW, true); y += 12 + mh; }
    }
    return { W, H: Math.ceil(y + P) };
  }

  return function drawPlanImage(data, sel = -1) {
    const canvas = document.createElement('canvas');
    g = canvas.getContext('2d', { willReadFrequently: true }); // CPU canvas: faster text drawing and PNG export
    const { W, H } = layout(data, sel, false);
    const scale = Math.min(2, Math.sqrt(16e6 / (W * H))); // stay under mobile canvas size limits
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    g = canvas.getContext('2d');
    g.scale(scale, scale);
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    layout(data, sel, true);
    return canvas;
  };
})();
