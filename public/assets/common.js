/* Shared helpers: snow, logos, API */
(function(){
  const FX = window.FX = {};

  FX.api = async function(path, { method = "GET", body, token, timeout = 30000 } = {}) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (token) headers["Authorization"] = "Bearer " + token;
      const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal });
      let data = {};
      const ct = res.headers.get("content-type") || "";
      if (ct.includes("application/json")) data = await res.json().catch(() => ({}));
      return { status: res.status, ok: res.ok, data, res };
    } catch (e) {
      return { status: 0, ok: false, data: { error: e.name === "AbortError" ? "The request timed out." : "Network problem - please check your connection." } };
    } finally { clearTimeout(t); }
  };

  // Logo chain: admin-uploaded logo -> file in /assets -> null (caller draws a wordmark)
  const logoCache = {};
  FX.loadLogo = function(name) {
    if (logoCache[name]) return logoCache[name];
    const sources = [`/api/asset/${name}`, `/assets/${name}-logo.svg`, `/assets/${name}-logo.png`];
    logoCache[name] = new Promise(resolve => {
      const tryNext = (i) => {
        if (i >= sources.length) return resolve(null);
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => tryNext(i + 1);
        img.src = sources[i];
      };
      tryNext(0);
    });
    return logoCache[name];
  };

  FX.mountLogos = async function() {
    document.querySelectorAll("[data-logo]").forEach(async el => {
      const name = el.getAttribute("data-logo");
      const img = await FX.loadLogo(name);
      if (img) { el.innerHTML = ""; const i = new Image(); i.src = img.src; i.alt = name === "alviva" ? "Alviva Holdings" : "Impactful"; el.appendChild(i); el.classList.add("has-logo"); }
    });
  };

  FX.snow = function(count) {
    const c = document.getElementById("snow");
    if (!c || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = c.getContext("2d");
    let w, h, flakes = [];
    const resize = () => { w = c.width = innerWidth * devicePixelRatio; h = c.height = innerHeight * devicePixelRatio; };
    resize(); addEventListener("resize", resize);
    const n = count || Math.min(90, Math.round(innerWidth / 9));
    for (let i = 0; i < n; i++) flakes.push({ x: Math.random(), y: Math.random(), r: Math.random() * 2.4 + .6, s: Math.random() * .0012 + .0004, d: Math.random() * 6.28 });
    (function tick() {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s; f.d += .01; f.x += Math.sin(f.d) * .0004;
        if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
        ctx.beginPath(); ctx.fillStyle = "rgba(255,255,255," + (.35 + f.r / 6) + ")";
        ctx.arc(f.x * w, f.y * h, f.r * devicePixelRatio, 0, 6.283); ctx.fill();
      }
      requestAnimationFrame(tick);
    })();
  };

  FX.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
})();
