(function(){
  const $ = (id) => document.getElementById(id);
  const esc = FX.esc;
  let token = sessionStorage.getItem("fx.admin");
  let settings = null, themes = [], entries = [];

  const call = async (action, opts = {}) => {
    const r = await FX.api(`/api/admin/${action}`, { ...opts, token, timeout: 60000 });
    if (r.status === 401 && action !== "login") { logout(); }
    return r;
  };
  const msg = (el, text, type = "info") => { el.textContent = text; el.className = `msg ${type}`; el.classList.toggle("hidden", !text); };

  function logout() { token = null; sessionStorage.removeItem("fx.admin"); $("appView").classList.add("hidden"); $("loginView").classList.remove("hidden"); }
  $("logout").onclick = logout;

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await FX.api("/api/admin/login", { method: "POST", body: { username: $("u").value, password: $("p").value } });
    if (!r.ok) return msg($("loginErr"), r.data.error || "Sign in failed", "error");
    token = r.data.token; sessionStorage.setItem("fx.admin", token);
    start();
  });

  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => {
    document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("hidden", t.id !== "tab-" + b.dataset.tab));
    ({ dash: loadDash, entries: loadEntries, logos: loadLogos })[b.dataset.tab]?.();
  });

  async function loadSettings() {
    const r = await call("settings");
    if (!r.ok) return;
    settings = r.data.settings; themes = r.data.themes;
    $("sModel").value = settings.model; $("sRatio").value = settings.aspectRatio;
    $("sEvent").value = settings.eventName; $("sMsg").value = settings.cardMessage; $("sMax").value = settings.maxPerGuest;
    $("sUrl").value = settings.publicUrl; $("sContact").value = settings.privacyContact;
    $("keyHint").textContent = settings.geminiKeyHint
      ? `Using your saved key ${settings.geminiKeyHint}, straight to Google. Stored on the server only, never sent to guests' phones.`
      : settings.geminiSource === "netlify-ai-gateway"
        ? "No key saved: using Netlify's built-in AI Gateway (billed in Netlify credits, low limits on the Free plan). Paste your own paid Gemini key for a live event."
        : settings.geminiKeyFromEnv ? "Using the GEMINI_API_KEY environment variable." : "No key saved yet.";
    $("themeList").innerHTML = themes.map(t => `<label><input type="checkbox" value="${esc(t.id)}" ${settings.enabledThemes.includes(t.id) ? "checked" : ""}><span><b>${esc(t.name)}</b><small>Greeting: ${esc(t.greeting)}</small></span></label>`).join("");
  }

  $("saveSettings").onclick = async () => {
    const body = { model: $("sModel").value.trim(), aspectRatio: $("sRatio").value, eventName: $("sEvent").value, cardMessage: $("sMsg").value, maxPerGuest: Number($("sMax").value), publicUrl: $("sUrl").value.trim(), privacyContact: $("sContact").value.trim() };
    if ($("sKey").value.trim()) body.geminiKey = $("sKey").value.trim();
    const r = await call("settings", { method: "POST", body });
    $("saveMsg").textContent = r.ok ? "✓ Saved" : (r.data.error || "Save failed");
    $("sKey").value = ""; await loadSettings(); setTimeout(() => $("saveMsg").textContent = "", 3000);
  };
  $("clearKey").onclick = async () => { if (!confirm("Remove the saved Gemini key?")) return; await call("settings", { method: "POST", body: { clearGeminiKey: true } }); loadSettings(); };
  $("testKey").onclick = async () => {
    msg($("keyMsg"), "Testing…");
    const r = await call("test-key", { method: "POST", body: {} });
    msg($("keyMsg"), r.ok ? `✓ Key works. Model found: ${r.data.displayName || r.data.model}` : `✗ ${r.data.error}`, r.ok ? "info" : "error");
  };
  $("saveThemes").onclick = async () => {
    const enabledThemes = [...document.querySelectorAll("#themeList input:checked")].map(i => i.value);
    if (!enabledThemes.length) return ($("themeMsg").textContent = "Switch on at least one theme.");
    const r = await call("settings", { method: "POST", body: { enabledThemes } });
    $("themeMsg").textContent = r.ok ? `✓ ${enabledThemes.length} themes active` : "Save failed";
  };

  async function loadDash() {
    const r = await call("stats");
    if (r.ok) {
      const d = r.data;
      $("kpis").innerHTML = [["Guests registered", d.entries], ["AI postcards created", d.generated], ["Failed attempts", d.failed], ["Slideshow images", `${d.showcase} / 10`]]
        .map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
    }
    if (!settings) await loadSettings();
    const checks = [
      [Boolean(settings?.geminiKeyHint), settings?.geminiKeyHint ? "Your own Gemini key saved" : "No own Gemini key: using Netlify's built-in AI (fine for a demo, too limited for a big event)"],
      [(settings?.enabledThemes || []).length >= 10, `${(settings?.enabledThemes || []).length} postcard themes switched on`],
      [Boolean(await FX.loadLogo("alviva")), "Alviva logo in place"],
      [Boolean(await FX.loadLogo("impactful")), "Impactful logo in place"],
      [Boolean(settings?.privacyContact), "Privacy contact added"]
    ];
    $("checks").innerHTML = checks.map(([ok, t]) => `<li>${ok ? "✅" : "⚠️"} ${esc(t)}</li>`).join("");
    const url = settings?.publicUrl || location.origin + "/";
    const qr = qrcode(0, "M"); qr.addData(url); qr.make();
    $("qrMini").innerHTML = qr.createSvgTag(6, 0); $("qrUrl").textContent = url;
    $("dlQr").onclick = () => { const a = document.createElement("a"); a.href = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr.createSvgTag(12, 4)); a.download = "festive-postcards-qr.svg"; a.click(); };
  }
  $("refreshDash").onclick = loadDash;

  function renderEntries() {
    const q = $("search").value.toLowerCase();
    const rows = entries.filter(e => !q || [e.firstName, e.lastName, e.email, e.company, e.mobile].join(" ").toLowerCase().includes(q));
    $("entryRows").innerHTML = rows.map(e => `<tr><td>${esc(new Date(e.createdAt).toLocaleString())}</td><td>${esc(e.firstName)} ${esc(e.lastName)}</td><td>${esc(e.email)}</td><td>${esc(e.mobile)}</td><td>${esc(e.company)}</td><td>${esc(e.jobTitle)}</td><td>${e.marketingOptIn ? '<span class="badge">Yes</span>' : '<span class="badge no">No</span>'}</td><td>${e.cardsCreated || 0}</td></tr>`).join("") || `<tr><td colspan="8" class="note">${entries.length ? `No guests match “${esc(q)}”. <a href="#" id="clearSearch">Clear search</a>` : "No guests yet."}</td></tr>`;
    $("entryCount").textContent = entries.length ? `Showing ${rows.length} of ${entries.length} guest${entries.length === 1 ? "" : "s"}` : "";
    const c = document.getElementById("clearSearch"); if (c) c.onclick = (ev) => { ev.preventDefault(); $("search").value = ""; renderEntries(); };
  }
  async function loadEntries() {
    // Browsers sometimes autofill the saved admin username into this box, which hides every guest
    if ($("search").value && $("search").value === $("u").value) $("search").value = "";
    const r = await call("entries");
    if (r.ok) { entries = r.data.entries; renderEntries(); }
    else $("entryRows").innerHTML = `<tr><td colspan="8" class="note">Couldn't load guests: ${esc(r.data.error || "please refresh")}</td></tr>`;
  }
  $("search").oninput = renderEntries; $("reloadEntries").onclick = loadEntries;
  $("exportCsv").onclick = async () => {
    const res = await fetch("/api/admin/export", { headers: { Authorization: "Bearer " + token } });
    if (!res.ok) return alert("Export failed");
    const blob = await res.blob(); const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `festive-postcard-leads-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };

  async function loadLogos() {
    for (const n of ["alviva", "impactful"]) {
      const img = new Image(); img.onerror = () => { img.onerror = null; img.src = n === "alviva" ? "/assets/alviva-logo.png" : "/assets/impactful-logo.svg"; };
      img.src = `/api/asset/${n}?t=${Date.now()}`; $("prev-" + n).innerHTML = ""; $("prev-" + n).appendChild(img);
    }
  }
  document.querySelectorAll("[data-asset]").forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 2_000_000) return alert("Please use a logo under 2 MB.");
    const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    const r = await call("upload-asset", { method: "POST", body: { name: inp.dataset.asset, dataUrl } });
    if (!r.ok) alert(r.data.error || "Upload failed"); loadLogos(); inp.value = "";
  });
  document.querySelectorAll("[data-remove]").forEach(b => b.onclick = async () => { await call("upload-asset", { method: "POST", body: { name: b.dataset.remove, remove: true } }); loadLogos(); });

  $("resetShowcase").onclick = async () => {
    if (!confirm("Replace the display slideshow images with a new set? This uses some AI credits.")) return;
    const r = await call("showcase-reset", { method: "POST", body: {} });
    msg($("dataMsg"), r.ok ? "✓ Cleared. Open the display screen and new images will appear over the next few minutes." : r.data.error, r.ok ? "info" : "error");
  };
  $("purgeAll").onclick = async () => {
    const c = prompt("This permanently deletes every guest record. Type DELETE to confirm.");
    if (c !== "DELETE") return;
    const r = await call("purge-all", { method: "POST", body: { confirm: "DELETE" } });
    msg($("dataMsg"), r.ok ? `✓ Deleted ${r.data.deleted} items.` : r.data.error, r.ok ? "info" : "error");
  };

  async function start() {
    $("loginView").classList.add("hidden"); $("appView").classList.remove("hidden");
    await loadSettings(); loadDash();
  }
  if (token) start();
})();
