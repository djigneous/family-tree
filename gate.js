/* Simple question gate. Tree scripts and data load only after a successful check. */
(() => {
  "use strict";
  const KEY = "grim-family-unlocked";
  const EXPECTED = "c6b438b0c071b0875f3579207f8391b6a60e1319b25832a0ad3fe4bc0a5ae7ea";

  async function sha256hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
  }

  function loadTree() {
    if (document.querySelector("script[data-tree='map']")) return;
    const map = document.createElement("script");
    map.src = "map.js";
    map.dataset.tree = "map";
    map.onload = () => {
      const app = document.createElement("script");
      app.src = "app.js";
      app.dataset.tree = "app";
      document.body.appendChild(app);
    };
    document.body.appendChild(map);
  }

  function unlock() {
    document.documentElement.classList.add("unlocked");
    const gate = document.getElementById("gate");
    const app = document.getElementById("app");
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
    loadTree();
  }

  async function init() {
    let stored = "";
    try { stored = localStorage.getItem(KEY) || ""; } catch (e) {}
    if (stored === EXPECTED) {
      unlock();
      return;
    }

    const input = document.getElementById("gate-answer");
    const btn = document.getElementById("gate-go");
    const err = document.getElementById("gate-err");
    if (!input || !btn) return;

    async function submit() {
      const hash = await sha256hex(input.value.trim().toLowerCase());
      if (hash === EXPECTED) {
        try { localStorage.setItem(KEY, hash); } catch (e) {}
        unlock();
        return;
      }
      if (err) {
        err.hidden = false;
        err.textContent = "That's not it";
      }
      input.focus();
      input.select();
    }

    btn.addEventListener("click", submit);
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
    input.focus();
  }

  init();
})();
