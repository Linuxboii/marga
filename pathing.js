/* Marga: grid search and maze generation (no DOM).
 * A grid is { cols, rows, wall: Uint8Array, weight: Uint8Array, start, end, diagonal }.
 * Cells are indexed i = y * cols + x. Entering a cell costs its weight (1 by default);
 * a diagonal step costs weight * sqrt(2) and may not cut a wall corner. */
(function (root) {
  'use strict';
  const SQRT2 = Math.SQRT2;

  function makeGrid(cols, rows) {
    const n = cols * rows;
    return { cols, rows, wall: new Uint8Array(n), weight: new Uint8Array(n).fill(1), start: 0, end: n - 1, diagonal: false };
  }

  const ORTHO = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const DIAG = [[1, -1], [1, 1], [-1, 1], [-1, -1]];

  function neighbors(g, i) {
    const { cols, rows, wall, weight } = g;
    const x = i % cols, y = (i / cols) | 0;
    const out = [];
    for (const [dx, dy] of ORTHO) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const j = ny * cols + nx;
      if (!wall[j]) out.push([j, weight[j]]);
    }
    if (g.diagonal) {
      for (const [dx, dy] of DIAG) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (wall[j] || wall[y * cols + nx] || wall[ny * cols + x]) continue;
        out.push([j, weight[j] * SQRT2]);
      }
    }
    return out;
  }

  const HEURISTICS = {
    manhattan: { name: 'Manhattan', f: (dx, dy) => dx + dy },
    euclidean: { name: 'Euclidean', f: (dx, dy) => Math.hypot(dx, dy) },
    octile: { name: 'Octile', f: (dx, dy) => Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy) },
    chebyshev: { name: 'Chebyshev', f: (dx, dy) => Math.max(dx, dy) },
    weighted: { name: 'Manhattan ×2 (fast, not optimal)', f: (dx, dy) => 2 * (dx + dy) },
  };

  function heuristicFn(g, key) {
    const h = (HEURISTICS[key] || HEURISTICS.manhattan).f;
    const tx = g.end % g.cols, ty = (g.end / g.cols) | 0;
    return (i) => h(Math.abs((i % g.cols) - tx), Math.abs(((i / g.cols) | 0) - ty));
  }

  function stepCost(g, a, b) {
    const diag = (a % g.cols) !== (b % g.cols) && ((a / g.cols) | 0) !== ((b / g.cols) | 0);
    return g.weight[b] * (diag ? SQRT2 : 1);
  }

  function buildPath(g, prev, t) {
    const path = [];
    for (let v = t; v !== -1; v = prev[v]) path.push(v);
    path.reverse();
    return finishPath(g, path);
  }
  function finishPath(g, path) {
    let cost = 0;
    for (let k = 1; k < path.length; k++) cost += stepCost(g, path[k - 1], path[k]);
    return { path, cost };
  }

  /* Min-heap keyed by [priority, tiebreak]. */
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    less(x, y) { return x.p < y.p || (x.p === y.p && x.t < y.t); }
    push(item) {
      const a = this.a; a.push(item);
      let i = a.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (!this.less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; }
    }
    pop() {
      const a = this.a; const top = a[0]; const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && this.less(a[l], a[m])) m = l;
          if (r < a.length && this.less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[i], a[m]] = [a[m], a[i]]; i = m;
        }
      }
      return top;
    }
  }

  /* Each generator yields { visit, frontier, side } once per expanded cell and
   * returns { path, cost } or null when the end is unreachable. */
  function* bfs(g) {
    const n = g.cols * g.rows, prev = new Int32Array(n).fill(-1), seen = new Uint8Array(n);
    const q = [g.start]; seen[g.start] = 1;
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (u === g.end) { yield { visit: u, frontier: [] }; return buildPath(g, prev, u); }
      const fr = [];
      for (const [v] of neighbors(g, u)) if (!seen[v]) { seen[v] = 1; prev[v] = u; q.push(v); fr.push(v); }
      yield { visit: u, frontier: fr };
    }
    return null;
  }

  function* dfs(g) {
    const n = g.cols * g.rows, prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const st = [g.start];
    while (st.length) {
      const u = st.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === g.end) { yield { visit: u, frontier: [] }; return buildPath(g, prev, u); }
      const fr = [];
      const nb = neighbors(g, u);
      for (let k = nb.length - 1; k >= 0; k--) {
        const v = nb[k][0];
        if (!done[v]) { prev[v] = u; st.push(v); fr.push(v); }
      }
      yield { visit: u, frontier: fr };
    }
    return null;
  }

  function* bestFirst(g, prio) {
    const n = g.cols * g.rows, prev = new Int32Array(n).fill(-1), dist = new Float64Array(n).fill(Infinity), closed = new Uint8Array(n);
    const heap = new Heap();
    let tick = 0;
    dist[g.start] = 0;
    heap.push({ p: prio(0, g.start), t: 0, i: g.start, seq: tick++ });
    while (heap.size) {
      const { i: u } = heap.pop();
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === g.end) { yield { visit: u, frontier: [] }; return buildPath(g, prev, u); }
      const fr = [];
      for (const [v, c] of neighbors(g, u)) {
        if (closed[v]) continue;
        const nd = dist[u] + c;
        if (nd < dist[v] - 1e-9) {
          dist[v] = nd; prev[v] = u;
          const p = prio(nd, v);
          heap.push({ p, t: p - nd, i: v, seq: tick++ });
          fr.push(v);
        }
      }
      yield { visit: u, frontier: fr };
    }
    return null;
  }

  const dijkstra = (g) => bestFirst(g, (d) => d);
  const astar = (g, hk) => { const h = heuristicFn(g, hk); return bestFirst(g, (d, v) => d + h(v)); };

  function* greedy(g, hk) {
    const h = heuristicFn(g, hk);
    const n = g.cols * g.rows, prev = new Int32Array(n).fill(-1), seen = new Uint8Array(n);
    const heap = new Heap();
    let tick = 0;
    heap.push({ p: h(g.start), t: tick++, i: g.start });
    seen[g.start] = 1;
    while (heap.size) {
      const { i: u } = heap.pop();
      if (u === g.end) { yield { visit: u, frontier: [] }; return buildPath(g, prev, u); }
      const fr = [];
      for (const [v] of neighbors(g, u)) if (!seen[v]) { seen[v] = 1; prev[v] = u; heap.push({ p: h(v), t: tick++, i: v }); fr.push(v); }
      yield { visit: u, frontier: fr };
    }
    return null;
  }

  function* bidirectional(g) {
    const n = g.cols * g.rows;
    if (g.start === g.end) { yield { visit: g.start, frontier: [], side: 0 }; return finishPath(g, [g.start]); }
    const prev = [new Int32Array(n).fill(-1), new Int32Array(n).fill(-1)];
    const seen = [new Uint8Array(n), new Uint8Array(n)];
    const dist = [new Int32Array(n), new Int32Array(n)];
    const q = [[g.start], [g.end]];
    const head = [0, 0];
    seen[0][g.start] = 1; seen[1][g.end] = 1;
    const join = (meet) => {
      const a = [];
      for (let v = meet; v !== -1; v = prev[0][v]) a.push(v);
      a.reverse();
      for (let v = prev[1][meet]; v !== -1; v = prev[1][v]) a.push(v);
      return finishPath(g, a);
    };
    while (head[0] < q[0].length && head[1] < q[1].length) {
      for (let side = 0; side < 2; side++) {
        const other = 1 - side;
        // Expand one whole layer per side so the meeting point gives a shortest path.
        const layerEnd = q[side].length;
        let meet = -1;
        while (head[side] < layerEnd) {
          const u = q[side][head[side]++];
          const fr = [];
          for (const [v] of neighbors(g, u)) {
            if (seen[side][v]) continue;
            seen[side][v] = 1; prev[side][v] = u; dist[side][v] = dist[side][u] + 1; q[side].push(v); fr.push(v);
            if (seen[other][v] && (meet === -1 || dist[other][v] < dist[other][meet])) meet = v;
          }
          yield { visit: u, frontier: fr, side };
        }
        if (meet !== -1) return join(meet);
      }
    }
    return null;
  }

  const ALGORITHMS = {
    astar: { name: 'A*', weighted: true, optimal: 'Shortest when the heuristic never overestimates', run: astar, usesHeuristic: true },
    dijkstra: { name: 'Dijkstra', weighted: true, optimal: 'Always finds the cheapest path', run: dijkstra },
    bfs: { name: 'Breadth-first search', weighted: false, optimal: 'Fewest steps; ignores weights', run: bfs },
    bidir: { name: 'Bidirectional BFS', weighted: false, optimal: 'Fewest steps; ignores weights', run: bidirectional },
    greedy: { name: 'Greedy best-first', weighted: false, optimal: 'Fast but no guarantee', run: greedy, usesHeuristic: true },
    dfs: { name: 'Depth-first search', weighted: false, optimal: 'Finds a path, rarely a short one', run: dfs },
  };

  /* Run to completion; returns { visited, result, order }. */
  function solve(g, key, hk) {
    const it = ALGORITHMS[key].run(g, hk);
    const order = [];
    for (;;) {
      const r = it.next();
      if (r.done) return { visited: order.length, result: r.value, order };
      order.push(r.value);
    }
  }

  /* ---------- mazes (need odd cols and rows) ---------- */
  function shuffle(a, rand) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function roomCells(cols, rows) {
    const out = [];
    for (let y = 1; y < rows - 1; y += 2) for (let x = 1; x < cols - 1; x += 2) out.push([x, y]);
    return out;
  }
  function solid(cols, rows) { return new Uint8Array(cols * rows).fill(1); }

  function mazeBacktracker(cols, rows, rand = Math.random) {
    const w = solid(cols, rows);
    const st = [[1, 1]];
    w[cols + 1] = 0;
    while (st.length) {
      const [x, y] = st[st.length - 1];
      const opts = ORTHO.map(([dx, dy]) => [x + 2 * dx, y + 2 * dy, dx, dy])
        .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && w[ny * cols + nx]);
      if (!opts.length) { st.pop(); continue; }
      const [nx, ny, dx, dy] = opts[Math.floor(rand() * opts.length)];
      w[(y + dy) * cols + x + dx] = 0;
      w[ny * cols + nx] = 0;
      st.push([nx, ny]);
    }
    return w;
  }

  function mazePrim(cols, rows, rand = Math.random) {
    const w = solid(cols, rows);
    const inMaze = new Uint8Array(cols * rows);
    const frontier = [];
    const inFront = new Uint8Array(cols * rows);
    const addFrontier = (x, y) => {
      for (const [dx, dy] of ORTHO) {
        const nx = x + 2 * dx, ny = y + 2 * dy;
        if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1) {
          const j = ny * cols + nx;
          if (!inMaze[j] && !inFront[j]) { inFront[j] = 1; frontier.push([nx, ny]); }
        }
      }
    };
    inMaze[cols + 1] = 1; w[cols + 1] = 0;
    addFrontier(1, 1);
    while (frontier.length) {
      const k = Math.floor(rand() * frontier.length);
      const [x, y] = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      const links = ORTHO.filter(([dx, dy]) => {
        const nx = x + 2 * dx, ny = y + 2 * dy;
        return nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && inMaze[ny * cols + nx];
      });
      const [dx, dy] = links[Math.floor(rand() * links.length)];
      w[(y + dy) * cols + x + dx] = 0;
      w[y * cols + x] = 0;
      inMaze[y * cols + x] = 1;
      addFrontier(x, y);
    }
    return w;
  }

  function mazeKruskal(cols, rows, rand = Math.random) {
    const w = solid(cols, rows);
    const parent = new Int32Array(cols * rows).map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const edges = [];
    for (const [x, y] of roomCells(cols, rows)) {
      w[y * cols + x] = 0;
      if (x + 2 < cols - 1) edges.push([x, y, x + 2, y]);
      if (y + 2 < rows - 1) edges.push([x, y, x, y + 2]);
    }
    shuffle(edges, rand);
    for (const [x1, y1, x2, y2] of edges) {
      const a = find(y1 * cols + x1), b = find(y2 * cols + x2);
      if (a === b) continue;
      parent[a] = b;
      w[((y1 + y2) / 2) * cols + (x1 + x2) / 2] = 0;
    }
    return w;
  }

  function mazeDivision(cols, rows, rand = Math.random) {
    const w = new Uint8Array(cols * rows);
    for (let x = 0; x < cols; x++) { w[x] = 1; w[(rows - 1) * cols + x] = 1; }
    for (let y = 0; y < rows; y++) { w[y * cols] = 1; w[y * cols + cols - 1] = 1; }
    const pick = (lo, hi) => lo + 2 * Math.floor(rand() * ((hi - lo) / 2 + 1));
    const stack = [[1, 1, cols - 2, rows - 2]];
    while (stack.length) {
      const [x0, y0, x1, y1] = stack.pop();
      const wdt = x1 - x0, hgt = y1 - y0;
      if (wdt < 2 || hgt < 2) continue;
      const horizontal = hgt > wdt ? true : wdt > hgt ? false : rand() < 0.5;
      if (horizontal) {
        const y = pick(y0 + 1, y1 - 1);
        const gap = pick(x0, x1);
        for (let x = x0; x <= x1; x++) if (x !== gap) w[y * cols + x] = 1;
        stack.push([x0, y0, x1, y - 1], [x0, y + 1, x1, y1]);
      } else {
        const x = pick(x0 + 1, x1 - 1);
        const gap = pick(y0, y1);
        for (let y = y0; y <= y1; y++) if (y !== gap) w[y * cols + x] = 1;
        stack.push([x0, y0, x - 1, y1], [x + 1, y0, x1, y1]);
      }
    }
    return w;
  }

  function scatter(cols, rows, density, rand = Math.random) {
    const w = new Uint8Array(cols * rows);
    for (let i = 0; i < w.length; i++) w[i] = rand() < density ? 1 : 0;
    return w;
  }

  const MAZES = {
    backtracker: { name: 'Recursive backtracker', run: mazeBacktracker },
    prim: { name: "Prim's algorithm", run: mazePrim },
    kruskal: { name: "Kruskal's algorithm", run: mazeKruskal },
    division: { name: 'Recursive division', run: mazeDivision },
  };

  const api = { makeGrid, neighbors, HEURISTICS, ALGORITHMS, solve, MAZES, scatter, stepCost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pathing = api;
})(typeof window !== 'undefined' ? window : globalThis);
