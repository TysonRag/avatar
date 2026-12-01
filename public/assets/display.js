/* Big-screen display: QR code + festive slideshow of sample postcards.
   Slides are AI images of fictional people, composed into the same branded
   postcard guests receive. No guest photos are ever shown or stored. */
(async function () {
  const $ = (id) => document.getElementById(id);
  FX.snow(140); FX.mountLogos();
  fairyLights();

  const params = new URLSearchParams(location.search);
  const cfg = (await FX.api("/api/config")).data || {};
  if (cfg.eventName) $("eventName").textContent = cfg.eventName;
  const target = params.get("url") || cfg.publicUrl || (location.origin + "/");
  try { // never let a QR problem stop the slideshow
    const qr = qrcode(0, "M"); qr.addData(target); qr.make();
    $("qr").innerHTML = qr.createSvgTag(8, 0);
  } catch (e) { $("qr").textContent = target; console.error("QR failed", e); }

  const themes = cfg.themes || [];
  $("ticker").innerHTML = themes.length
    ? themes.concat(themes).map(t => `✦ ${FX.esc(t)}`).join("<em>•</em>")
    : "✦ 12 festive postcard themes ✦ Snap a selfie ✦ Download &amp; share";

  // ---- slideshow ----
  const SLIDE_MS = 8000;
  const slides = []; // { id, el }
  let current = -1;
  const known = new Set();

  async function addSlide(item) {
    known.add(item.id);
    try {
      const card = await composeCard({
        photo: `/api/showcase/${item.id}`, greeting: item.greeting,
        message: cfg.cardMessage || "", eventName: cfg.eventName || "", themeName: item.theme
      });
      const url = URL.createObjectURL(card.blob);
      const el = document.createElement("div");
      el.className = "slide";
      el.innerHTML = `<div class="bg"></div><div class="pc"><img alt="Sample festive postcard"></div><div class="tag">Sample postcard · <b></b></div>`;
      el.querySelector(".bg").style.backgroundImage = `url("${url}")`;
      el.querySelector("img").src = url;
      el.querySelector(".tag b").textContent = item.theme;
      $("frame").appendChild(el);
      slides.push({ id: item.id, el });
      renderDots();
      if (slides.length === 1) show(0);
    } catch (e) { known.delete(item.id); console.error("slide failed", e); }
  }

  function show(i) {
    if (!slides.length) return;
    if (current >= 0) slides[current]?.el.classList.remove("on");
    current = i % slides.length;
    slides[current].el.classList.add("on");
    $("placeholder").style.display = "none";
    renderDots();
  }
  function renderDots() {
    $("dots").innerHTML = slides.map((_, i) => `<i class="${i === current ? "on" : ""}"></i>`).join("");
  }
  setInterval(() => { if (slides.length > 1) show(current + 1); }, SLIDE_MS);

  async function refresh() {
    const r = await FX.api("/api/showcase");
    if (!r.ok) return setTimeout(refresh, 30000);
    $("total").textContent = r.data.total;
    for (const item of r.data.items) if (!known.has(item.id)) await addSlide(item);
    // Poll faster while the slideshow images are still being created
    setTimeout(refresh, r.data.filling ? 15000 : 60000);
  }
  refresh();

  function fairyLights() {
    const colours = ["#ffcc00", "#00a29a", "#e8453c", "#ffffff", "#3459a4"];
    const w = 1600, n = 32;
    let path = "M0 6", bulbs = "";
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w, y = i % 2 ? 22 : 6;
      path += ` Q${x - w / n / 2} ${y + 10} ${x} ${y}`;
      if (i) bulbs += `<g class="bulb" style="animation-delay:${(i % 5) * .45}s"><rect x="${x - 3}" y="${y - 1}" width="6" height="5" fill="#3a3f5c"/><ellipse cx="${x}" cy="${y + 11}" rx="6" ry="9" fill="${colours[i % colours.length]}" style="filter:drop-shadow(0 0 6px ${colours[i % colours.length]})"/></g>`;
    }
    $("lights").innerHTML = `<svg viewBox="0 0 ${w} 46" preserveAspectRatio="none"><path d="${path}" stroke="#1b2456" stroke-width="2" fill="none"/>${bulbs}</svg>`;
  }
})();
