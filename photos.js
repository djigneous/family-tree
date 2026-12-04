/* Portraits for deceased relatives (data.json "photo": {src, thumb, caption, credit, source_url, source_title}).
   Adds a round thumbnail to the card and a framed photo to the side panel.
   Living people never get photos (enforced in build_data.py and again here).
   Loaded by theme.js so index.html/app.js need no changes.
   Soft B&W (and a vignette on panel JPEGs only) is baked into photos/*.jpg;
   photos.css is a grayscale safety net and does not add a vignette. */
(() => {
"use strict";
if (!document.querySelector('link[href="photos.css"]')) {
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = "photos.css";
  document.head.appendChild(l);
}
const NS = "http://www.w3.org/2000/svg";
const W = 200, R = 21;
let byId = {}, byName = {};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ok = p => p && p.photo && !p.living && !p.placeholder;

function decorateCards() {
  document.querySelectorAll("#nodes .node[data-id]").forEach(g => {
    const p = byId[g.dataset.id];
    if (!ok(p) || g.querySelector(".pava")) return;
    const cx = W - R + 6, cy = -7, cid = "pclip-" + p.id;
    const a = document.createElementNS(NS, "g"); a.setAttribute("class", "pava");
    a.innerHTML = `<clipPath id="${cid}"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>` +
      `<circle class="pava-ring" cx="${cx}" cy="${cy}" r="${R + 2.5}"/>` +
      `<image href="${esc(p.photo.thumb || p.photo.src)}" x="${cx - R}" y="${cy - R}" width="${2 * R}" height="${2 * R}" clip-path="url(#${cid})" preserveAspectRatio="xMidYMid slice"><title>${esc(p.photo.caption || "Photo")}</title></image>`;
    g.appendChild(a);
  });
}

function decoratePanel() {
  const body = document.getElementById("pbody");
  if (!body || body.querySelector(".pphoto")) return;
  const h = body.querySelector(".pname"); if (!h) return;
  let p = byId[location.hash.slice(1)];
  if (!p || p.name !== h.textContent) p = byName[h.textContent];
  if (!ok(p)) return;
  const f = document.createElement("figure"); f.className = "pphoto";
  const cap = p.photo.caption ? esc(p.photo.caption) : "";
  const creditTxt = p.photo.credit ? esc(p.photo.credit) : "";
  const credit = creditTxt ? `<span class="pphoto-credit">${p.photo.source_url ? `<a class="srclink" href="${esc(p.photo.source_url)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(p.photo.source_title || "Opens in a new tab")}">${creditTxt}<span class="ext" aria-hidden="true">\u2197</span></a>` : creditTxt}</span>` : "";
  const fig = (cap || credit) ? `<figcaption>${cap}${credit}</figcaption>` : "";
  f.innerHTML = `<img src="${esc(p.photo.src)}" alt="${esc("Portrait of " + p.name)}" loading="lazy" decoding="async">` + fig;
  h.insertAdjacentElement("beforebegin", f);
}

function start(data) {
  data.people.forEach(p => { byId[p.id] = p; if (!byName[p.name]) byName[p.name] = p; });
  if (!data.people.some(ok)) return;
  const nodes = document.getElementById("nodes"), body = document.getElementById("pbody");
  if (nodes) new MutationObserver(decorateCards).observe(nodes, { childList: true });
  if (body) new MutationObserver(decoratePanel).observe(body, { childList: true });
  decorateCards(); decoratePanel();
}
function go() { fetch("data.json").then(r => r.json()).then(start).catch(() => {}); }
document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", go) : go();
})();
