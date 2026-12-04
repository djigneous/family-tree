/* Tidy family-tree layout.
   Rows (generations) keep the curated left-to-right order (p.o). Within that order, x positions are the
   exact solution of one convex problem instead of an iterative nudge:
     minimise   sum w * (child centre - centre of its parents' connector)^2        (kids centred under parents, parents over kids)
              + sum ws * (spouse gap - ideal spouse gap)^2                          (spouses sit together at one consistent gap)
              + sum eps * (neighbour gap - minimum gap)^2                           (gentle compaction so there are no holes)
     subject to neighbour gap >= minimum gap for every adjacent pair in a row       (no overlaps; even, consistent separation)
   Solved with Hildreth's dual coordinate ascent on a Cholesky-inverted Hessian (about 180 variables, a few ms).
   Pure functions: usable in the browser (window.TreeLayout) and in node for tests. */
(function (root) {
"use strict";
function compute(people, o) {
  o = Object.assign({ W: 200, SP: 36, GAP: 28, GROUP: 60, WK: 1, WS: 40, EPS: 0.04 }, o || {});
  const byId = {}; people.forEach(p => byId[p.id] = p);
  const vis = id => !!byId[id];
  const isCouple = (a, b) => a.spouses.includes(b.id) || b.spouses.includes(a.id) || a.partners.includes(b.id) || b.partners.includes(a.id);
  const vpar = p => p.parents.filter(vis);
  const rows = {};
  people.forEach(p => (rows[p.gen] = rows[p.gen] || []).push(p));
  const gens = Object.keys(rows).map(Number).sort((a, b) => a - b);
  gens.forEach(g => rows[g].sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1)));
  if (o.reorder !== false) reduceCrossings(rows, gens, byId, isCouple);
  const idx = {}; people.forEach((p, i) => idx[p.id] = i);
  const n = people.length;
  const need = (a, b) => {
    if (isCouple(a, b)) return o.W + o.SP;
    const pa = vpar(a), pb = vpar(b);
    return pa.some(q => pb.includes(q)) ? o.W + o.GAP : o.W + o.GROUP;
  };
  // Hessian H and linear term c for  1/2 x'Hx - c'x
  const H = Array.from({ length: n }, () => new Float64Array(n)), c = new Float64Array(n);
  const addTerm = (terms, target, w) => {            // w * (sum a_i x_i - target)^2
    for (const [i, ai] of terms) { c[i] += w * ai * target; for (const [j, aj] of terms) H[i][j] += w * ai * aj; }
  };
  // initial packed positions (also a very weak anchor so H is positive definite)
  const x0 = new Float64Array(n);
  gens.forEach(g => { const r = rows[g]; let x = 0; r.forEach((p, i) => { if (i) x += need(r[i - 1], p); x0[idx[p.id]] = x; }); const m = x0[idx[r[r.length - 1].id]] / 2; r.forEach(p => x0[idx[p.id]] -= m); });
  for (let i = 0; i < n; i++) addTerm([[i, 1]], x0[i], 1e-5);
  const cons = []; // x[b] - x[a] >= d
  gens.forEach(g => {
    const r = rows[g];
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], d = need(a, b), ia = idx[a.id], ib = idx[b.id];
      cons.push([ia, ib, d]);
      addTerm([[ib, 1], [ia, -1]], d, isCouple(a, b) ? o.WS : o.EPS);
    }
  });
  const group = p => parentGroup(p, byId);
  people.forEach(p => {
    const gr = group(p); if (!gr.length) return;
    const terms = [[idx[p.id], 1]];
    gr.forEach(q => terms.push([idx[q], -1 / gr.length]));
    addTerm(terms, 0, o.WK);
  });
  // Cholesky of H, then Hinv columns on demand
  const L = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = H[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(s) : s / L[j][j];
  }
  const solve = b => {
    const y = new Float64Array(n), x = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
    return x;
  };
  const x = solve(c);                                  // unconstrained optimum
  const m = cons.length, lam = new Float64Array(m);
  // columns of Hinv needed for constraint directions: Hinv (e_b - e_a)
  const dir = cons.map(([a, b]) => { const e = new Float64Array(n); e[b] = 1; e[a] = -1; return solve(e); });
  const den = cons.map(([a, b], j) => dir[j][b] - dir[j][a]);
  for (let sweep = 0; sweep < 6000; sweep++) {
    let worst = 0;
    for (let j = 0; j < m; j++) {
      const [a, b, d] = cons[j], viol = d - (x[b] - x[a]);
      let dl = viol / den[j];
      if (lam[j] + dl < 0) dl = -lam[j];
      if (dl) { lam[j] += dl; const dj = dir[j]; for (let k = 0; k < n; k++) x[k] += dj[k] * dl; }
      if (viol > worst) worst = viol;
    }
    if (worst < 0.01 && sweep > 3) break;
  }
  const out = {}; people.forEach(p => out[p.id] = x[idx[p.id]]);
  return { x: out, rows, gens };
}
/* Crossing reduction that respects the curated order: only whole couple-blocks swap with a neighbouring block
   (or a two-person couple flips), and only when that strictly lowers the number of crossing parent-child connectors. */
function reduceCrossings(rows, gens, byId, isCouple) {
  const pos = {};
  const refresh = () => gens.forEach(g => rows[g].forEach((p, i) => pos[p.id] = i));
  const edges = [];                                     // [parent row, child row, group ids, child id, group key]
  Object.values(byId).forEach(p => { const gr = parentGroup(p, byId); if (gr.length) edges.push({ ya: byId[gr[0]].gen, yb: p.gen, gr, c: p.id, key: gr.join("+") }); });
  const byRows = {}; edges.forEach(e => (byRows[e.ya + ":" + e.yb] = byRows[e.ya + ":" + e.yb] || []).push(e));
  const groupsOf = Object.values(byRows);
  const cost = list => {                                 // crossings among edge lists touching the given rows
    let n = 0;
    for (const L of list) {
      const a = L.map(e => e.gr.reduce((s, q) => s + pos[q], 0) / e.gr.length), b = L.map(e => pos[e.c]);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++)
        if (L[i].key !== L[j].key && (a[i] - a[j]) * (b[i] - b[j]) < 0) n++;
    }
    return n;
  };
  const total = () => cost(groupsOf);
  const blocksOf = r => { const out = []; r.forEach((p, i) => { if (i && isCouple(r[i - 1], p)) out[out.length - 1].push(p); else out.push([p]); }); return out; };
  const moves = (bl, k) => {
    const t = [];
    if (k + 1 < bl.length) t.push(bl.slice(0, k).concat([bl[k + 1], bl[k]], bl.slice(k + 2)));
    if (bl[k].length === 2) t.push(bl.slice(0, k).concat([[bl[k][1], bl[k][0]]], bl.slice(k + 1)));
    return t;
  };
  const snap = () => gens.map(g => rows[g].slice());
  const restore = s => { gens.forEach((g, i) => rows[g] = s[i]); refresh(); };
  // greedy strict-improvement pass over the chosen rows; returns the new total
  const greedy = (list, base) => {
    for (let pass = 0; pass < 6; pass++) {
      let improved = false;
      for (const g of list) {
        if (!rows[g]) continue;
        for (let k = 0; ; k++) {
          const bl = blocksOf(rows[g]); if (k >= bl.length) break;
          const old = rows[g];
          for (const t of moves(bl, k)) {
            rows[g] = [].concat(...t); refresh();
            const c = total();
            if (c < base) { base = c; improved = true; break; }
            rows[g] = old; refresh();
          }
        }
      }
      if (!improved) break;
    }
    return base;
  };
  refresh();
  let base = greedy(gens, total());
  // second stage: a move that is neutral or worse on its own may pay off once the neighbouring rows re-settle
  for (let pass = 0; pass < 4 && base > 0; pass++) {
    let improved = false;
    for (const g of gens) {
      for (let k = 0; ; k++) {
        const bl = blocksOf(rows[g]); if (k >= bl.length) break;
        for (const t of moves(bl, k)) {
          const s0 = snap();
          rows[g] = [].concat(...t); refresh();
          const c = greedy([g - 1, g + 1, g - 2, g + 2], total());
          if (c < base) { base = c; improved = true; break; }
          restore(s0);
        }
      }
    }
    if (!improved) break;
  }
}
/* Lane (height) for each family's horizontal bus so that overlapping buses never merge and the fewest
   lines cross: lane 0 is nearest the children. fams: [{sx, kx: [child centre xs]}]; sets f.lane. */
function assignLanes(fams, maxLane) {
  maxLane = maxLane == null ? 4 : maxLane;
  fams.forEach(f => { f.lo = Math.min(f.sx, ...f.kx); f.hi = Math.max(f.sx, ...f.kx); f.lane = 0; });
  const inside = (x, f) => x > f.lo + 1 && x < f.hi - 1;
  const above = (f, g) => (inside(g.sx, f) ? 1 : 0) + f.kx.filter(x => inside(x, g)).length;   // crossings if f's bus sits above g's
  const need = [];                                       // [higher, lower]
  for (let i = 0; i < fams.length; i++) for (let j = i + 1; j < fams.length; j++) {
    const f = fams[i], g = fams[j];
    if (f.hi + 10 < g.lo || g.hi + 10 < f.lo) continue;
    const a = above(f, g), b = above(g, f);
    if (a < b) need.push([f, g]); else if (b < a) need.push([g, f]); else need.push(f.lo <= g.lo ? [g, f] : [f, g]);
  }
  for (let it = 0; it < 60; it++) {
    let moved = false;
    for (const [hi, lo] of need) if (hi.lane <= lo.lane && hi.lane < maxLane) { hi.lane = lo.lane + 1; moved = true; }
    if (!moved) break;
  }
  return fams;
}
/* The people whose marriage line a child's connector drops from (shared by layout and drawing). */
function parentGroup(p, byId) {
  const ps = p.parents.filter(q => byId[q]);
  if (!ps.length) return [];
  const step = (p.stepParents || []).find(q => byId[q] && ps.length === 1 && byId[q].spouses.includes(ps[0]));
  return step ? [ps[0], step] : ps;
}
root.TreeLayout = { compute, parentGroup, assignLanes };
if (typeof module !== "undefined") module.exports = root.TreeLayout;
})(typeof window !== "undefined" ? window : globalThis);
