/* The Grim Family Tree — vanilla JS, no external dependencies. Data: data.json */
(() => {
"use strict";
const W = 200, H = 76, GAP = 28, SPOUSE = 36, GROUP = 60, ROW = 148;
const NS = "http://www.w3.org/2000/svg";
const $ = s => document.querySelector(s);
const svg = $("#tree"), vp = $("#viewport"), gN = $("#nodes"), gE = $("#edges"), gB = $("#bands");
let railRows = [], D, byId = {}, kids = {}, on = {}, pos = {}, view = { x: 0, y: 0, k: 1 }, sel = null;
let viewer = null, GEN0 = 0, SURN = new Set();
const VKEY = "grim-family-viewer", relCache = new Map(), ancCache = {};
// Every source is a link. Sources with a URL open in a new tab; sources Tom holds privately
// (clippings, report cards, family knowledge) link to an email asking him to share them.
const ASK = label => "mailto:tom@thomasgrim.com?subject=" + encodeURIComponent("Grim family tree: source request") +
  "&body=" + encodeURIComponent("Hi Tom, I'd like to see this source: " + label);
function srcLink(s) {
  if (s && s.url) return `<a class="srclink" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer nofollow" title="Opens in a new tab">${esc(s.label)}<span class="ext" aria-hidden="true">\u2197</span></a>`;
  return `<a class="srclink srclink-held" href="${esc(ASK(s.label))}" title="Held privately by Tom. Email him to ask to see it.">${esc(s.label)}<span class="held"> (held by Tom: ask)</span></a>`;
}
// Notable achievements: p.achievements = [{kind: service|career|school|other, t, c?, sources: [{label, url}]}] (strings also accepted)
const ACH_KIND = { service: "Service", career: "Career", school: "School", other: "Notable" };
const achKind = t =>
  /\b(war|army|navy|veteran|militia|regiment|lieutenant|colonel|captain|infantry|volunteers|corps|enlisted|drafted|served in)\b/i.test(t) ? "service" :
  /\b(school|college|university|graduat|educated|attended|normal school|nursing|academy|class of)\b/i.test(t) ? "school" :
  /\b(owner|owned|worked|farmer|farmed|miller|tanner|president|director|teacher|taught|business|employ|machinist|nurse|elder|deacon|postmaster|operated|clerk|agent|retired|company|manager)\b/i.test(t) ? "career" : "other";
function achHTML(p) {
  const a = (p.achievements || []).filter(Boolean);
  if (!a.length) return "";
  const li = x => {
    if (typeof x === "string") x = { t: x };
    const k = ACH_KIND[x.kind] ? x.kind : achKind(x.t);
    const ss = x.sources || (x.source ? [x.source] : x.label ? [{ label: x.label, url: x.url }] : []);
    return `<li class="ach-${k}"><span class="ach-k">${ACH_KIND[k]}</span> <span class="ach-t">${esc(x.t)}</span>` +
      (x.c ? ` <span class="ncf ncf-${x.c}">${x.c === "LEGEND" ? "family legend" : x.c.toLowerCase()}</span>` : "") +
      (ss.length ? ` <span class="ach-s">Source: ${ss.map(srcLink).join("; ")}</span>` : "") + `</li>`;
  };
  return `<h3>Notable</h3><ul class="ach">${a.map(li).join("")}</ul>`;
}
const MAILTO = "mailto:tom@thomasgrim.com?subject=" + encodeURIComponent("Grim family tree: update");
const home = () => viewer || D.home;
const mobile = () => matchMedia("(max-width:720px)").matches;

fetch("data.json", { cache: "no-cache" }).then(r => r.json()).then(init);

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
const yr = s => { const m = s && String(s).match(/\b(1[5-9]\d\d|20\d\d)\b/); return m ? m[1] : (s ? "?" : ""); };
const dy = s => /^before/i.test(s) ? "bef. " + yr(s) : yr(s);
const span = p => p.living ? "" : (p.born || p.died) ? `${p.born ? yr(p.born) : "?"} – ${p.died ? dy(p.died) : "?"}` : "dates unknown";
const color = p => (D.branches.find(b => b.id === p.branch) || {}).color || "#ccc";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function init(data) {
  D = data;
  D.people.forEach(p => { byId[p.id] = p; kids[p.id] = []; });
  D.people.forEach(p => p.parents.forEach(q => kids[q].push(p.id)));
  D.branches.forEach(b => on[b.id] = true);
  GEN0 = Math.min(...D.people.map(p => p.gen));
  D.people.forEach(p => { const m = p.name.match(/(\S+)$/); if (m && !p.placeholder) SURN.add(m[1]); });
  try { const v = localStorage.getItem(VKEY); if (v && byId[v] && !byId[v].placeholder) viewer = v; } catch (e) {}
  $("#count").textContent = `${D.people.filter(p => !p.placeholder).length} people · ${new Set(D.people.map(p => p.gen)).size} generations`;
  buildFilters();
  buildPicker();
  if (window.FamilyMap) FamilyMap.init(D, (id, c) => select(id, c));
  render(true);
  setupViews();
  const start = parseHash(location.hash);
  if (start.map && window.FamilyMap) FamilyMap.show();
  if (start.id && byId[start.id]) { sel = start.id; highlight(sel); focusOn(start.id, 0.95, false); if (start.panel) openPanel(start.id); else updateChip(); }
  else focusOn(home(), mobile() ? 0.62 : 0.85, false);
  setTimeout(() => $("#hint").classList.add("gone"), 5000);
  wire();
}

function buildFilters() {
  const f = $("#filters");
  D.branches.forEach(b => {
    const btn = document.createElement("button");
    btn.className = "filter"; btn.style.setProperty("--c", b.color);
    btn.setAttribute("aria-pressed", "true");
    btn.innerHTML = `<i></i>${esc(b.label)}`;
    btn.onclick = () => {
      on[b.id] = !on[b.id];
      if (!Object.values(on).some(Boolean)) on[b.id] = true;
      btn.setAttribute("aria-pressed", on[b.id]);
      render(false); fit();
    };
    f.appendChild(btn);
  });
}

const vis = id => byId[id] && on[byId[id].branch];

/* ---------- layout: tidy rows, solved globally (see treelayout.js) ---------- */
const layoutCache = new Map();
function layout() {
  const people = D.people.filter(p => on[p.branch]);
  const key = people.map(p => p.id).join();
  const res = layoutCache.get(key) || TreeLayout.compute(people, { W, SP: SPOUSE, GAP, GROUP });
  layoutCache.set(key, res);
  const minG = res.gens[0];
  pos = {};
  people.forEach(p => pos[p.id] = { x: res.x[p.id], y: (p.gen - minG) * ROW, p });
  return { gens: res.gens, rows: res.rows, minG };
}

/* ---------- render ---------- */
function render(first) {
  const L = layout();
  gB.innerHTML = gE.innerHTML = ""; gN.innerHTML = "";
  const xs = Object.values(pos).map(o => o.x), minX = Math.min(...xs) - 60, maxX = Math.max(...xs) + W + 60;
  // generation bands + left rail labels
  L.gens.forEach((g, i) => {
    const rowMin = Math.min(...L.rows[g].map(p => pos[p.id].x));
    const y = (g - L.minG) * ROW;
    const b = el("g", { class: "band" + (i % 2 ? " alt" : "") }, gB);
    el("rect", { x: minX - 600, y: y - 42, width: maxX - minX + 1200, height: ROW, rx: 0 }, b);
    const t = el("text", { x: rowMin - 22, y: y + H / 2 + 5, "text-anchor": "end" }, b);
    t.textContent = genLabel(g, L.rows[g]);
  });
  // marriage lines
  const drawn = new Set();
  Object.values(pos).forEach(({ p }) => p.spouses.forEach(s => {
    const k = [p.id, s].sort().join("|");
    if (drawn.has(k) || !pos[s] || byId[s].gen !== p.gen) return; drawn.add(k);
    const a = pos[p.id], b = pos[s], l = a.x < b.x ? a : b, r = a.x < b.x ? b : a;
    el("path", { class: "edge marriage", d: `M${l.x + W} ${l.y + H / 2}H${r.x}`, "data-a": p.id, "data-b": s }, gE);
  }));
  Object.values(pos).forEach(({ p }) => p.partners.forEach(s => {
    if (!pos[s] || p.id > s) return;
    const a = pos[p.id], b = pos[s], l = a.x < b.x ? a : b, r = a.x < b.x ? b : a;
    el("path", { class: "edge partner", d: `M${l.x + W} ${l.y + H / 2}H${r.x}`, "data-a": p.id, "data-b": s }, gE);
  }));
  // parent → child connectors: orthogonal, one family per drop, and families whose horizontal runs would
  // overlap get their own lane so two different families never merge into one line.
  const fam = {}, vp = {};
  Object.values(pos).forEach(({ p }) => vp[p.id] = p);
  Object.values(pos).forEach(({ p }) => {
    const gr = TreeLayout.parentGroup(p, vp);
    if (!gr.length) return;
    const k = gr.join("+") + ">" + byId[gr[0]].gen;
    (fam[k] = fam[k] || { gr, kids: [] }).kids.push(p);
  });
  Object.values(fam).forEach(f => {
    const g = f.gr;
    f.pair = g.length === 2 && (byId[g[0]].spouses.includes(g[1]) || byId[g[0]].partners.includes(g[1]) || byId[g[1]].partners.includes(g[0]));
    f.sx = f.pair ? (pos[g[0]].x + pos[g[1]].x + W) / 2 : pos[g[0]].x + W / 2;
    f.sy = f.pair ? pos[g[0]].y + H / 2 : pos[g[0]].y + H;
    f.kx = f.kids.map(c => pos[c.id].x + W / 2);
    f.row = byId[f.kids[0].id].gen;
  });
  const byRow = {};
  Object.values(fam).forEach(f => (byRow[f.row] = byRow[f.row] || []).push(f));
  Object.values(byRow).forEach(list => TreeLayout.assignLanes(list, 4));
  Object.values(fam).forEach(f => f.kids.forEach(p => {
    const c = pos[p.id], cx = c.x + W / 2, busY = c.y - 18 - 10 * f.lane;
    const step = (p.stepParents || []).some(q => f.gr.includes(q) && pos[q]) && f.gr.length === 2;
    const dash = p.dashedParent || p.confidence === "POSSIBLE" || f.gr.some(q => byId[q].confidence === "POSSIBLE");
    el("path", { class: "edge" + (step ? " step" : dash ? " dash" : ""), d: `M${f.sx} ${f.sy}V${busY}H${cx}V${c.y}`, "data-a": p.id, "data-b": f.gr.join(" ") }, gE);
  }));
  // cards
  Object.values(pos).forEach(({ x, y, p }, i) => {
    const outer = el("g", { class: "nodewrap" }, gN);
    outer.setAttribute("transform", `translate(${x},${y})`);
    const g = el("g", { class: "node" + (p.id === viewer ? " focus" : "") + (p.id === sel ? " sel" : ""), tabindex: 0, role: "button",
      "aria-label": `${p.name}${p.living ? ", living" : ", " + span(p)}${viewer && p.id !== viewer && relTo(p.id) ? ", your " + relTo(p.id) : ""}`, "data-id": p.id }, outer);
    g.style.setProperty("--c", color(p));
    g.style.animationDelay = first ? `${Math.min(1.2, (p.gen + 9) * 0.07 + (i % 7) * 0.02)}s` : "0s";
    el("rect", { class: "bg", width: W, height: H, rx: 13 }, g);
    el("rect", { class: "strip", width: 5, height: H - 20, x: 0, y: 10, rx: 2.5 }, g);
    const lines = wrap(p.name, 21);
    const fs = lines.some(l => l.length > 23) ? 13.5 : 15.5;
    lines.forEach((ln, j) => {
      const t = el("text", { class: "nm", x: 18, y: (lines.length === 1 ? 32 : 24) + j * 18 }, g);
      t.style.fontSize = fs + "px"; t.textContent = ln;
    });
    const by = lines.length === 1 ? 56 : 63;
    if (p.placeholder) { const t = el("text", { class: "dt", x: 18, y: by }, g); t.textContent = /\band\b|daughters|^Children$/.test(p.name) ? "names not yet known" : "name not yet known"; }
    else if (p.living) {
      el("rect", { class: "lvbg", x: 18, y: by - 12, width: 50, height: 17, rx: 8.5 }, g);
      const t = el("text", { class: "lv", x: 26, y: by + 1 }, g); t.textContent = "LIVING";
      if (p.state) { const st = el("text", { class: "st", x: 76, y: by + 1 }, g); st.textContent = p.state; }
    } else { const t = el("text", { class: "dt", x: 18, y: by }, g); t.textContent = span(p); }
    if (p.confidence !== "CONFIRMED") {
      const t = el("text", { class: "cf", x: W - 12, y: H - 11, "text-anchor": "end", fill: p.confidence === "LIKELY" ? "#f0c66b" : "#f39a8f" }, g);
      t.textContent = p.confidence === "LIKELY" ? "LIKELY" : "POSSIBLE";
    }
    if (viewer && p.id !== viewer) {
      const rt = relTo(p.id);
      if (rt) {
        let txt = rt.charAt(0).toUpperCase() + rt.slice(1);
        if (txt.length > 27) txt = txt.slice(0, 26) + "…";
        el("rect", { class: "rtab", x: 12, y: -9, width: Math.min(W - 24, txt.length * 5.9 + 18), height: 18, rx: 9 }, g);
        const t = el("text", { class: "rtx", x: 21, y: 4 }, g); t.textContent = txt;
      }
    }
    if (p.id === viewer) {
      const t = el("text", { class: "cf", x: W - 12, y: H - 11, "text-anchor": "end", fill: "#f5d08f" }, g); t.textContent = "YOU";
    }
  });
  if (sel) highlight(sel);
}

function wrap(name, n) {
  const words = name.split(" "), out = [""];
  words.forEach(w => { const cur = out[out.length - 1]; if ((cur + " " + w).trim().length > n && cur) out.push(w); else out[out.length - 1] = (cur + " " + w).trim(); });
  if (out.length > 2) { const a = out.shift(); return [a, out.join(" ")]; }
  return out;
}

function genName(g) {
  if (!viewer) return `Generation ${g - GEN0 + 1}`;
  const d = g - byId[viewer].gen;
  if (d === 0) return "Your generation";
  if (d < 0) return (d === -1 ? "Parents'" : d === -2 ? "Grandparents'" : d === -3 ? "Great-grandparents'" : `${-d - 2}× great-grandparents'`) + " generation";
  return (d === 1 ? "Children's" : d === 2 ? "Grandchildren's" : d === 3 ? "Great-grandchildren's" : `${d - 2}× great-grandchildren's`) + " generation";
}
function genLabel(g, row) {
  const rel = genName(g);
  const ys = row.map(p => parseInt(yr(p.born), 10)).filter(Boolean);
  if (!ys.length) return rel;
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return `${rel}  ·  b. ${lo === hi ? lo : lo + "–" + hi}`;
}

/* ---------- pan / zoom ---------- */
function apply() {
  vp.setAttribute("transform", `translate(${view.x},${view.y}) scale(${view.k})`);
}
function zoomAt(f, cx, cy) {
  const k = Math.min(2.4, Math.max(0.12, view.k * f)); f = k / view.k;
  view.x = cx - (cx - view.x) * f; view.y = cy - (cy - view.y) * f; view.k = k; apply();
}
function tween(to, ms = 500) {
  const from = { ...view }, t0 = performance.now();
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) ms = 0;
  const step = now => {
    const t = ms ? Math.min(1, (now - t0) / ms) : 1, e = 1 - Math.pow(1 - t, 3);
    view.x = from.x + (to.x - from.x) * e; view.y = from.y + (to.y - from.y) * e; view.k = from.k + (to.k - from.k) * e; apply();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function stageBox() {
  const r = svg.getBoundingClientRect(), top = mobile() ? 165 : 130;
  const panelW = (!mobile() && $("#panel").classList.contains("open")) ? $("#panel").offsetWidth : 0;
  const bottom = (mobile() && $("#panel").classList.contains("open")) ? Math.max(r.height * 0.45, Math.min($("#panel").offsetHeight, r.height * 0.64)) : 0;
  const left = 0;
  return { w: r.width - panelW - left, h: r.height - top - bottom, top, left };
}
function focusOn(id, k, anim = true) {
  const p = pos[id]; if (!p) return;
  const b = stageBox(); k = k || Math.max(view.k, 0.8);
  const to = { k, x: b.left + b.w / 2 - (p.x + W / 2) * k, y: b.top + b.h / 2 - (p.y + H / 2) * k };
  anim ? tween(to) : (view = to, apply());
}
function fit() {
  const v = Object.values(pos); if (!v.length) return;
  const x0 = Math.min(...v.map(o => o.x)), x1 = Math.max(...v.map(o => o.x)) + W, y0 = Math.min(...v.map(o => o.y)), y1 = Math.max(...v.map(o => o.y)) + H;
  const b = stageBox(), k = Math.min(1.2, Math.min(b.w / (x1 - x0 + 80), b.h / (y1 - y0 + 80)));
  tween({ k, x: b.left + (b.w - (x1 - x0) * k) / 2 - x0 * k, y: b.top + (b.h - (y1 - y0) * k) / 2 - y0 * k });
}

function wire() {
  const stage = $("#stage"), pts = new Map(); let moved = 0, last = null, pinch = null;
  stage.addEventListener("pointerdown", e => {
    if (e.target.closest(".controls,.legend")) return;
    stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0;
    last = { x: e.clientX, y: e.clientY };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; }
  });
  stage.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d; moved += 10; return;
    }
    const dx = e.clientX - last.x, dy = e.clientY - last.y; last = { x: e.clientX, y: e.clientY };
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 6) { stage.classList.add("dragging"); view.x += dx; view.y += dy; apply(); }
  });
  const up = e => {
    const wasTap = moved <= 6 && pts.size === 1;
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (pts.size === 0) stage.classList.remove("dragging");
    if (wasTap && e.type === "pointerup") {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const n = hit && hit.closest(".node");
      if (n) select(n.dataset.id); else if (hit && hit.closest("#tree")) dismiss();
    }
    if (pts.size === 1) last = [...pts.values()][0];
  };
  stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
  stage.addEventListener("wheel", e => {
    e.preventDefault();
    const trackpadPan = !e.ctrlKey && (Math.abs(e.deltaX) > 0.5 || (e.deltaMode === 0 && Math.abs(e.deltaY) < 40));
    if (!trackpadPan) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
    else { view.x -= e.deltaX; view.y -= e.deltaY; apply(); }
  }, { passive: false });
  gN.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.id) { e.preventDefault(); select(e.target.dataset.id); } });
  const c = () => { const b = stageBox(); return [b.left + b.w / 2, b.top + b.h / 2]; };
  $("#zin").onclick = () => zoomAt(1.3, ...c());
  $("#zout").onclick = () => zoomAt(1 / 1.3, ...c());
  $("#fit").onclick = fit;
  $("#me").onclick = () => { if (viewer) focusOn(viewer, 0.95); else openPicker(); };
  $("#close").onclick = closePanel;
  document.addEventListener("keydown", e => { if (e.key === "Escape") dismiss(); if (e.key === "/" && document.activeElement !== $("#q")) { e.preventDefault(); $("#q").focus(); } });
  // search
  const q = $("#q"), res = $("#results"); let hits = [], idx = 0;
  const show = () => {
    const s = q.value.trim().toLowerCase();
    if (!s) { res.hidden = true; return; }
    hits = D.people.filter(p => [p.name, p.place, p.state, p.role, p.born, p.died].filter(Boolean).join(" ").toLowerCase().includes(s)).slice(0, 10);
    idx = 0;
    res.innerHTML = hits.length ? hits.map((p, i) => `<li role="option" data-id="${p.id}" aria-selected="${i === 0}"><span>${esc(p.name)}</span><small>${viewer && relTo(p.id) ? esc(relTo(p.id)) : p.living ? "living" : esc(span(p))}</small></li>`).join("")
      : `<li aria-disabled="true"><span>No one matches “${esc(q.value)}”</span></li>`;
    res.hidden = false;
  };
  const pick = id => { res.hidden = true; q.value = ""; q.blur(); const p = byId[id]; if (!on[p.branch]) { on[p.branch] = true; document.querySelectorAll(".filter")[D.branches.findIndex(b => b.id === p.branch)].setAttribute("aria-pressed", "true"); render(false); } select(id, true); };
  q.addEventListener("input", show);
  q.addEventListener("keydown", e => {
    if (res.hidden || !hits.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); idx = (idx + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length; [...res.children].forEach((li, i) => li.setAttribute("aria-selected", i === idx)); }
    if (e.key === "Enter") { e.preventDefault(); pick(hits[idx].id); }
  });
  res.addEventListener("click", e => { const li = e.target.closest("li[data-id]"); if (li) pick(li.dataset.id); });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) res.hidden = true; });
  window.addEventListener("hashchange", () => { const h = parseHash(location.hash); if (h.id && byId[h.id] && h.panel && h.id !== sel) select(h.id, true); });
  window.addEventListener("resize", () => apply());
}

/* ---------- selection & panel ---------- */
function highlight(id) {
  document.querySelectorAll(".node").forEach(n => n.classList.toggle("sel", n.dataset.id === id));
  document.querySelectorAll(".edge").forEach(e => {
    const a = e.dataset.a, b = (e.dataset.b || "").split(" ");
    e.classList.toggle("hl", a === id || b.includes(id));
  });
}
function select(id, center) {
  sel = id; highlight(id); openPanel(id); if (chip) chip.hide();
  if (window.FamilyMap) FamilyMap.highlightPerson(id);
  history.replaceState(null, "", "#" + id);
  const n = document.querySelector(`.node[data-id="${id}"]`);
  if (n) { n.classList.remove("flash"); void n.getBBox(); n.classList.add("flash"); }
  if (center || mobile()) setTimeout(() => focusOn(id, Math.max(view.k, 0.8)), 30);
}
/* The info box and the highlight are separate: closing the box (x, Esc, tap on empty background) keeps the person's
   highlighted card and lineage lines; Esc or an empty tap again, or the "Clear" chip, removes them. Picking someone else replaces them. */
function closePanel() {
  $("#panel").classList.remove("open");
  history.replaceState(null, "", location.pathname);
  setTimeout(() => { if (!$("#panel").classList.contains("open")) $("#panel").hidden = true; }, 360);
  updateChip();
}
function clearSelection() {
  sel = null; highlight(null);
  if (window.FamilyMap) FamilyMap.highlightPerson(null);
  updateChip();
}
function dismiss() {
  if ($("#panel").classList.contains("open")) closePanel();
  else if (sel) clearSelection();
}
function parseHash(h) {
  h = (h || "").replace(/^#/, "");
  if (h === "map") return { map: true };
  if (h.indexOf("hl:") === 0) return { id: h.slice(3), panel: false };
  return { id: h, panel: true };
}
let chip = null;
function updateChip() {
  if (!chip) return;
  const open = $("#panel").classList.contains("open");
  if (sel && !open && byId[sel]) chip.show(byId[sel].name); else chip.hide();
}
/* Tree / Map / Cone switch */
let viewSw = null, mapUser = false;
function handoff() { return sel ? ($("#panel").classList.contains("open") ? sel : "hl:" + sel) : ""; }
function syncViewSw() {
  if (!viewSw) return;
  const st = window.FamilyMap && FamilyMap.state ? FamilyMap.state() : "hidden";
  viewSw.set(st === "open" && mapUser ? "map" : "tree");
}
function setupViews() {
  if (!window.FamilyViews) return;
  const host = $("#viewsw"); if (!host) return;
  viewSw = FamilyViews.mount(host, {
    current: "tree",
    onTree() { if (window.FamilyMap && FamilyMap.state() === "open" && mapUser) FamilyMap.close(); syncViewSw(); },
    onMap() { if (!window.FamilyMap) return; if (FamilyMap.state() === "open" && mapUser) FamilyMap.close(); else FamilyMap.show(); syncViewSw(); },
    onCone() { FamilyViews.go("cone.html", handoff()); }
  });
  chip = FamilyViews.chip(clearSelection);
  window.addEventListener("mapstate", e => { if (e.detail && e.detail.user) mapUser = e.detail.state === "open"; syncViewSw(); });
  syncViewSw();
}
function openPanel(id) {
  const p = byId[id], panel = $("#panel"), br = D.branches.find(b => b.id === p.branch);
  const pill = q => `<button class="pill" data-go="${q}">${esc(byId[q].name)}</button>`;
  const sibs = [...new Set(p.parents.flatMap(q => kids[q]))].filter(s => s !== id);
  const children = kids[id];
  const stepkids = D.people.filter(q => (q.stepParents || []).includes(id)).map(q => q.id);
  const rel = (label, ids) => ids.length ? `<div class="rel">${label}<div class="ppl">${ids.map(pill).join("")}</div></div>` : "";
  const facts = [];
  if (p.placeholder) facts.push(["Status", "Name not yet known"]);
  else if (p.living) { facts.push(["Status", "Living"]); if (p.state) facts.push(["Lives in", esc(p.state) + ' <small class="muted">(state only)</small>']); }
  else {
    facts.push(["Born", p.born ? esc(p.born) : "Not yet found"]);
    facts.push(["Died", p.died ? esc(p.died) : "Not yet found"]);
    if (p.place) facts.push(["Place", esc(p.place)]);
  }
  panel.style.setProperty("--c", color(p));
  $("#pbody").innerHTML = `
    <div class="pkick" style="color:${color(p)}">${esc(br.label)} · ${esc(genName(p.gen))}</div>
    <h2 class="pname">${esc(p.name)}</h2>
    ${p.role ? `<p class="prole">${esc(p.role)}</p>` : ""}
    ${viewer ? `<p class="prel">${p.id === viewer ? "This is you" : relTo(id) ? "Your " + esc(relTo(id)) : "No close link to you is recorded in this tree"}</p>` : `<button class="prel-pick" id="prelpick">Pick who you are to see how ${esc(p.name.split(" ")[0])} is related to you</button>`}
    <div class="badges"><span class="badge ${p.confidence}">${p.confidence}</span></div>
    <dl class="facts">${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    ${p.living ? `<p class="private">Living family members are shown by name, relationship and (where shared) home state only.</p>` : ""}
    <h3>Family</h3>
    <div class="rels">${rel("Parents", p.parents) + rel(p.spouses.length > 1 ? "Spouses" : "Spouse", p.spouses) + rel("Stepparent", p.stepParents || []) + rel("Children", children) + rel("Stepchildren", stepkids) + rel("Siblings in this tree", sibs) || '<div class="rel">No linked relatives yet.</div>'}</div>
    ${p.notes && p.notes.length ? `<h3>From the records</h3><ul class="notes">${p.notes.map(n => typeof n === "string" ? `<li>${esc(n)}</li>` : `<li>${esc(n.t)} <span class="ncf ncf-${n.c}">${n.c === "LEGEND" ? "family legend" : n.c.toLowerCase()}</span></li>`).join("")}</ul>` : ""}
    ${achHTML(p)}
    ${p.geo && p.geo.length ? `<button class="pill mapgo" id="mapgo">◉ Show ${p.geo.length === 1 ? "this place" : "these places"} on the map</button>` : p.stateR ? `<button class="pill mapgo" id="mapgo">◉ Show ${esc(p.state)} on the map</button>` : ""}
    ${window.FamilyMap && FamilyMap.originHTML ? FamilyMap.originHTML(id) : ""}
    <h3>Sources</h3>
    <ul class="srcs">${p.sources.map(s => `<li>${srcLink(s)}</li>`).join("")}</ul>
    <p class="cfnote"><strong>${p.confidence}:</strong> ${esc(D.confidenceKey[p.confidence])}.</p>
    <p class="pcontact">Something missing or wrong? <a href="${MAILTO}">Email Tom at tom@thomasgrim.com</a> with corrections, photos or names to add.</p>`;
  $("#pbody").querySelectorAll("[data-go]").forEach(b => b.onclick = () => { const t = b.dataset.go; if (!on[byId[t].branch]) return select(t); select(t, true); });
  const mg = $("#mapgo"); if (mg) mg.onclick = () => FamilyMap.open();
  const pp = $("#prelpick"); if (pp) pp.onclick = openPicker;
  if (!mobile() && window.FamilyMap && FamilyMap.collapse) FamilyMap.collapse();
  panel.hidden = false; requestAnimationFrame(() => panel.classList.add("open"));
  panel.scrollTop = 0;
}

/* ---------- "I am…" viewer & relationship engine ---------- */
function anc(id) {
  if (ancCache[id]) return ancCache[id];
  const m = new Map([[id, 0]]), q = [id];
  while (q.length) { const c = q.shift(), d = m.get(c); byId[c].parents.forEach(x => { if (byId[x] && !m.has(x)) { m.set(x, d + 1); q.push(x); } }); }
  return (ancCache[id] = m);
}
function blood(v, t) {
  const A = anc(v), B = anc(t); let best = null;
  B.forEach((b, c) => { if (A.has(c)) { const a = A.get(c); if (!best || a + b < best.a + best.b) best = { a, b }; } });
  return best;
}
function sexOf(p, deep = true) {
  if (p.sex) return p.sex;
  const own = sexOwn(p);
  if (own || !deep) return own;
  // one hop: a spouse whose sex is known from their own role or maiden-name style
  for (const x of p.spouses) { const o = sexOwn(byId[x]); if (o) return o === "F" ? "M" : "F"; }
  return "";
}
function sexOwn(p) {
  if (p.sex) return p.sex;
  const r = (p.role || "").split(";")[0].toLowerCase();
  if (/\b(son|husband|father|brother|stepfather|grandfather|half-brother)\b/.test(r)) return "M";
  if (/\b(daughter|wife|mother|sister|stepdaughter|grandmother)\b/.test(r)) return "F";
  const m = p.name.match(/\(([^)]+)\)\s+\S+$/);
  if (m && SURN.has(m[1])) return "F";   // maiden-name style, e.g. "Amy (Blocker) Grim"
  return "";
}
const ord = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? "th" : (["th", "st", "nd", "rd"][n % 10] || "th"));
const greats = n => n <= 0 ? "" : n === 1 ? "great-" : n === 2 ? "great-great-" : `${n}× great-`;
const g3 = (s, m, f, n) => s === "M" ? m : s === "F" ? f : n;
function term(a, b, s, half) {
  if (!a && !b) return "you";
  if (!a) return b === 1 ? g3(s, "son", "daughter", "child") : greats(b - 2) + g3(s, "grandson", "granddaughter", "grandchild");
  if (!b) return a === 1 ? g3(s, "father", "mother", "parent") : greats(a - 2) + g3(s, "grandfather", "grandmother", "grandparent");
  if (a === 1 && b === 1) return (half ? "half-" : "") + g3(s, "brother", "sister", "sibling");
  if (a === 1) return (half ? "half-" : "") + (b === 2 ? "" : greats(b - 3) + "grand") + g3(s, "nephew", "niece", "niece/nephew");
  if (b === 1) return (half ? "half-" : "") + greats(a - 2) + g3(s, "uncle", "aunt", "aunt/uncle");
  const deg = Math.min(a, b) - 1, rem = Math.abs(a - b);
  return `${ord(deg)} cousin` + (rem ? (rem === 1 ? " once removed" : rem === 2 ? " twice removed" : ` ${rem}× removed`) : "");
}
function partnersOf(id) { return byId[id].partners.concat(D.people.filter(q => q.partners.includes(id)).map(q => q.id)).filter((x, i, a) => a.indexOf(x) === i); }
function relTo(t) {
  if (!viewer || !byId[t]) return "";
  if (!relCache.has(t)) relCache.set(t, computeRel(viewer, t));
  return relCache.get(t);
}
function computeRel(v, t) {
  if (v === t) return "you";
  const V = byId[v], T = byId[t], s = sexOf(T);
  const bl = blood(v, t);
  if (bl) {
    const halfSib = (P, Q) => {
      const sh = P.parents.filter(x => Q.parents.includes(x));
      return sh.length === 1 && [...P.parents, ...Q.parents].some(x => !sh.includes(x));
    };
    let half = false;
    if (bl.a === 1 && bl.b === 1) half = halfSib(V, T);
    else if (bl.a === 2 && bl.b === 1) half = V.parents.some(p => byId[p] && halfSib(byId[p], T));
    else if (bl.a === 1 && bl.b === 2) half = T.parents.some(p => byId[p] && halfSib(V, byId[p]));
    return term(bl.a, bl.b, s, half);
  }
  if (V.spouses.includes(t) || T.spouses.includes(v)) return g3(s, "husband", "wife", "spouse");
  if (partnersOf(v).includes(t)) { const sh = kids[v].filter(k => kids[t].includes(k)).length; return sh ? (sh > 1 ? "children's " : "child's ") + g3(s, "father", "mother", "other parent") : "partner"; }
  if ((V.stepParents || []).includes(t)) return "step" + g3(s, "father", "mother", "parent");
  if ((T.stepParents || []).includes(v)) return "step" + g3(s, "son", "daughter", "child");
  for (const x of V.parents) if (byId[x].spouses.includes(t)) return `${term(1, 0, sexOf(byId[x]))}'s ${g3(s, "husband", "wife", "spouse")}`;
  for (const x of V.spouses) if (kids[x].includes(t)) return `${g3(sexOf(byId[x]), "husband", "wife", "spouse")}'s ${g3(s, "son", "daughter", "child")}`;
  // the viewer's spouse's blood relatives
  for (const x of V.spouses) {
    const r = blood(x, t); if (!r) continue;
    if (r.a === 0 && r.b === 1) continue;
    if (r.a === 1 && r.b === 0) return g3(s, "father", "mother", "parent") + "-in-law";
    if (r.a === 1 && r.b === 1) return g3(s, "brother", "sister", "sibling") + "-in-law";
    return `${g3(sexOf(byId[x]), "husband", "wife", "spouse")}'s ${term(r.a, r.b, s, false)}`;
  }
  // spouses and partners of the viewer's blood relatives
  for (const x of T.spouses.concat(partnersOf(t))) {
    const r = blood(v, x); if (!r) continue;
    const isSp = T.spouses.includes(x);
    if (isSp && r.a === 0 && r.b === 1) return g3(s, "son", "daughter", "child") + "-in-law";
    if (isSp && r.a === 1 && r.b === 1) return g3(s, "brother", "sister", "sibling") + "-in-law";
    if (isSp && r.b === 1 && r.a >= 2) return term(r.a, 1, s, false) + " by marriage";
    return `${term(r.a, r.b, sexOf(byId[x]), false)}'s ${isSp ? g3(s, "husband", "wife", "spouse") : "partner"}`;
  }
  // step-family
  for (const x of (V.stepParents || [])) {
    const r = blood(x, t); if (!r) continue;
    if (r.a === 0 && r.b === 1) return "step" + g3(s, "brother", "sister", "sibling");
    if (r.a === 1 && r.b === 0) return "step-grand" + g3(s, "father", "mother", "parent");
    return `step${g3(sexOf(byId[x]), "father", "mother", "parent")}'s ${term(r.a, r.b, s, false)}`;
  }
  for (const x of (T.stepParents || [])) {
    const r = blood(v, x); if (!r) continue;
    if (r.a === 0 && r.b === 1) return "step-grand" + g3(s, "son", "daughter", "child");
    if (r.a === 1 && r.b === 0) return "step" + g3(s, "brother", "sister", "sibling");
    return `${term(r.a, r.b, sexOf(byId[x]), false)}'s step${g3(s, "son", "daughter", "child")}`;
  }
  return "";
}
function buildPicker() {
  const b = document.createElement("button");
  b.id = "whobtn"; b.className = "whobtn"; b.setAttribute("aria-haspopup", "dialog");
  b.onclick = e => { e.stopPropagation(); $("#who").hidden ? openPicker() : closePicker(); };
  $("#filters").prepend(b);
  const c = document.createElement("a");
  c.className = "contact"; c.href = MAILTO;
  c.innerHTML = 'Have a correction, a photo or a name to add? <b>Email Tom at tom@thomasgrim.com</b>';
  $("#filters").appendChild(c);
  $("#contactm").href = MAILTO;
  $("#whoclose").onclick = closePicker;
  $("#whoq").addEventListener("input", fillPicker);
  $("#whoq").addEventListener("keydown", e => { if (e.key === "Enter") { const f = $("#wholist li[data-id]"); if (f) setViewer(f.dataset.id || null); } if (e.key === "Escape") closePicker(); });
  $("#wholist").addEventListener("click", e => { const li = e.target.closest("li[data-id]"); if (li) setViewer(li.dataset.id || null); });
  document.addEventListener("click", e => { if (!$("#who").hidden && !e.target.closest("#who,#whobtn,#prelpick,#me")) closePicker(); });
  updateWhoBtn();
}
function updateWhoBtn() {
  const b = $("#whobtn");
  b.innerHTML = viewer ? `<span class="wi">◉</span>Viewing as <b>${esc(byId[viewer].name.split(" ")[0])}</b><span class="wc">▾</span>` : `<span class="wi">◎</span>I am…<span class="wc">▾</span>`;
  b.title = viewer ? `Relationships are shown relative to ${byId[viewer].name}. Click to change.` : "Pick yourself to see how everyone is related to you";
  const lbl = viewer ? `Center on ${byId[viewer].name}` : "Pick who you are"; $("#me").title = lbl; $("#me").setAttribute("aria-label", lbl);
}
function fillPicker() {
  const s = $("#whoq").value.trim().toLowerCase();
  const ppl = D.people.filter(p => !p.placeholder && (!s || p.name.toLowerCase().includes(s)))
    .sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60);
  $("#wholist").innerHTML = (s ? "" : `<li data-id="" class="${viewer ? "" : "cur"}"><span>No one, neutral view</span><small>default</small></li>`) +
    ppl.map(p => { const hint = p.role ? (p.role.split(/[;(]/)[0].trim()) : (p.living ? "living" : span(p)); return `<li data-id="${p.id}" class="${p.id === viewer ? "cur" : ""}"><span>${esc(p.name)}</span><small>${esc(hint.length > 30 ? hint.slice(0, 29) + "…" : hint)}</small></li>`; }).join("") +
    (ppl.length ? "" : `<li aria-disabled="true"><span>No one matches “${esc($("#whoq").value)}”</span></li>`);
}
function openPicker() {
  const w = $("#who"), b = $("#whobtn").getBoundingClientRect();
  if (!mobile()) { w.style.left = Math.max(12, b.left) + "px"; w.style.top = (b.bottom + 8) + "px"; } else { w.style.left = w.style.top = ""; }
  $("#whoq").value = ""; fillPicker(); w.hidden = false;
  $("#whobtn").setAttribute("aria-expanded", "true");
  setTimeout(() => $("#whoq").focus(), 30);
}
function closePicker() { $("#who").hidden = true; $("#whobtn").setAttribute("aria-expanded", "false"); }
function setViewer(id) {
  viewer = id && byId[id] ? id : null; relCache.clear();
  try { viewer ? localStorage.setItem(VKEY, viewer) : localStorage.removeItem(VKEY); } catch (e) {}
  closePicker(); updateWhoBtn(); render(false);
  if (sel && $("#panel").classList.contains("open")) openPanel(sel);
  if (viewer) setTimeout(() => focusOn(viewer, Math.max(view.k, 0.85)), 30);
}
})();
