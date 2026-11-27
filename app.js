/* Marga: grid editor and search animation. Depends on pathing.js (window.Pathing). */
(function () {
  'use strict';
  const P = window.Pathing;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MARK = { none: 0, frontier: 1, visited: 2, visitedB: 3, path: 4 };
  const SPEEDS = [[4, 1], [2, 1], [1, 1], [1, 2], [1, 4], [1, 8], [1, 16], [1, 32], [1, 64], [1, 160]];

  const canvas = $('#grid');
  const ctx = canvas.getContext('2d');
  let g = null;
  let mark = null;
  let tool = 'wall';
  let anim = null;
  let solved = false;
  let drag = null;
  let cursor = 0;
  let colors = {};

  const odd = (n) => (n % 2 ? n : n - 1);
  const xy = (i) => [i % g.cols, (i / g.cols) | 0];
  const idx = (x, y) => y * g.cols + x;

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    for (const k of ['ground', 'rule', 'wall', 'weight', 'frontier', 'visited', 'visitedB', 'path', 'start', 'end', 'focus']) {
      colors[k] = cs.getPropertyValue('--' + k).trim();
    }
  }

  /* ---------- grid setup ---------- */
  function buildGrid() {
    const target = Number($('#cellSize').value);
    const w = $('.board').clientWidth || 800;
    const cols = Math.max(11, odd(Math.floor(w / target)));
    const rows = Math.max(11, odd(Math.floor(Math.min(window.innerHeight * 0.64, 680) / target)));
    g = P.makeGrid(cols, rows);
    g.diagonal = $('#diagonal').checked;
    const my = odd(Math.floor(rows / 2));
    g.start = idx(odd(Math.floor(cols / 4)) || 1, my);
    g.end = idx(odd(Math.floor((cols * 3) / 4)), my);
    cursor = g.start;
    mark = new Uint8Array(cols * rows);
    canvas.style.aspectRatio = `${cols} / ${rows}`;
    cancelAnim();
    solved = false;
    clearStats();
    draw();
  }

  function clearMarks() { mark.fill(0); }

  /* ---------- drawing ---------- */
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const s = canvas.width / g.cols;
    ctx.fillStyle = colors.ground;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const fills = [null, colors.frontier, colors.visited, colors.visitedB, colors.path];
    for (let i = 0; i < g.cols * g.rows; i++) {
      const x = (i % g.cols) * s, y = ((i / g.cols) | 0) * s;
      if (g.wall[i]) { ctx.fillStyle = colors.wall; ctx.fillRect(x, y, s + 0.5, s + 0.5); continue; }
      if (mark[i]) { ctx.fillStyle = fills[mark[i]]; ctx.fillRect(x, y, s + 0.5, s + 0.5); }
      if (g.weight[i] > 1) {
        ctx.fillStyle = colors.weight;
        const r = s * (0.12 + 0.03 * g.weight[i]);
        ctx.beginPath();
        ctx.arc(x + s / 2, y + s / 2, r, 0, Math.PI * 2);
        ctx.fill();
        if (s > 20 * dpr) {
          ctx.fillStyle = colors.ground;
          ctx.font = `600 ${Math.round(s * 0.34)}px Barlow, sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(g.weight[i]), x + s / 2, y + s / 2 + 1);
        }
      }
    }
    ctx.strokeStyle = colors.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < g.cols; x++) { const p = Math.round(x * s) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, canvas.height); }
    for (let y = 1; y < g.rows; y++) { const p = Math.round(y * s) + 0.5; ctx.moveTo(0, p); ctx.lineTo(canvas.width, p); }
    ctx.stroke();

    if (anim && anim.phase === 'path' || solved) drawPathLine(s);

    const [sx, sy] = xy(g.start);
    ctx.fillStyle = colors.start;
    ctx.beginPath();
    ctx.arc(sx * s + s / 2, sy * s + s / 2, s * 0.36, 0, Math.PI * 2);
    ctx.fill();
    const [ex, ey] = xy(g.end);
    ctx.strokeStyle = colors.end;
    ctx.lineWidth = Math.max(2, s * 0.13);
    ctx.beginPath();
    ctx.arc(ex * s + s / 2, ey * s + s / 2, s * 0.32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = colors.end;
    ctx.beginPath();
    ctx.arc(ex * s + s / 2, ey * s + s / 2, s * 0.12, 0, Math.PI * 2);
    ctx.fill();

    if (document.activeElement === canvas) {
      const [cx, cy] = xy(cursor);
      ctx.strokeStyle = colors.focus;
      ctx.lineWidth = Math.max(2, 2 * dpr);
      ctx.strokeRect(cx * s + 1.5, cy * s + 1.5, s - 3, s - 3);
    }
  }

  function drawPathLine(s) {
    const path = anim && anim.phase === 'path' ? anim.path.slice(0, anim.k) : lastPath;
    if (!path || path.length < 2) return;
    ctx.strokeStyle = colors.wall;
    ctx.lineWidth = Math.max(1.5, s * 0.12);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    path.forEach((i, k) => {
      const [x, y] = xy(i);
      if (k) ctx.lineTo(x * s + s / 2, y * s + s / 2); else ctx.moveTo(x * s + s / 2, y * s + s / 2);
    });
    ctx.stroke();
  }

  /* ---------- running ---------- */
  let lastPath = null;

  function currentAlgo() { return $('#algo').value; }

  function compute() {
    const key = currentAlgo(), hk = $('#heuristic').value;
    const t0 = performance.now();
    const res = P.solve(g, key, hk);
    let elapsed = performance.now() - t0;
    // Timer resolution is coarse in browsers, so repeat fast searches and average.
    let runs = 1;
    while (elapsed < 8 && runs < 200) { P.solve(g, key, hk); runs++; elapsed = performance.now() - t0; }
    return { ...res, ms: elapsed / runs, key };
  }

  function applyEvent(e) {
    mark[e.visit] = e.side === 1 ? MARK.visitedB : MARK.visited;
    for (const v of e.frontier) if (!mark[v]) mark[v] = MARK.frontier;
  }

  function finish(res) {
    if (res.result) for (const i of res.result.path) mark[i] = MARK.path;
    lastPath = res.result ? res.result.path : null;
    solved = true;
    anim = null;
    $('#run').textContent = 'Find path';
    showStats(res, res.visited);
    draw();
  }

  function runSearch(instant) {
    cancelAnim();
    clearMarks();
    lastPath = null;
    solved = false;
    const res = compute();
    if (instant || $('#instant').checked) {
      res.order.forEach(applyEvent);
      finish(res);
      return;
    }
    anim = { res, phase: 'search', i: 0, k: 0, path: res.result ? res.result.path : [], frame: 0 };
    $('#run').textContent = 'Stop';
    requestAnimationFrame(tick);
  }

  function tick() {
    if (!anim) return;
    const [every, per] = SPEEDS[Number($('#speed').value) - 1];
    anim.frame++;
    if (anim.frame % every === 0) {
      if (anim.phase === 'search') {
        for (let n = 0; n < per && anim.i < anim.res.order.length; n++) applyEvent(anim.res.order[anim.i++]);
        showStats(anim.res, anim.i, true);
        if (anim.i >= anim.res.order.length) { anim.phase = 'path'; anim.k = 0; }
      } else {
        anim.k = Math.min(anim.path.length, anim.k + Math.max(1, Math.ceil(per / 4)));
        for (let k = 0; k < anim.k; k++) mark[anim.path[k]] = MARK.path;
        if (anim.k >= anim.path.length) { finish(anim.res); return; }
      }
    }
    draw();
    requestAnimationFrame(tick);
  }

  function cancelAnim() {
    if (anim) { anim = null; clearMarks(); }
    $('#run').textContent = 'Find path';
  }

  function clearStats() {
    for (const k of ['visited', 'length', 'cost', 'ms']) $(`[data-stat="${k}"]`).textContent = '–';
    $('#verdict').textContent = 'Draw some walls, then press Find path.';
  }
  function showStats(res, visited, partial) {
    $('[data-stat="visited"]').textContent = visited.toLocaleString('en-US');
    $('[data-stat="ms"]').textContent = res.ms < 0.01 ? '<0.01' : res.ms < 10 ? res.ms.toFixed(2) : res.ms.toFixed(1);
    const algo = P.ALGORITHMS[res.key];
    if (partial) { $('#verdict').textContent = `${algo.name} is searching.`; return; }
    if (!res.result) {
      $('[data-stat="length"]').textContent = '–';
      $('[data-stat="cost"]').textContent = '–';
      $('#verdict').textContent = `${algo.name} explored every reachable cell. The end is walled off.`;
      return;
    }
    const steps = res.result.path.length - 1;
    $('[data-stat="length"]').textContent = steps.toLocaleString('en-US');
    $('[data-stat="cost"]').textContent = Number.isInteger(res.result.cost) ? res.result.cost : res.result.cost.toFixed(2);
    let note = algo.optimal + '.';
    const weighted = g.weight.some((w, i) => w > 1 && !g.wall[i]);
    if (weighted && !algo.weighted) note += ' Weights were ignored while searching; cost is still measured.';
    $('#verdict').textContent = `${algo.name} found a path. ${note}`;
  }

  /* ---------- editing ---------- */
  function edited() {
    if (anim) { cancelAnim(); clearStats(); }
    else if (solved) { runSearch(true); return; }
    draw();
  }

  function paint(i, mode) {
    if (i === g.start || i === g.end) return;
    if (mode === 'wall') { g.wall[i] = 1; g.weight[i] = 1; }
    else if (mode === 'weight') { g.wall[i] = 0; g.weight[i] = Number($('#weightValue').value); }
    else { g.wall[i] = 0; g.weight[i] = 1; }
  }

  function paintLine(a, b, mode) {
    let [x0, y0] = xy(a);
    const [x1, y1] = xy(b);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      paint(idx(x0, y0), mode);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  function cellAt(e) {
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * g.cols);
    const y = Math.floor(((e.clientY - r.top) / r.height) * g.rows);
    if (x < 0 || y < 0 || x >= g.cols || y >= g.rows) return -1;
    return idx(x, y);
  }

  function modeFor(i) {
    if (tool === 'wall') return g.wall[i] ? 'erase' : 'wall';
    if (tool === 'weight') return g.weight[i] === Number($('#weightValue').value) ? 'erase' : 'weight';
    return 'erase';
  }

  function moveMarker(which, i) {
    if (i < 0 || g.wall[i]) return false;
    if (which === 'start' && i !== g.end) { g.start = i; return true; }
    if (which === 'end' && i !== g.start) { g.end = i; return true; }
    return false;
  }

  function describe(i) {
    const [x, y] = xy(i);
    let what = 'open';
    if (i === g.start) what = 'start';
    else if (i === g.end) what = 'end';
    else if (g.wall[i]) what = 'wall';
    else if (g.weight[i] > 1) what = `weight ${g.weight[i]}`;
    if (mark[i] === MARK.path) what += ', on path';
    else if (mark[i] === MARK.visited || mark[i] === MARK.visitedB) what += ', visited';
    return `Column ${x + 1}, row ${y + 1}: ${what}`;
  }

  function setTool(t) {
    tool = t;
    document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  }

  /* ---------- theme ---------- */
  function initTheme() {
    const btn = $('#theme');
    let saved = null;
    try { saved = localStorage.getItem('marga-theme'); } catch (e) { /* storage unavailable */ }
    if (saved) document.documentElement.dataset.theme = saved;
    const isDark = () => (document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches);
    const label = () => { const d = isDark(); btn.textContent = d ? 'Light' : 'Dark'; btn.setAttribute('aria-label', d ? 'Switch to light theme' : 'Switch to dark theme'); };
    label();
    btn.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('marga-theme', next); } catch (e) { /* ignore */ }
      label(); readColors(); draw();
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { label(); readColors(); draw(); });
  }

  /* ---------- wiring ---------- */
  function init() {
    initTheme();
    readColors();
    $('#algo').innerHTML = Object.entries(P.ALGORITHMS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
    $('#heuristic').innerHTML = Object.entries(P.HEURISTICS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
    $('#maze').innerHTML = Object.entries(P.MAZES).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('');
    const syncHeur = () => {
      const uses = !!P.ALGORITHMS[currentAlgo()].usesHeuristic;
      $('#heuristic').disabled = !uses;
      $('#heurField').classList.toggle('off', !uses);
    };
    syncHeur();
    $('#algo').addEventListener('change', () => { syncHeur(); if (solved) runSearch(true); });
    $('#heuristic').addEventListener('change', () => { if (solved) runSearch(true); });
    $('#diagonal').addEventListener('change', () => { g.diagonal = $('#diagonal').checked; edited(); });

    document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $('#run').addEventListener('click', () => { if (anim) { cancelAnim(); clearStats(); draw(); } else runSearch(false); });
    $('#clearPath').addEventListener('click', () => { cancelAnim(); clearMarks(); solved = false; lastPath = null; clearStats(); draw(); });
    $('#clearAll').addEventListener('click', () => {
      cancelAnim(); g.wall.fill(0); g.weight.fill(1); clearMarks(); solved = false; lastPath = null; clearStats(); draw();
    });
    $('#genMaze').addEventListener('click', () => {
      cancelAnim();
      g.wall = P.MAZES[$('#maze').value].run(g.cols, g.rows);
      g.weight.fill(1);
      g.start = idx(1, 1);
      g.end = idx(g.cols - 2, g.rows - 2);
      clearMarks(); solved = false; lastPath = null; clearStats();
      $('#verdict').textContent = `${P.MAZES[$('#maze').value].name} carved a maze. Every open cell is reachable.`;
      draw();
    });
    $('#scatter').addEventListener('click', () => {
      cancelAnim();
      g.wall = P.scatter(g.cols, g.rows, 0.28);
      g.wall[g.start] = 0; g.wall[g.end] = 0;
      g.weight.fill(1);
      clearMarks(); solved = false; lastPath = null; clearStats(); draw();
    });
    $('#scatterWeights').addEventListener('click', () => {
      cancelAnim();
      for (let i = 0; i < g.weight.length; i++) {
        if (!g.wall[i] && i !== g.start && i !== g.end) g.weight[i] = Math.random() < 0.25 ? 2 + Math.floor(Math.random() * 8) : 1;
      }
      clearMarks(); solved = false; lastPath = null; clearStats(); draw();
    });
    $('#cellSize').addEventListener('change', buildGrid);

    canvas.addEventListener('pointerdown', (e) => {
      const i = cellAt(e);
      if (i < 0) return;
      canvas.setPointerCapture(e.pointerId);
      cursor = i;
      if (i === g.start) drag = { kind: 'start' };
      else if (i === g.end) drag = { kind: 'end' };
      else { const mode = modeFor(i); drag = { kind: 'paint', mode, last: i }; paint(i, mode); edited(); }
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const i = cellAt(e);
      if (i < 0) return;
      if (drag.kind === 'paint') {
        if (i === drag.last) return;
        paintLine(drag.last, i, drag.mode);
        drag.last = i;
        edited();
      } else if (moveMarker(drag.kind, i)) { cursor = i; edited(); }
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('focus', draw);
    canvas.addEventListener('blur', draw);
    canvas.addEventListener('keydown', (e) => {
      const [x, y] = xy(cursor);
      const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (moves[e.key]) {
        e.preventDefault();
        const nx = Math.max(0, Math.min(g.cols - 1, x + moves[e.key][0]));
        const ny = Math.max(0, Math.min(g.rows - 1, y + moves[e.key][1]));
        cursor = idx(nx, ny);
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        paint(cursor, modeFor(cursor));
        edited();
      } else if (e.key.toLowerCase() === 's') { moveMarker('start', cursor); edited(); }
      else if (e.key.toLowerCase() === 'e') { moveMarker('end', cursor); edited(); }
      else if (e.key.toLowerCase() === 'f') { runSearch(false); }
      else return;
      $('#cellInfo').textContent = describe(cursor);
      draw();
    });

    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 80); });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) $('#instant').checked = true;

    buildGrid();
    setTool('wall');
  }

  init();
})();
