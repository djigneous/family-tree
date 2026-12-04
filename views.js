/* views.js: the Tree / Map / Cone view switch, shared by index.html and cone.html (and the "Clear highlight" chip).
   Tree and Cone are separate pages on the same origin: the switch navigates between them, carrying the current
   person in the URL hash (#id = open their panel, #hl:id = highlight only, #map = open the map). The unlock key,
   theme and map preference all live in localStorage, so there is no second gate and the theme carries over. */
(() => {
"use strict";
const ICONS = {
  tree: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5.5" r="2.4"/><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M12 8v4M12 12H6v3.6M12 12h6v3.6"/></svg>',
  map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.2"/></svg>',
  cone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5L4.5 18.2c0 1.4 3.4 2.6 7.5 2.6s7.5-1.2 7.5-2.6z"/><path d="M5 14.5c1.6 1.1 4 1.7 7 1.7s5.4-.6 7-1.7M8 8.4c1 .5 2.4.8 4 .8s3-.3 4-.8" opacity=".6"/></svg>'
};
const VIEWS = [["tree", "Tree"], ["map", "Map"], ["cone", "Cone"]];
function fadeTo(url) {
  const root = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { location.href = url; return; }
  root.classList.add("view-leave"); setTimeout(() => { location.href = url; }, 170);
}
/* opts: { current: "tree"|"map"|"cone", onTree, onMap, onCone } ; returns { set(view) } */
function mount(host, opts) {
  host.classList.add("vsw-host");
  host.innerHTML = `<div class="vsw" role="radiogroup" aria-label="View"><span class="vsw-ind" aria-hidden="true"></span>${VIEWS.map(([id, label]) =>
    `<button type="button" role="radio" class="vsw-b" data-v="${id}" aria-checked="false" tabindex="-1">${ICONS[id]}<span>${label}</span></button>`).join("")}</div>`;
  const grp = host.querySelector(".vsw"), btns = [...grp.querySelectorAll(".vsw-b")];
  let cur = opts.current;
  const set = v => {
    cur = v; const i = VIEWS.findIndex(x => x[0] === v); grp.style.setProperty("--i", i);
    btns.forEach(b => { const on = b.dataset.v === v; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
  };
  const go = v => {
    if (v === "tree") opts.onTree && opts.onTree(cur);
    else if (v === "map") opts.onMap && opts.onMap(cur);
    else opts.onCone && opts.onCone(cur);
  };
  grp.addEventListener("click", e => { const b = e.target.closest(".vsw-b"); if (b) go(b.dataset.v); });
  grp.addEventListener("keydown", e => {
    const i = btns.indexOf(document.activeElement); if (i < 0) return; let n = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % 3; else if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i + 2) % 3;
    if (n >= 0) { e.preventDefault(); btns[n].focus(); go(btns[n].dataset.v); }
  });
  set(cur);
  return { set };
}
/* "Highlighting NAME  [Clear]" chip shown while a selection is kept after its panel is closed */
function chip(onClear) {
  const el = document.createElement("div");
  el.className = "hlchip"; el.hidden = true; el.setAttribute("role", "status");
  el.innerHTML = '<span class="hl-dot" aria-hidden="true"></span><span class="hl-t">Highlighting <b></b></span><button type="button" class="hl-x">Clear</button>';
  el.querySelector(".hl-x").addEventListener("click", onClear);
  document.body.appendChild(el);
  return { show(name) { el.querySelector("b").textContent = name; el.hidden = false; }, hide() { el.hidden = true; }, el };
}
window.FamilyViews = { mount, chip, go: (page, hash) => fadeTo(page + (hash ? "#" + hash : "")) };
})();
