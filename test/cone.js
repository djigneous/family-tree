/* cone.js: standalone 3D "cone" view of the family tree (cone.html). Canvas 2D with perspective projection and pre-rendered card sprites.
   Same question gate as index.html (same hash, same storage key); data.json is only fetched after the gate opens.
   Privacy: living people show name and home state only (no dates, places, notes, sources, role). */
(() => {
"use strict";
const KEY = "grim-family-unlocked";
const EXPECTED = "c6b438b0c071b0875f3579207f8391b6a60e1319b25832a0ad3fe4bc0a5ae7ea";
const SPIN_KEY = "grim-cone-spin";
const MAILTO = "mailto:tom@thomasgrim.com?subject=" + encodeURIComponent("Family tree: correction or addition");
const $ = s => document.querySelector(s);
const html = document.documentElement;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPI = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeO = t => 1 - Math.pow(1 - t, 3);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- gate (same logic as gate.js; that file loads the tree app, so the check is repeated here) ---------- */
async function sha256hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}
let started = false;
function unlock() {
  html.classList.add("unlocked");
  const gate = $("#gate"), app = $("#app");
  if (gate) gate.hidden = true;
  if (app) app.hidden = false;
  if (!started) { started = true; fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(init); }
}
(function gateInit() {
  let stored = "";
  try { stored = localStorage.getItem(KEY) || ""; } catch (e) {}
  if (stored === EXPECTED) { unlock(); return; }
  const input = $("#gate-answer"), btn = $("#gate-go"), err = $("#gate-err");
  if (!input || !btn) return;
  async function submit() {
    const hash = await sha256hex(input.value.trim().toLowerCase());
    if (hash === EXPECTED) { try { localStorage.setItem(KEY, hash); } catch (e) {} unlock(); return; }
    if (err) { err.hidden = false; err.textContent = "That's not it"; }
    input.focus(); input.select();
  }
  btn.addEventListener("click", submit);
  input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
  input.focus();
})();

/* ---------- model ---------- */
const CW = 150, CH = 78, GAP = 124, SPACING = 168, F = 1300, PITCH = 0.36;
const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
let D, byId = {}, kids = {}, GEN0 = 0, NG = 1, R = [], cards = [], cardById = {}, ringCards = [], ringInfo = [], edges = [], spouseLinks = [], homeId = null;

const yr = s => { const m = s && String(s).match(/\b(1[5-9]\d\d|20\d\d)\b/); return m ? m[1] : (s ? "?" : ""); };
const dy = s => /^before/i.test(s) ? "bef. " + yr(s) : yr(s);
const span = p => p.living ? "" : (p.born || p.died) ? `${p.born ? yr(p.born) : "?"} – ${p.died ? dy(p.died) : "?"}` : "dates unknown";

function layout() {
  const ppl = D.people;
  GEN0 = Math.min(...ppl.map(p => p.gen)); NG = Math.max(...ppl.map(p => p.gen)) - GEN0 + 1;
  const rings = Array.from({ length: NG }, () => []);
  ppl.forEach(p => { byId[p.id] = p; kids[p.id] = []; });
  ppl.forEach(p => p.parents.forEach(q => { if (kids[q]) kids[q].push(p.id); }));
  ppl.forEach(p => rings[p.gen - GEN0].push(p));
  const ord = (a, b) => (byId[a].o - byId[b].o) || (a < b ? -1 : 1);
  Object.keys(kids).forEach(k => kids[k].sort(ord));
  // radii: each ring wide enough for its cards, a gentle cone slope, never narrower than the ring above
  R = rings.map((r, i) => Math.max(r.length * SPACING / TAU, 150 + i * 46));
  for (let i = NG - 2; i >= 0; i--) R[i] = Math.max(R[i], R[i + 1] - 78);
  for (let i = 1; i < NG; i++) R[i] = Math.max(R[i], R[i - 1] + 14);
  // desired angle from a leaf-order sweep (tidy-tree style): leaves take slots in DFS order, parents sit above their children
  const slot = {}; let leaves = 0;
  const visit = id => {
    if (slot[id] !== undefined) return slot[id];
    slot[id] = -1;
    const ks = kids[id].filter(k => slot[k] === undefined || slot[k] >= 0);
    if (!ks.length) { slot[id] = leaves++; return slot[id]; }
    const v = ks.map(visit).filter(x => x >= 0);
    slot[id] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : leaves++;
    return slot[id];
  };
  const roots = ppl.filter(p => !p.parents.length).sort((a, b) => (a.gen - b.gen) || ord(a.id, b.id));
  roots.forEach(p => visit(p.id));
  ppl.forEach(p => visit(p.id));
  const homeP = byId[D.home] || ppl[0]; homeId = homeP.id;
  const fin = {}; // final angle per person, filled ring by ring so children line up under their parents
  const cmean = list => { let sx = 0, sy = 0; list.forEach(a => { sx += Math.cos(a); sy += Math.sin(a); }); return Math.atan2(sy, sx); };
  rings.forEach((r, i) => {
    const want = {};
    r.forEach(p => { const ps = p.parents.filter(q => fin[q] !== undefined); want[p.id] = ps.length ? cmean(ps.map(q => fin[q])) : null; });
    r.forEach(p => {
      if (want[p.id] !== null) return;
      const sp = p.spouses.concat(p.partners || []).map(q => byId[q]).find(q => q && q.gen === p.gen && want[q.id] !== null && want[q.id] !== undefined);
      want[p.id] = sp ? want[sp.id] : (slot[p.id] / Math.max(1, leaves)) * TAU;
    });
    // couples sit together: both take the circular mean of their own pull
    const pulled = {};
    r.forEach(p => { const mates = p.spouses.concat(p.partners || []).map(q => byId[q]).filter(q => q && q.gen === p.gen && want[q.id] !== undefined); pulled[p.id] = mates.length ? cmean([want[p.id]].concat(mates.map(q => want[q.id]))) : want[p.id]; });
    r.forEach(p => { want[p.id] = pulled[p.id]; });
    const items = r.map(p => ({ p, a: want[p.id], d: want[p.id] }));
    items.forEach((it, k) => { it.a += k * 1e-6; });
    items.sort((x, y) => wrapPI(x.a) - wrapPI(y.a) || ord(x.p.id, y.p.id));
    items.forEach(it => { it.a = wrapPI(it.a); it.d = it.a; });
    items.sort((x, y) => x.a - y.a || ord(x.p.id, y.p.id));
    const n = items.length; if (n > 1) {
      const gap = Math.min(SPACING / R[i], TAU / n * .98);
      for (let k = 0; k < 900; k++) {
        for (let m = 0; m < n; m++) {
          const j = (m + 1) % n; let d = items[j].a - items[m].a; if (j === 0) d += TAU;
          if (d < gap) { const push = (gap - d) / 2; items[m].a -= push; items[j].a += push; }
        }
        if (k < 600) items.forEach(it => { it.a += wrapPI(it.d - it.a) * .01; });
      }
    }
    items.forEach(it => { fin[it.p.id] = it.a; });
    items.sort((x, y) => x.a - y.a);
    ringCards[i] = items.map((it, idx) => {
      const c = { p: it.p, id: it.p.id, i, a: wrapPI(it.a), idx, img: null, blur: null, vis: false, q: [0, 0, 0, 0, 0, 0, 0, 0], A: 0, f: 0, rel: false, depth: 0, S: 1, b: 0, sx: new Float64Array(10), sy: new Float64Array(10), bx: new Float64Array(10), by: new Float64Array(10) };
      cards.push(c); cardById[c.id] = c; return c;
    });
    ringCards[i].sort((x, y) => x.a - y.a);
    ringCards[i].forEach((c, k) => { c.idx = k; });
    const ys = r.filter(p => !p.living).map(p => parseInt(yr(p.born), 10)).filter(Boolean);
    ringInfo[i] = { n, lo: ys.length ? Math.min(...ys) : 0, hi: ys.length ? Math.max(...ys) : 0 };
  });
  // edges
  ppl.forEach(p => p.parents.forEach(q => { const a = cardById[q], b = cardById[p.id]; if (a && b && a.i < b.i) edges.push({ a, b, dash: !!(p.dashedParent || p.confidence === "POSSIBLE" || byId[q].confidence === "POSSIBLE") }); }));
  const seen = new Set();
  ppl.forEach(p => p.spouses.concat(p.partners || []).forEach(q => {
    const a = cardById[p.id], b = cardById[q]; if (!b || a.i !== b.i) return;
    const k = [p.id, q].sort().join("|"); if (seen.has(k)) return; seen.add(k); spouseLinks.push({ a, b });
  }));
}

/* ---------- theme colours + sprites ---------- */
let pal = {}, SC = 2;
const hex2 = h => { h = h.trim().replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
const mixHex = (a, b, t) => { const A = hex2(a), B = hex2(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const rgba = (h, a) => { const c = hex2(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
function readPal() {
  const cs = getComputedStyle(html), g = n => (cs.getPropertyValue(n) || "").trim();
  pal = { bg: g("--bg") || "#fff", card: g("--card") || "#fff", card2: g("--card2"), line: g("--line"), ink: g("--ink"), muted: g("--muted"), gold: g("--gold"), gold2: g("--gold2"),
    live: g("--live"), liveInk: g("--live-ink"), warn: g("--warn"), bad: g("--bad"), mix: parseFloat(g("--branch-mix")) / 100 || 1, dark: html.classList.contains("theme-dark") };
}
const bcol = p => { const b = (D.branches.find(x => x.id === p.branch) || {}).color || "#999"; return pal.mix >= 1 ? b : mixHex(b, "#000000", 1 - pal.mix); };
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function wrapText(g, text, maxW, maxLines) {
  const words = text.split(/\s+/), lines = []; let cur = "";
  for (let i = 0; i < words.length; i++) {
    const t = cur ? cur + " " + words[i] : words[i];
    if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = words[i]; }
  }
  lines.push(cur);
  if (lines.length > maxLines) { const rest = lines.slice(maxLines - 1).join(" "); lines.length = maxLines - 1; lines.push(rest); }
  const last = lines.length - 1;
  if (lines.length && g.measureText(lines[last]).width > maxW) { let s = lines[last]; while (s.length > 1 && g.measureText(s + "…").width > maxW) s = s.slice(0, -1); lines[last] = s.trimEnd() + "…"; }
  return lines;
}
function spriteFor(c) {
  const p = c.p, cv = document.createElement("canvas"); cv.width = Math.round(CW * SC); cv.height = Math.round(CH * SC);
  const g = cv.getContext("2d"); g.scale(cv.width / CW, cv.height / CH);
  rr(g, .5, .5, CW - 1, CH - 1, 11); g.fillStyle = rgba(pal.card, .94); g.fill();
  g.save(); g.clip(); g.fillStyle = bcol(p); g.fillRect(0, 0, 4.5, CH); g.restore();
  g.lineWidth = 1; g.strokeStyle = pal.line; if (p.placeholder) g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]);
  g.fillStyle = p.placeholder ? pal.muted : pal.ink; g.textBaseline = "alphabetic";
  g.font = '600 14px Fraunces, Georgia, "Times New Roman", serif';
  const lines = wrapText(g, p.name, CW - 30, 2), y0 = lines.length === 1 ? 31 : 25;
  lines.forEach((l, k) => g.fillText(l, 16, y0 + k * 17));
  g.font = '500 10.5px Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
  if (p.living) {
    rr(g, 16, CH - 25, 44, 15, 7.5); g.fillStyle = pal.live; g.fill();
    g.fillStyle = pal.liveInk; g.font = '700 8.5px Inter, system-ui, sans-serif'; g.textAlign = "center"; g.fillText("LIVING", 38, CH - 14.5); g.textAlign = "left";
    if (p.state) { g.fillStyle = pal.muted; g.font = '500 10.5px Inter, system-ui, sans-serif'; g.fillText(p.state, 67, CH - 13); }
  } else {
    g.fillStyle = pal.muted; g.fillText(p.placeholder ? "" : span(p), 16, CH - 13);
    if (p.confidence && p.confidence !== "CONFIRMED") {
      g.font = '700 8.5px Inter, system-ui, sans-serif'; g.textAlign = "right"; g.fillStyle = p.confidence === "POSSIBLE" ? pal.bad : pal.warn;
      g.fillText(p.confidence === "LEGEND" ? "LEGEND" : p.confidence, CW - 12, CH - 13); g.textAlign = "left";
    }
  }
  return cv;
}
function blurOf(img) {
  const w = img.width, h = img.height, a = document.createElement("canvas");
  a.width = Math.max(8, (w / 7) | 0); a.height = Math.max(5, (h / 7) | 0);
  const ag = a.getContext("2d"); ag.imageSmoothingQuality = "high"; ag.drawImage(img, 0, 0, a.width, a.height);
  const b = document.createElement("canvas"); b.width = a.width * 2; b.height = a.height * 2;
  const bg = b.getContext("2d"); bg.imageSmoothingQuality = "high"; bg.drawImage(a, 0, 0, b.width, b.height);
  return b;
}
function buildSprites() {
  readPal();
  cards.forEach(c => { c.img = spriteFor(c); c.blur = blurOf(c.img); });
}

/* ---------- state ---------- */
const view = { rot: 0, fi: 0, zoom: 1, vrot: 0, vfi: 0 };
let cv, ctx, W = 0, H = 0, dpr = 1, S0 = 1, raf = 0, last = 0, tween = null, drag = null, pinch = null, selId = null, hoverId = null, frontId = null, selF = 0, panelF = 0;
let panelOpen = false, chip = null, spinOn = false, lastInput = 0, needSettle = false, introT = null, liveTimer = 0, settleTimer = 0;
const ptrs = new Map();
const AUTO = 0.075;
let camS = 1, dcam = 1000, Z1f = 0, Y1f = 0, cx = 0, cy = 0, cr = 1, sr = 0, PX = 0, PY = 0, PD = 0, Rf = 300;

function proj(X, Y, Z) {
  const x2 = X * cr + Z * sr, z2 = -X * sr + Z * cr, y1 = Y * cp - z2 * sp, z1 = z2 * cp + Y * sp;
  let d = dcam - (z1 - Z1f); if (d < 40) d = 40;
  const k = F / d; PX = cx + k * x2; PY = cy - k * (y1 - Y1f); PD = d;
}
const Rs = r => { r = clamp(r, -.5, NG - .5); const lo = Math.floor(r), f = r - lo; const a = lo < 0 ? R[0] - (R[1] - R[0]) / 2 : R[Math.min(lo, NG - 1)], b = lo + 1 > NG - 1 ? R[NG - 1] + (R[NG - 1] - R[NG - 2]) / 2 : R[lo + 1]; return Math.max(60, lerp(a, b, f)); };
const slopeOf = i => { const a = R[Math.min(i, NG - 2)], b = R[Math.min(i + 1, NG - 1)]; return b - a; };
function faceAlpha(f) { return f >= .5 ? 1 : f > -.15 ? lerp(.34, 1, smooth(-.15, .5, f)) : lerp(.1, .34, smooth(-1, -.15, f)); }

function sideMode() { return W >= 900 || (H < 520 && W > H); }
function resize() {
  const r = cv.parentNode.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
  dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const portrait = H > W; let px;
  if (W < 760 && portrait) px = clamp(W * .4, 140, 190); else if (H < 520) px = clamp(H * .36, 120, 160); else px = clamp(Math.min(W * .17, H * .22), 140, 210);
  S0 = px / CW;
  const want = clamp(S0 * dpr * 1.08, 1.6, 2.6);
  if (cards.length && Math.abs(want - SC) / SC > .22) { SC = want; buildSprites(); } else if (!cards[0] || !cards[0].img) SC = want;
  kick();
}

function ringAt(i) { return ringCards[clamp(i, 0, NG - 1)]; }
function frontCard() {
  const ring = ringAt(Math.round(view.fi)); let best = null, bd = 9;
  for (const c of ring) { const d = Math.abs(wrapPI(c.a + view.rot)); if (d < bd) { bd = d; best = c; } }
  return best;
}
function tweenTo(o, dur) {
  const t = { t: 0, dur: Math.max(.01, dur), rot0: view.rot, fi0: view.fi, z0: view.zoom, rot1: o.rot !== undefined ? view.rot + wrapPI(o.rot - view.rot) : view.rot,
    fi1: o.fi !== undefined ? o.fi : view.fi, z1: o.zoom !== undefined ? o.zoom : view.zoom, ease: o.ease || easeIO };
  if (o.rotRaw !== undefined) t.rot1 = o.rotRaw;
  view.vrot = view.vfi = 0; tween = t; kick();
}
function flyTo(id, dur) {
  const c = cardById[id]; if (!c) return;
  const dRot = Math.abs(wrapPI(-c.a - view.rot)), dFi = Math.abs(c.i - view.fi);
  tweenTo({ rot: -c.a, fi: c.i }, dur || clamp(.55 + dRot * .35 + dFi * .06, .55, 1.4));
}
function stepCard(dir) {
  const ring = ringAt(Math.round(view.fi)), cur = frontCard(); if (!cur) return;
  const n = ring.length, nxt = ring[(cur.idx + dir + n) % n];
  // when the front card isn't centred yet, the first press centres it
  const off = wrapPI(cur.a + view.rot);
  const target = (Math.abs(off) > .03 && Math.sign(off) === -dir) ? cur : nxt;
  tweenTo({ rot: -target.a, fi: Math.round(view.fi) }, .45); noteInput();
}
function stepRing(dir) {
  const ni = clamp(Math.round(view.fi) + dir, 0, NG - 1), ring = ringAt(ni), cur = frontCard();
  let best = ring[0], bd = 9; ring.forEach(c => { const d = Math.abs(wrapPI(c.a - (cur ? cur.a : -view.rot))); if (d < bd) { bd = d; best = c; } });
  tweenTo({ fi: ni, rot: -best.a }, .55); noteInput();
}
function noteInput() { lastInput = performance.now(); }

/* ---------- drawing ---------- */
const tx = new Float64Array(10), ty = new Float64Array(10), bx = new Float64Array(10), by = new Float64Array(10);
function drawStrips(img, S, alpha) {
  if (alpha < .01) return;
  ctx.globalAlpha = alpha;
  const iw = img.width, ih = img.height, sw = iw / S;
  for (let k = 0; k < S; k++) {
    const a = (tx[k + 1] - tx[k]) / sw, b = (ty[k + 1] - ty[k]) / sw, c = (bx[k] - tx[k]) / ih, d = (by[k] - ty[k]) / ih, ex = k < S - 1 ? 1 : 0;
    ctx.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * tx[k], dpr * ty[k]);
    ctx.drawImage(img, k * sw, 0, sw + ex, ih, 0, 0, sw + ex, ih);
  }
}
function setCam() {
  const zi = introT ? introT.zi : 1; camS = S0 * view.zoom * zi; dcam = F / camS;
  const fl = Math.floor(view.fi), fr = view.fi - fl;
  Rf = lerp(R[clamp(fl, 0, NG - 1)], R[clamp(fl + 1, 0, NG - 1)], fr);
  const Yf = -view.fi * GAP; Y1f = Yf * cp - Rf * sp; Z1f = Rf * cp + Yf * sp;
  cr = Math.cos(view.rot); sr = Math.sin(view.rot);
  let ox = 0, oy = 0;
  if (panelF > 0) {
    const pw = $("#cpanel").offsetWidth || 360;
    if (sideMode()) ox = -panelF * (pw + 28) / 2;
    else { const ph = $("#cpanel").offsetHeight || H * .6; oy = -panelF * clamp(ph / 2 - H * .02, 0, H * .3); }
  }
  cx = W / 2 + ox; cy = (W < 760 && H > W ? H * .47 : H * .5) + oy;
}
function drawGuides() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineWidth = 1; ctx.setLineDash([]);
  const N = 72, ink = pal.ink;
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let j = 0; j <= NG; j++) {
      const r = j - .5, Rr = Rs(r), Y = -r * GAP; let pen = false;
      for (let k = 0; k <= N; k++) {
        const phi = -Math.PI + k / N * TAU, th = phi - view.rot, front = Math.cos(phi) >= 0;
        if ((pass === 1) !== front) { pen = false; continue; }
        proj(Rr * Math.sin(th), Y, Rr * Math.cos(th));
        if (!pen) { ctx.moveTo(PX, PY); pen = true; } else ctx.lineTo(PX, PY);
      }
    }
    ctx.strokeStyle = rgba(ink, pass === 1 ? .17 : .06); ctx.stroke();
  }
  // silhouette
  ctx.beginPath();
  for (const sgn of [-1, 1]) for (let j = 0; j <= NG; j++) { const r = j - .5, Rr = Rs(r); proj(sgn * Rr, -r * GAP, 0); if (j === 0) ctx.moveTo(PX, PY); else ctx.lineTo(PX, PY); }
  ctx.strokeStyle = rgba(ink, .07); ctx.stroke();
}
function revealOf(c) { if (!introT) return 1; const s = c.i / NG * .45; return smooth(s, s + .5, introT.reveal); }
function selEdge(e) { return selId && (e.a.id === selId || e.b.id === selId); }
function drawEdges() {
  const SEG = 9;
  for (const e of edges) {
    const a = e.a, b = e.b, rA = a.i + .37, rB = b.i - .37, dth = wrapPI(b.a - a.a);
    const thm = a.a + dth * .5 + view.rot, fm = Math.cos(thm);
    let ea = .34 * faceAlpha(fm) * (1 - .55 * smooth(.35, 1.2, Math.abs(dth))) * Math.min(revealOf(a), revealOf(b));
    const vf = Math.min(Math.abs(a.i - view.fi), Math.abs(b.i - view.fi)); ea *= 1 - .6 * smooth(3, 7, vf);
    const sel = selEdge(e); if (selId) ea *= sel ? 1 : 1 - .7 * selF; if (sel) ea = Math.max(ea, .95 * selF * faceAlpha(fm));
    if (ea < .02) continue;
    ctx.beginPath();
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG, s = t * t * (3 - 2 * t), r = lerp(rA, rB, t), th = a.a + dth * s, Rr = Rs(r) + 1.5;
      proj(Rr * Math.sin(th), -r * GAP, Rr * Math.cos(th));
      if (k === 0) ctx.moveTo(PX, PY); else ctx.lineTo(PX, PY);
    }
    const col = sel ? pal.gold : bcol(b.p);
    ctx.strokeStyle = rgba(col.charAt(0) === "#" ? col : pal.muted, ea); ctx.lineWidth = sel ? 2 : .9 + .5 * Math.max(0, fm);
    ctx.setLineDash(e.dash ? [5, 5] : []); ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const l of spouseLinks) {
    const a = l.a, b = l.b; let d = wrapPI(b.a - a.a), L = a, Rr = b; if (d < 0) { L = b; Rr = a; d = -d; }
    if (d > SPACING / R[a.i] * 1.9) continue;
    const thm = L.a + d / 2 + view.rot, fm = Math.cos(thm), ea = .75 * faceAlpha(fm) * Math.min(revealOf(a), revealOf(b)) * (1 - .6 * smooth(3, 7, Math.abs(a.i - view.fi)));
    if (ea < .03) continue;
    const y = -a.i * GAP, R0 = R[a.i], hw = CW / 2;
    proj(R0 * Math.sin(L.a) + hw * Math.cos(L.a), y, R0 * Math.cos(L.a) - hw * Math.sin(L.a)); const x0 = PX, y0 = PY;
    proj(R0 * Math.sin(Rr.a) - hw * Math.cos(Rr.a), y, R0 * Math.cos(Rr.a) + hw * Math.sin(Rr.a));
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(PX, PY); ctx.strokeStyle = rgba(pal.gold, ea); ctx.lineWidth = 2; ctx.stroke();
  }
}
const order = [];
function drawCards() {
  const hw = CW / 2, hh = CH / 2; order.length = 0;
  for (const c of cards) {
    c.vis = false;
    const th = c.a, phi = th + view.rot, f = Math.cos(phi);
    let A = faceAlpha(f), b = 1 - smooth(-.05, .62, f);
    const vf = Math.abs(c.i - view.fi); A *= 1 - .5 * smooth(2.4, 5.6, vf); b = Math.max(b, .6 * smooth(3, 6.5, vf));
    A *= revealOf(c);
    if (selId && !c.rel) A *= 1 - .5 * selF;
    if (A < .02) continue;
    const Rr = R[c.i], sin = Math.sin(th), cos = Math.cos(th), Y = -c.i * GAP, dR = slopeOf(c.i), L = Math.hypot(dR, GAP), sl = dR / L, gy = GAP / L;
    const Cx = Rr * sin, Cz = Rr * cos, tX = cos, tZ = -sin, uX = -sin * sl, uY = gy, uZ = -cos * sl;
    proj(Cx, Y, Cz); const dc = PD, ccx = PX, ccy = PY;
    if (ccx < -330 || ccx > W + 330 || ccy < -220 || ccy > H + 220) continue;
    // top and bottom edge points of each strip
    proj(Cx - hw * tX + hh * uX, Y + hh * uY, Cz - hw * tZ + hh * uZ); const x0 = PX;
    proj(Cx + hw * tX + hh * uX, Y + hh * uY, Cz + hw * tZ + hh * uZ); const wpx = Math.abs(PX - x0);
    const S = f < -.1 ? 2 : clamp(Math.round(wpx / 30), 1, 7);
    for (let k = 0; k <= S; k++) {
      const u = -hw + CW * k / S;
      proj(Cx + u * tX + hh * uX, Y + hh * uY, Cz + u * tZ + hh * uZ); tx[k] = PX; ty[k] = PY;
      proj(Cx + u * tX - hh * uX, Y - hh * uY, Cz + u * tZ - hh * uZ); bx[k] = PX; by[k] = PY;
    }
    c.q[0] = tx[0]; c.q[1] = ty[0]; c.q[2] = tx[S]; c.q[3] = ty[S]; c.q[4] = bx[S]; c.q[5] = by[S]; c.q[6] = bx[0]; c.q[7] = by[0];
    c.A = A; c.f = f; c.vis = true; c.depth = dc; c.S = S; c.b = b;
    c.sx.set(tx.subarray(0, S + 1)); c.sy.set(ty.subarray(0, S + 1)); c.bx.set(bx.subarray(0, S + 1)); c.by.set(by.subarray(0, S + 1));
    order.push(c);
  }
  order.sort((p, q) => q.depth - p.depth);
  for (const c of order) {
    tx.set(c.sx); ty.set(c.sy); bx.set(c.bx); by.set(c.by);
    const sharp = c.A * (1 - c.b), soft = c.A * c.b;
    if (c.b > .04) drawStrips(c.blur, c.S, c.b > .96 ? c.A : soft);
    if (c.b < .96) drawStrips(c.img, c.S, c.b < .04 ? c.A : sharp);
  }
  ctx.globalAlpha = 1;
}
function outline(c, col, w, a) {
  const q = c.q; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = a; ctx.beginPath();
  ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath();
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.stroke(); ctx.globalAlpha = 1;
}
function drawOutlines() {
  if (selId && cardById[selId].vis) {
    for (const c of order) if (c.rel && c.id !== selId && c.f > -.2) outline(c, pal.gold, 1.5, .55 * selF * Math.min(1, c.A * 1.5));
    const s = cardById[selId]; outline(s, pal.gold, 2.5, Math.min(1, s.A * 1.4));
  }
  if (hoverId && hoverId !== selId && cardById[hoverId].vis) outline(cardById[hoverId], pal.ink, 1.5, .5);
}
function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  if (!ui.ready) return;
  setCam(); drawGuides(); drawEdges(); drawCards(); drawOutlines();
}

/* ---------- loop ---------- */
function active() {
  return !!(introT || tween || drag || pinch || Math.abs(view.vrot) > .0005 || Math.abs(view.vfi) > .0005 || (spinOn && autoOK()) || Math.abs(selF - (selId ? 1 : 0)) > .002 || Math.abs(panelF - (panelOpen ? 1 : 0)) > .002 || needSettle);
}
const autoOK = () => !panelOpen && !document.hidden && performance.now() - lastInput > 3200;
function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
function frame(now) {
  raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now;
  step(dt, now); draw(); updateHUD();
  if (active()) raf = requestAnimationFrame(frame);
}
function step(dt, now) {
  if (introT) {
    introT.t += dt; const u = clamp(introT.t / introT.dur, 0, 1), e = easeO(u);
    view.rot = lerp(introT.rot0, introT.rot1, e); view.fi = lerp(introT.fi0, introT.fi1, easeIO(u)); introT.zi = lerp(.5, 1, easeO(clamp(u * 1.15, 0, 1))); introT.reveal = easeO(clamp(u * 1.05, 0, 1));
    if (u >= 1) { introT = null; noteInput(); }
  } else if (tween) {
    tween.t += dt; const u = clamp(tween.t / tween.dur, 0, 1), e = tween.ease(u);
    view.rot = lerp(tween.rot0, tween.rot1, e); view.fi = lerp(tween.fi0, tween.fi1, e); view.zoom = lerp(tween.z0, tween.z1, e);
    if (u >= 1) { view.rot = wrapPI(view.rot); tween = null; announce(); }
  } else if (!drag && !pinch) {
    if (Math.abs(view.vrot) > .0005) { view.rot += view.vrot * dt; view.vrot *= Math.exp(-dt * 2.7); } else view.vrot = 0;
    if (Math.abs(view.vfi) > .0005) { view.fi += view.vfi * dt; view.vfi *= Math.exp(-dt * 4.2); } else view.vfi = 0;
    if (view.fi < 0 || view.fi > NG - 1) { view.fi = clamp(view.fi, 0, NG - 1); view.vfi = 0; }
    if (spinOn && autoOK() && !view.vrot) view.rot += AUTO * dt;
    if (needSettle && Math.abs(view.vrot) < .12 && Math.abs(view.vfi) < .25) { needSettle = false; settle(); }
  }
  if (Math.abs(view.rot) > 50) view.rot = wrapPI(view.rot);
  selF += ((selId ? 1 : 0) - selF) * Math.min(1, dt * 9);
  panelF += ((panelOpen ? 1 : 0) - panelF) * Math.min(1, dt * 7);
}
function settle() {
  if (spinOn) { const ri = Math.round(view.fi); if (Math.abs(view.fi - ri) > .01) tweenTo({ fi: ri }, .35); return; }
  const ri = Math.round(view.fi), ring = ringAt(ri); let best = ring[0], bd = 9;
  ring.forEach(c => { const d = Math.abs(wrapPI(c.a + view.rot)); if (d < bd) { bd = d; best = c; } });
  tweenTo({ rot: -best.a, fi: ri, ease: easeO }, .42);
}

/* ---------- HUD ---------- */
let ui = {};
function ringLabel(i) {
  const inf = ringInfo[i]; return `Generation ${i + 1} of ${NG} · ${inf.n} ${inf.n === 1 ? "person" : "people"}${inf.lo ? " · b. " + (inf.lo === inf.hi ? inf.lo : inf.lo + "–" + inf.hi) : ""}`;
}
function updateHUD() {
  const ri = Math.round(view.fi), tr = ui.rail.clientHeight - 28, y = view.fi / Math.max(1, NG - 1) * tr;
  ui.thumb.style.transform = `translateY(${y}px)`; ui.fill.style.height = y + "px";
  if (ui.lastRing !== ri) {
    ui.lastRing = ri; ui.num.textContent = ri + 1; ui.tip.textContent = ringLabel(ri);
    ui.rail.setAttribute("aria-valuenow", ri + 1); ui.rail.setAttribute("aria-valuetext", ringLabel(ri));
    ui.ticks.forEach((t, k) => t.classList.toggle("on", k <= ri));
  }
  const c = frontCard();
  if (c && c.id !== frontId) {
    frontId = c.id; ui.ccname.textContent = c.p.name; ui.ccdot.style.background = bcol(c.p);
    ui.cclabel.textContent = `${c.p.living ? "Living" : span(c.p)} · generation ${c.i + 1}`; clearTimeout(liveTimer); liveTimer = setTimeout(announce, 700);
  }
  const showCap = !introT && !panelOpen; if (ui.ccap.hidden === showCap) ui.ccap.hidden = !showCap;
}
function announce() { const c = frontCard(); if (c) $("#cone-live").textContent = `${c.p.name}${c.p.living ? ", living" : ""}, ${ringLabel(c.i)}`; }

function panelHTML(p) {
  const br = D.branches.find(b => b.id === p.branch) || { label: "" };
  const pill = q => byId[q] ? `<button type="button" class="go" data-go="${esc(q)}">${esc(byId[q].name)}</button>` : "";
  const sibs = [...new Set(p.parents.flatMap(q => kids[q] || []))].filter(s => s !== p.id);
  const stepkids = D.people.filter(q => (q.stepParents || []).includes(p.id)).map(q => q.id);
  const rel = (label, ids) => ids.length ? `<div class="rel"><span>${label}</span><div class="ppl">${ids.map(pill).join("")}</div></div>` : "";
  const facts = [];
  if (p.placeholder) facts.push(["Status", "Name not yet known"]);
  else if (p.living) { facts.push(["Status", "Living"]); if (p.state) facts.push(["Lives in", esc(p.state) + ' <small>(state only)</small>']); }
  else { facts.push(["Born", p.born ? esc(p.born) : "Not yet found"], ["Died", p.died ? esc(p.died) : "Not yet found"]); if (p.place) facts.push(["Place", esc(p.place)]); }
  const fam = rel("Parents", p.parents) + rel(p.spouses.length > 1 ? "Spouses" : "Spouse", p.spouses) + rel("Stepparent", p.stepParents || []) + rel("Children", kids[p.id] || []) + rel("Stepchildren", stepkids) + rel("Siblings in this tree", sibs);
  let h = `<div class="kick" style="--c:${bcol(p)}">${esc(br.label)} · Generation ${p.gen - GEN0 + 1}</div><h2 id="cp-name">${esc(p.name)}</h2>`;
  if (!p.living && p.role) h += `<p class="role">${esc(p.role)}</p>`;
  h += `<div class="badges">${p.living ? '<span class="chip live">Living</span>' : ""}<span class="chip ${esc(p.confidence)}">${esc(p.confidence)}</span></div>`;
  h += `<dl>${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
  if (p.living) h += `<p class="private">Living family members are shown by name, relationship and (where shared) home state only.</p>`;
  h += `<h3>Family</h3>${fam || '<p class="private">No linked relatives yet.</p>'}`;
  if (!p.living) {
    if (p.notes && p.notes.length) h += `<h3>From the records</h3><ul class="notes">${p.notes.map(n => typeof n === "string" ? `<li>${esc(n)}</li>` : `<li>${esc(n.t)}</li>`).join("")}</ul>`;
    if (p.sources && p.sources.length) h += `<h3>Sources</h3><ul class="srcs">${p.sources.map(s => `<li>${s.url && /^https?:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>` : esc(s.label)}</li>`).join("")}</ul>`;
  }
  h += `<p class="pc">Something missing or wrong? <a href="${MAILTO}">Email Tom at tom@thomasgrim.com</a>.</p>`;
  return h;
}
let panelTimer = 0, returnFocus = null;
function openPanel(id) {
  const p = byId[id], el = $("#cpanel"); clearTimeout(panelTimer);
  $("#cpbody").innerHTML = panelHTML(p);
  $("#cpbody").querySelectorAll("[data-go]").forEach(b => b.onclick = () => select(b.dataset.go));
  const wasHidden = el.hidden; el.hidden = false; el.scrollTop = 0;
  if (wasHidden) { void el.offsetWidth; returnFocus = document.activeElement; }
  requestAnimationFrame(() => el.classList.add("open"));
  document.body.classList.add("sheet-open"); panelOpen = true; if (chip) chip.hide();
}
/* Closing the box keeps the person highlighted (card outline, related cards, lineage lines). Esc or an empty tap again, or the Clear chip, removes it. */
function closePanel() {
  const el = $("#cpanel"); if (el.hidden) return;
  el.classList.remove("open"); document.body.classList.remove("sheet-open"); panelOpen = false;
  if (selId && chip) chip.show(byId[selId].name);
  kick();
  panelTimer = setTimeout(() => { if (!panelOpen) el.hidden = true; }, 480);
  if (el.contains(document.activeElement)) (returnFocus && document.contains(returnFocus) && returnFocus !== document.body ? returnFocus : cv).focus();
}
function clearSelection() { clearCardState(); selId = null; if (chip) chip.hide(); kick(); }
function dismiss() { if (panelOpen) closePanel(); else if (selId) clearSelection(); }
function clearCardState() { cards.forEach(c => { c.rel = false; }); }
function select(id, fly = true) {
  const c = cardById[id]; if (!c) return;
  clearCardState(); selId = id; c.rel = true;
  const p = c.p; p.parents.concat(p.spouses, p.partners || [], kids[id] || []).forEach(q => { if (cardById[q]) cardById[q].rel = true; });
  openPanel(id); if (fly) flyTo(id); noteInput(); kick();
  $("#cone-live").textContent = `${p.name} selected`;
}

function highlightOnly(id) {
  const c = cardById[id]; if (!c) return;
  clearCardState(); selId = id; c.rel = true; const p = c.p;
  p.parents.concat(p.spouses, p.partners || [], kids[id] || []).forEach(q => { if (cardById[q]) cardById[q].rel = true; });
  if (chip) chip.show(p.name); flyTo(id); noteInput(); kick();
}
/* search */
function setupSearch() {
  const q = $("#cq"), res = $("#cresults"); let hits = [], idx = -1;
  const label = p => p.living ? "living" : span(p);
  const render = () => {
    res.innerHTML = hits.length ? hits.map((p, i) => `<li role="option" id="cr${i}" data-id="${esc(p.id)}" aria-selected="${i === idx}"><span>${esc(p.name)}</span><small>${esc(label(p))}</small></li>`).join("") : `<li class="none" role="option" aria-selected="false">No matches</li>`;
    res.hidden = false; q.setAttribute("aria-expanded", "true"); q.setAttribute("aria-activedescendant", idx >= 0 ? "cr" + idx : "");
  };
  const close = () => { res.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); idx = -1; };
  const pick = p => { close(); q.value = ""; q.blur(); select(p.id); };
  q.addEventListener("input", () => {
    const s = q.value.trim().toLowerCase(); if (!s) { close(); return; }
    hits = D.people.filter(p => !p.placeholder && [p.name, p.living ? "" : p.place, p.state, p.living ? "" : p.role, p.living ? "" : p.born, p.living ? "" : p.died].filter(Boolean).join(" ").toLowerCase().includes(s)).slice(0, 8);
    idx = hits.length ? 0 : -1; render();
  });
  q.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!hits.length) return; idx = (idx + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length; render(); res.children[idx].scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[idx]) pick(hits[idx]); }
    else if (e.key === "Escape") { e.stopPropagation(); if (!res.hidden) close(); else { q.value = ""; q.blur(); } }
  });
  res.addEventListener("pointerdown", e => { const li = e.target.closest("li[data-id]"); if (li) { e.preventDefault(); pick(byId[li.dataset.id]); } });
  document.addEventListener("pointerdown", e => { if (!e.target.closest("#csearch")) close(); });
}

/* theme popover (same switcher as the tree page) */
function setupTheme() {
  const btn = $("#ctheme"), menu = $("#ctmenu"); let mounted = false;
  const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", e => {
    e.stopPropagation();
    if (!menu.hidden) { close(); return; }
    if (!mounted && window.FamilyTheme) { window.FamilyTheme.mountSwitcher($("#ct-host")); mounted = true; }
    const r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
    menu.style.width = w + "px"; menu.style.left = clamp(r.right - w, 12, innerWidth - w - 12) + "px"; menu.style.top = (r.bottom + 10) + "px"; menu.style.maxHeight = (innerHeight - r.bottom - 22) + "px"; menu.style.overflow = "auto";
    menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    const cur = menu.querySelector('[aria-checked="true"].fts-row'); if (cur) cur.focus();
  });
  menu.querySelector("[data-x]").onclick = () => { close(); btn.focus(); };
  document.addEventListener("pointerdown", e => { if (!menu.hidden && !e.target.closest("#ctmenu,#ctheme")) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !menu.hidden) { close(); btn.focus(); } });
}

/* ---------- input ---------- */
function hit(x, y) {
  for (let k = order.length - 1; k >= 0; k--) {
    const c = order[k]; if (c.A < .3 || c.f < -.1) continue; const q = c.q;
    let neg = false, pos = false;
    for (let m = 0; m < 4; m++) {
      const x1 = q[m * 2], y1 = q[m * 2 + 1], x2 = q[((m + 1) % 4) * 2], y2 = q[((m + 1) % 4) * 2 + 1], cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
      if (cross < 0) neg = true; else if (cross > 0) pos = true;
    }
    if (!(neg && pos)) return c;
  }
  return null;
}
function setupInput() {
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ptrs.set(e.pointerId, { x, y }); noteInput(); tween = null; introT && (introT = null);
    if (ptrs.size === 1) { drag = { x0: x, y0: y, lx: x, ly: y, t0: performance.now(), lt: performance.now(), moved: false, mode: null, vx: 0, vy: 0 }; view.vrot = view.vfi = 0; needSettle = false; }
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: view.zoom }; drag = null; }
    kick();
  });
  cv.addEventListener("pointermove", e => {
    const [x, y] = pos(e);
    if (ptrs.has(e.pointerId)) { ptrs.set(e.pointerId, { x, y }); noteInput(); }
    if (pinch && ptrs.size >= 2) { const [a, b] = [...ptrs.values()]; view.zoom = clamp(pinch.z0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, .55, 2); kick(); return; }
    if (drag && ptrs.has(e.pointerId)) {
      const now = performance.now(), tdx = x - drag.x0, tdy = y - drag.y0;
      if (!drag.moved && Math.hypot(tdx, tdy) > 7) { drag.moved = true; drag.mode = Math.abs(tdx) >= Math.abs(tdy) * .8 ? "h" : "v"; cv.classList.add("drag"); }
      if (drag.moved) {
        const dx = x - drag.lx, dy = y - drag.ly, dt = Math.max(.008, (now - drag.lt) / 1000);
        const hx = drag.mode === "h" ? 1 : .15, vy = drag.mode === "v" ? 1 : .15;
        const dr = dx * hx / (Rf * camS), df = -dy * vy / (GAP * cp * camS);
        view.rot += dr; view.fi = clamp(view.fi + df, 0, NG - 1);
        drag.vx = lerp(drag.vx, dr / dt, .4); drag.vy = lerp(drag.vy, df / dt, .4); drag.lt = now;
        kick();
      }
      drag.lx = x; drag.ly = y;
    } else if (e.pointerType === "mouse" && !drag) {
      const c = hit(x, y), id = c ? c.id : null; if (id !== hoverId) { hoverId = id; cv.classList.toggle("hit", !!id); kick(); }
    }
  });
  const end = e => {
    if (!ptrs.has(e.pointerId)) return; const [x, y] = pos(e); ptrs.delete(e.pointerId); cv.classList.remove("drag");
    if (pinch) { if (ptrs.size < 2) pinch = null; return; }
    if (drag) {
      const d = drag; drag = null;
      if (!d.moved && performance.now() - d.t0 < 700) { const c = hit(x, y); if (c) select(c.id); else dismiss(); }
      else if (d.moved) {
        const stale = performance.now() - d.lt > 120;
        view.vrot = stale ? 0 : clamp(d.mode === "h" ? d.vx : d.vx * .15, -9, 9); view.vfi = stale ? 0 : clamp(d.mode === "v" ? d.vy : d.vy * .15, -14, 14);
        needSettle = true;
      }
      kick();
    }
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("pointerleave", () => { if (hoverId) { hoverId = null; cv.classList.remove("hit"); kick(); } });
  cv.addEventListener("wheel", e => {
    e.preventDefault(); noteInput(); tween = null; introT = null;
    if (e.ctrlKey) view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * .01), .55, 2);
    else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.rot += e.deltaX * .0016 * (500 / Math.max(300, Rf));
    else view.fi = clamp(view.fi + e.deltaY * (e.deltaMode === 1 ? .08 : .0022), 0, NG - 1);
    clearTimeout(settleTimer); settleTimer = setTimeout(() => { needSettle = true; kick(); }, 160); kick();
  }, { passive: false });
  cv.addEventListener("keydown", e => {
    const k = e.key; let used = true;
    if (k === "ArrowLeft") stepCard(-1); else if (k === "ArrowRight") stepCard(1);
    else if (k === "ArrowUp") stepRing(-1); else if (k === "ArrowDown") stepRing(1);
    else if (k === "Enter" || k === " ") { const c = frontCard(); if (c) select(c.id); }
    else if (k === "+" || k === "=") zoomBy(1.2); else if (k === "-" || k === "_") zoomBy(1 / 1.2);
    else used = false;
    if (used) e.preventDefault();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); $("#cq").focus(); }
    else if (e.key === "Escape" && $("#ctmenu").hidden) dismiss();
  });
  // rail (generation scrubber)
  const rail = ui.rail; let rd = false;
  const setFromY = e => { const r = rail.getBoundingClientRect(), t = clamp((e.clientY - r.top - 14) / (r.height - 28), 0, 1); view.fi = t * (NG - 1); view.vfi = 0; tween = null; introT = null; noteInput(); kick(); };
  rail.addEventListener("pointerdown", e => { rd = true; rail.setPointerCapture(e.pointerId); rail.classList.add("drag"); setFromY(e); });
  rail.addEventListener("pointermove", e => { if (rd) setFromY(e); });
  const rend = () => { if (!rd) return; rd = false; rail.classList.remove("drag"); const ri = Math.round(view.fi), ring = ringAt(ri), cur = frontCard(); let best = ring[0], bd = 9; ring.forEach(c => { const d = Math.abs(wrapPI(c.a - (cur ? cur.a : -view.rot))); if (d < bd) { bd = d; best = c; } }); tweenTo({ fi: ri, rot: -best.a, ease: easeO }, .4); };
  rail.addEventListener("pointerup", rend); rail.addEventListener("pointercancel", rend);
  rail.addEventListener("keydown", e => {
    const ri = Math.round(view.fi); let n = null;
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") n = ri - 1; else if (e.key === "ArrowDown" || e.key === "ArrowRight") n = ri + 1;
    else if (e.key === "PageUp") n = ri - 3; else if (e.key === "PageDown") n = ri + 3; else if (e.key === "Home") n = 0; else if (e.key === "End") n = NG - 1;
    if (n === null) return; e.preventDefault(); n = clamp(n, 0, NG - 1);
    const ring = ringAt(n), cur = frontCard(); let best = ring[0], bd = 9; ring.forEach(c => { const d = Math.abs(wrapPI(c.a - (cur ? cur.a : -view.rot))); if (d < bd) { bd = d; best = c; } });
    tweenTo({ fi: n, rot: -best.a }, .5); noteInput();
  });
  // dock
  $("#cprev").onclick = () => stepCard(-1); $("#cnext").onclick = () => stepCard(1);
  $("#czin").onclick = () => zoomBy(1.2); $("#czout").onclick = () => zoomBy(1 / 1.2);
  $("#chome").onclick = () => { dismiss(); if (selId) clearSelection(); const c = cardById[homeId]; tweenTo({ rot: -c.a, fi: c.i, zoom: 1 }, 1.1); noteInput(); };
  // sheet drag-to-close
  const grab = $("#cgrab"), panel = $("#cpanel"); let gy = null;
  grab.addEventListener("pointerdown", e => { gy = e.clientY; grab.setPointerCapture(e.pointerId); panel.style.transition = "none"; });
  grab.addEventListener("pointermove", e => { if (gy !== null) panel.style.transform = `translateY(${Math.max(0, e.clientY - gy)}px)`; });
  const gend = e => { if (gy === null) return; const d = e.clientY - gy; gy = null; panel.style.transition = ""; panel.style.transform = ""; if (d > 90) closePanel(); };
  grab.addEventListener("pointerup", gend); grab.addEventListener("pointercancel", gend);
  $("#cclose").onclick = closePanel;
  // spin toggle
  const spin = $("#cspin");
  const setSpin = on => { spinOn = on; spin.setAttribute("aria-checked", on); try { localStorage.setItem(SPIN_KEY, on ? "on" : "off"); } catch (e) {} kick(); };
  spin.onclick = () => { setSpin(!spinOn); noteInput(); lastInput = performance.now() - 3300; };
  let sv = null; try { sv = localStorage.getItem(SPIN_KEY); } catch (e) {}
  spinOn = sv ? sv === "on" : !reduced.matches; spin.setAttribute("aria-checked", spinOn);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
}
function zoomBy(f) { tweenTo({ zoom: clamp(view.zoom * f, .55, 2), ease: easeO }, .3); noteInput(); }

/* ---------- init ---------- */
function init(data) {
  D = data; layout();
  ui = { rail: $("#crail"), thumb: $("#crthumb"), fill: $("#crfill"), num: $("#crnum"), tip: $("#crtip"), ccap: $("#ccap"), ccname: $("#ccname"), cclabel: $("#cclabel"), ccdot: $("#ccdot"), ticks: [], lastRing: -1 };
  ui.rail.setAttribute("aria-valuemax", NG);
  const tk = $("#crticks"); for (let i = 0; i < NG; i++) { const t = document.createElement("i"); t.style.top = (i / Math.max(1, NG - 1) * 100) + "%"; tk.appendChild(t); ui.ticks.push(t); }
  cv = $("#cone"); ctx = cv.getContext("2d");
  readPal(); resize(); SC = clamp(S0 * dpr * 1.08, 1.6, 2.6);
  const ready = Promise.race([Promise.all([document.fonts.load('600 14px Fraunces'), document.fonts.load('500 11px Inter'), document.fonts.ready]), new Promise(r => setTimeout(r, 2500))]);
  setupInput(); setupSearch(); setupTheme();
  chip = window.FamilyViews ? FamilyViews.chip(clearSelection) : null;
  if (window.FamilyViews) FamilyViews.mount($("#viewsw"), {
    current: "cone",
    onTree() { FamilyViews.go("index.html", selId ? (panelOpen ? selId : "hl:" + selId) : ""); },
    onMap() { FamilyViews.go("index.html", "map"); },
    onCone() {}
  });
  $("#cintro-sub").textContent = `${D.people.filter(p => !p.placeholder).length} people · ${NG} generations`;
  new ResizeObserver(resize).observe(cv.parentNode); addEventListener("orientationchange", () => setTimeout(resize, 200));
  document.addEventListener("themechange", () => { if (!cards.length) return; buildSprites(); kick(); });
  ready.then(() => {
    buildSprites();
    const home = cardById[homeId], start = location.hash.slice(1), hc = cardById[start.replace(/^hl:/, "")] || home;
    const intro = $("#cintro");
    if (reduced.matches) { view.rot = -hc.a; view.fi = hc.i; intro.hidden = true; kick(); }
    else {
      view.rot = -hc.a + 2.4; view.fi = hc.i; introT = { t: 0, dur: 2.8, rot0: -hc.a + 2.6, rot1: -hc.a, fi0: Math.max(0, hc.i - 4.5), fi1: hc.i, zi: .5, reveal: 0 };
      setTimeout(() => intro.classList.add("out"), 900); setTimeout(() => { intro.hidden = true; }, 2200);
      kick();
    }
    const hid = start.indexOf("hl:") === 0 ? start.slice(3) : start;
    if (hid && cardById[hid]) setTimeout(() => (start.indexOf("hl:") === 0 ? highlightOnly(hid) : select(hid, false)), reduced.matches ? 0 : 2000);
    history.replaceState(null, "", location.pathname);
    ui.ready = true; kick();
  });
}
})();
