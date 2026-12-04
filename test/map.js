/* Family heat map: pre-projected SVG paths from map.json (US Census boundaries via us-atlas). No network calls beyond map.json. */
(() => {
"use strict";
const NS = "http://www.w3.org/2000/svg";
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KIND = { born: "born", died: "died", lived: "lived", buried: "buried", lives: "lives here today" };
const CTX = ["ST42", "ST34", "ST36"];
let D, M, select, branch = "all", byRegion = {}, liveN = {}, max = 1, pinned = null, personHl = null, names = {};
let stops = [[0, [44, 52, 88]], [0.34, [96, 92, 140]], [0.67, [196, 140, 72]], [1, [247, 212, 146]]];
// heat-ramp colours come from the active theme (themes.css: --ramp0..--ramp3)
function readRamp() {
  const cs = getComputedStyle(document.documentElement), at = [0, 0.34, 0.67, 1];
  const v = [0, 1, 2, 3].map(i => cs.getPropertyValue("--ramp" + i).trim());
  if (v.every(x => /^#[0-9a-f]{6}$/i.test(x))) stops = v.map((x, i) => [at[i], [1, 3, 5].map(j => parseInt(x.slice(j, j + 2), 16))]);
}
document.addEventListener("themechange", () => { readRamp(); if (M) shade(); });
function ramp(t) {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], f = (t - a) / (b - a || 1);
    return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * f)).join(",")})`;
  }
  const l = stops[stops.length - 1][1]; return `rgb(${l.join(",")})`;
}
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent && parent.appendChild(e); return e; }

// ---- Origins (per line): countries, claims with confidence, and the Grim arrival chain ----
// Every source is a link: URLs open in a new tab; privately held ones link to an email asking Tom to share them.
function srcLink(s) {
  if (s && s.url) return `<a class="srclink" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer nofollow" title="Opens in a new tab">${esc(s.label)}<span class="ext" aria-hidden="true">\u2197</span></a>`;
  const href = "mailto:tom@thomasgrim.com?subject=" + encodeURIComponent("Grim family tree: source request") + "&body=" + encodeURIComponent("Hi Tom, I'd like to see this source: " + s.label);
  return `<a class="srclink srclink-held" href="${esc(href)}" title="Held privately by Tom. Email him to ask to see it.">${esc(s.label)}<span class="held"> (held by Tom: ask)</span></a>`;
}
const tag = c => `<em class="ncf ncf-${c}">${c === "LEGEND" ? "family legend" : c.toLowerCase()}</em>`;
function originBlock(o, inPanel) {
  const b = D.branches.find(x => x.id === o.branch) || { color: "#999" };
  const byId = id => D.people.find(p => p.id === id);
  const chain = (o.chain || []).map(([id, c], i) => {
    const p = byId(id); if (!p) return "";
    const nm = p.name.replace(/ “[^”]*”/, "").replace(/^Johan /, "");
    return (i ? `<span class="och-a" title="link: ${c ? c.toLowerCase() : ""}">→<sup class="ncf-${c}">${c ? c[0] : ""}</sup></span>` : "") +
      `<button class="och-p" data-go="${id}">${esc(nm)}${id === "egidius" ? " <small>(arr. 1728)</small>" : ""}</button>`;
  }).join("");
  return `<div class="orig${inPanel ? " orig-panel" : ""}" style="--oc:${b.color}">
    <div class="orig-h"><i></i><strong>${esc(o.label)}</strong></div>
    <div class="orig-c">${o.countries.map(([t, c]) => `<span class="orig-ct">${esc(t)} ${tag(c)}</span>`).join("")}</div>
    <ul class="orig-l">${o.claims.map(([t, c]) => `<li>${esc(t)} ${tag(c)}</li>`).join("")}</ul>
    ${chain ? `<div class="och"><div class="och-t">The 1728 arrival chain</div><div class="och-r">${chain}</div><p class="och-n">${esc(o.chainNote || "")} <span class="muted">(C = confirmed, L = likely)</span></p></div>` : ""}
    <p class="orig-s">Sources: ${o.sources.map(srcLink).join("; ")}</p>
  </div>`;
}
function originHTML(id) {
  if (!D || !D.origins) return "";
  const os = D.origins.filter(o => (o.anchors || []).includes(id));
  return os.length ? `<h3>Where this line came from</h3>${os.map(o => originBlock(o, true)).join("")}` : "";
}

function init(data, selectFn) {
  D = data; select = selectFn;
  fetch("map.json", { cache: "no-cache" }).then(r => r.json()).then(m => { M = m; build(); });
}
function build() {
  readRamp();
  M.main.regions.forEach(r => names[r.id] = r.name);
  M.inset.regions.forEach(r => names[r.id] = r.name);
  const card = $("#mapcard");
  const chips = $("#mapchips");
  [{ id: "all", label: "All", color: "#f5d08f" }].concat(D.branches.map(b => ({ id: b.id, label: b.label.replace(/ \(.*\)/, ""), color: b.color }))).forEach(b => {
    const c = document.createElement("button");
    c.className = "mchip"; c.style.setProperty("--c", b.color); c.textContent = b.label; c.setAttribute("aria-pressed", b.id === branch);
    c.onclick = () => { branch = b.id; chips.querySelectorAll(".mchip").forEach(x => x.setAttribute("aria-pressed", x === c)); pinned = null; shade(); info(); };
    chips.appendChild(c);
  });
  const mm = $("#mainmap"); mm.setAttribute("viewBox", `0 0 ${M.main.w} ${M.main.h}`);
  const im = $("#insetmap"); im.setAttribute("viewBox", `0 0 ${M.inset.w} ${M.inset.h}`);
  const gm = el("g", {}, mm), gi = el("g", {}, im);
  const add = (g, r, inset) => {
    const p = el("path", { d: r.d, class: "rg" + (inset && CTX.includes(r.id) ? " ctx" : ""), "data-r": r.id, tabindex: inset ? -1 : 0 }, g);
    const t = el("title", {}, p); t.textContent = r.name;
  };
  M.main.regions.forEach(r => add(gm, r, false));
  M.inset.regions.forEach(r => add(gi, r, true));
  el("g", { id: "mainhl" }, mm);
  [mm, im].forEach(svg => {
    svg.addEventListener("pointerover", e => { const r = e.target.dataset && e.target.dataset.r; if (r && !pinned && matchMedia("(hover:hover)").matches) info(r); });
    svg.addEventListener("pointerleave", () => { if (!pinned) info(); });
    svg.addEventListener("click", e => { const r = e.target.dataset && e.target.dataset.r; if (!r) return; pinned = pinned === r ? null : r; mark(); info(pinned || undefined); });
    svg.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.dataset.r) { pinned = e.target.dataset.r; mark(); info(pinned); } });
  });
  $("#mapinfo").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { if (compactView()) hideMap(); select(b.dataset.go, true); } });
  $("#maptoggle").onclick = () => {
    if (compactView()) setMap(mapState === "open" ? "hidden" : "open");
    else setMap(mapState === "open" ? "collapsed" : "open");
  };
  $("#mapbtn").onclick = () => setMap(mapState === "open" ? "hidden" : "open");
  $("#mapclose").onclick = () => hideMap();
  setMap(defaultMapState(), false);
  matchMedia("(max-width:720px)").addEventListener("change", onViewChange);
  matchMedia("(max-height:520px)").addEventListener("change", onViewChange);
  const osum = document.querySelector(".origins summary"); if (osum) osum.textContent = "Where each line came from";
  $("#origins").innerHTML = D.origins.map(o => `<li>${originBlock(o)}</li>`).join("");
  $("#origins").addEventListener("click", e => { const b = e.target.closest("[data-go]"); if (b) { if (compactView()) hideMap(); select(b.dataset.go, true); } });
  $("#mapcredit").textContent = M.credit;
  shade(); info(); sync();
  new ResizeObserver(sync).observe(card);
}
const MKEY = "grim-family-map";
let mapState = "collapsed";
function compactView() { return matchMedia("(max-width:720px), (max-height:520px) and (max-width:1100px)").matches; }
function loadMapPref() { try { return localStorage.getItem(MKEY); } catch (e) { return null; } }
function saveMapPref(v) { try { localStorage.setItem(MKEY, v); } catch (e) {} }
function defaultMapState() {
  const pref = loadMapPref();
  if (compactView()) return pref === "open" ? "open" : "hidden";
  if (pref === "open" || pref === "collapsed" || pref === "hidden") return pref;
  return matchMedia("(min-width:1100px) and (min-height:820px)").matches ? "open" : "collapsed";
}
function hideMap() { setMap("hidden"); }
function setMap(state, remember = true) {
  mapState = state;
  const card = $("#mapcard"), btn = $("#mapbtn"), root = document.documentElement;
  if (!card) return;
  const sheet = compactView();
  card.classList.toggle("sheet-open", sheet && state === "open");
  card.classList.toggle("collapsed", state === "collapsed");
  card.classList.toggle("map-off", state === "hidden");
  root.classList.toggle("map-off", state === "hidden");
  root.classList.toggle("map-sheet", sheet);
  const open = state === "open";
  $("#maptoggle") && $("#maptoggle").setAttribute("aria-expanded", open ? "true" : "false");
  if (btn) {
    btn.textContent = open ? "Hide map" : "Show map";
    btn.setAttribute("aria-label", open ? "Hide map" : "Show map");
    btn.setAttribute("aria-pressed", open ? "true" : "false");
  }
  const cl = $("#mapclose"); if (cl) cl.setAttribute("aria-label", "Hide map");
  if (remember) saveMapPref(state);
  sync();
  window.dispatchEvent(new CustomEvent("mapstate", { detail: { state, user: remember } }));
}
function onViewChange() { setMap(defaultMapState(), false); }
function sync() {
  const card = $("#mapcard");
  const h = (!card || card.classList.contains("map-off") || (compactView() && !card.classList.contains("sheet-open"))) ? 0 : (card.offsetHeight || 0);
  document.documentElement.style.setProperty("--maph", h + "px");
}
function toggleSheet(open) { setMap(open ? "open" : "hidden"); }
function counted() {
  byRegion = {};
  D.people.forEach(p => {
    if (!p.geo || !p.geo.length || (branch !== "all" && p.branch !== branch)) return;
    p.geo.forEach(g => { (byRegion[g.r] = byRegion[g.r] || new Map()); const m = byRegion[g.r]; if (!m.has(p.id)) m.set(p.id, []); m.get(p.id).push(g); });
  });
  // states containing counted counties (context shading on the inset)
  const st = { "42": "ST42", "34": "ST34", "36": "ST36" };
  Object.keys(byRegion).forEach(r => { if (/^\d{5}$/.test(r)) { const s = st[r.slice(0, 2)]; byRegion[s] = byRegion[s] || new Map(); byRegion[r].forEach((v, k) => byRegion[s].set(k, v)); } });
  // living relatives: home STATE only (never a city, county or date)
  liveN = {};
  D.people.forEach(p => {
    if (!p.living || !p.stateR || (branch !== "all" && p.branch !== branch)) return;
    const m = (byRegion[p.stateR] = byRegion[p.stateR] || new Map());
    if (!m.has(p.id)) m.set(p.id, []);
    m.get(p.id).push({ k: "lives", t: p.state, r: p.stateR });
    liveN[p.stateR] = (liveN[p.stateR] || 0) + 1;
  });
  max = Math.max(1, ...Object.entries(byRegion).map(([r, m]) => CTX.includes(r) ? (liveN[r] || 0) : m.size));
}
function shade() {
  counted();
  document.querySelectorAll("#mapcard .rg").forEach(p => {
    const m = byRegion[p.dataset.r], n = m ? m.size : 0;
    const ctx = p.classList.contains("ctx");
    p.style.fill = n ? ramp(ctx ? (liveN[p.dataset.r] ? Math.sqrt(liveN[p.dataset.r] / max) : 0.25) : Math.sqrt(n / max)) : "";
    p.classList.toggle("has", !!n);
    if (p.closest("#insetmap")) p.setAttribute("tabindex", n ? 0 : -1);
  });
  $("#scalemax").textContent = max;
  mark();
}
function mark() {
  const hp = personHl ? D.people.find(p => p.id === personHl) : null;
  const mine = new Set(hp ? (hp.geo || []).map(g => g.r).concat(hp.living && hp.stateR ? [hp.stateR] : []) : []);
  document.querySelectorAll("#mapcard .rg").forEach(p => {
    p.classList.toggle("pin", p.dataset.r === pinned);
    p.classList.toggle("me", mine.has(p.dataset.r));
  });
  // bring highlighted outlines to front
  const front = $("#mainhl"); front.innerHTML = "";
  document.querySelectorAll("#mainmap .rg.me, #mainmap .rg.pin").forEach(p => el("path", { d: p.getAttribute("d"), class: "rgo" + (p.classList.contains("pin") ? " pino" : "") }, front));
}
function info(r) {
  const box = $("#mapinfo");
  if (personHl && !r) {
    const p = D.people.find(x => x.id === personHl);
    box.innerHTML = p.living && p.stateR
      ? `<div class="mi-h">${esc(p.name)}</div><p class="mi-p">Lives in ${esc(p.state)} today (shown by state only).</p>`
      : p.geo && p.geo.length
      ? `<div class="mi-h">${esc(p.name)}</div><ul class="mi-l">${p.geo.map(g => `<li><span class="k">${KIND[g.k]}</span> ${esc(g.t)} <small>${esc(names[g.r] || "")}</small></li>`).join("")}</ul>`
      : `<div class="mi-h">${esc(p.name)}</div><p class="mi-p">${p.living ? "No home state shared for this living relative." : "No mapped places yet."}</p>`;
    return;
  }
  if (!r) { box.innerHTML = `<p class="mi-p">Hover or tap a county or state to see who is listed there. Past generations are counted by county (births, deaths, homes and burials). Living relatives appear by home state only, never a town.</p>`; return; }
  const m = byRegion[r];
  if (!m || !m.size) { box.innerHTML = `<div class="mi-h">${esc(names[r] || r)}</div><p class="mi-p">No one listed${branch !== "all" ? " for this branch" : ""}.</p>`; return; }
  const ctx = CTX.includes(r);
  box.innerHTML = `<div class="mi-h">${esc(names[r])} <span class="mi-n">${m.size} ${m.size === 1 ? "person" : "people"}</span></div>
    ${ctx ? `<p class="mi-p">${liveN[r] ? "Past generations are also shown by county on the main map; living relatives by state only." : "Shown by county on the main map."}</p>` : ""}
    <div class="mi-ppl">${[...m.entries()].map(([id, gs]) => { const p = D.people.find(x => x.id === id); return `<button class="pill" data-go="${id}">${esc(p.name)}<small>${[...new Set(gs.map(g => KIND[g.k]))].join(", ")}</small></button>`; }).join("")}</div>`;
}
function highlightPerson(id) { personHl = id; pinned = null; mark(); info(); }
function collapse() { if (compactView()) return; if (mapState === "open") setMap("collapsed"); }
window.FamilyMap = { init, highlightPerson, collapse, originHTML, open: () => setMap("open"), show: () => setMap("open"), close: () => setMap(compactView() ? "hidden" : "collapsed"), state: () => mapState };
})();
