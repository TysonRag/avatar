/* Guest flow: details -> selfie -> AI postcard -> download/share */
(function(){
  const $ = (id) => document.getElementById(id);
  const SKEY = "fx.session.v1";
  const kiosk = new URLSearchParams(location.search).has("kiosk");
  let cfg = { eventName: "", cardMessage: "Wishing you a joyful festive season", maxPerGuest: 3, themeCount: 12, galleryEnabled: true };
  let session = JSON.parse(localStorage.getItem(SKEY) || "null");
  let selfie = null, result = null;

  const STATUS = ["Warming up the festive magic", "Choosing your Christmas theme", "Hanging the fairy lights", "Wrapping your postcard", "Adding a sprinkle of snow", "Almost there - tying the bow"];

  function show(step) {
    ["details", "selfie", "generating", "result", "fallback"].forEach(s => $("step-" + s).classList.toggle("hidden", s !== step));
    const order = ["details", "selfie", "result"];
    const map = { generating: "selfie", fallback: "selfie" };
    const cur = order.indexOf(map[step] || step);
    document.querySelectorAll("#steps li").forEach((li, i) => { li.classList.toggle("active", i === cur); li.classList.toggle("done", i < cur); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const err = (id, text) => { const el = $(id); el.textContent = text || ""; el.classList.toggle("hidden", !text); };
  const save = () => session ? localStorage.setItem(SKEY, JSON.stringify(session)) : localStorage.removeItem(SKEY);

  function updateRemaining() {
    const left = session?.remaining ?? cfg.maxPerGuest;
    $("remainingNote").textContent = `${left} of ${cfg.maxPerGuest} postcards left.`;
    $("resultLeft").textContent = `${left} left`;
    $("againBtn").disabled = left <= 0;
    $("againBtn").textContent = left > 0 ? "🎲 Try another theme" : "All postcards used";
  }

  function goSelfie() {
    $("selfieTitle").textContent = `Hi ${session.firstName}! Time for your selfie`;
    updateRemaining();
    show("selfie");
  }

  function resetAll() {
    session = null; selfie = null; result = null; save();
    $("detailsForm").reset(); $("preview").innerHTML = "📸"; $("generateBtn").disabled = true;
    err("detailsError"); err("selfieError");
    show("details");
  }

  // ---------- Step 1: details ----------
  $("detailsForm").addEventListener("submit", async (e) => {
    e.preventDefault(); err("detailsError");
    const f = e.target;
    const body = {
      firstName: f.firstName.value, lastName: f.lastName.value, email: f.email.value, mobile: f.mobile.value,
      company: f.company.value, jobTitle: f.jobTitle.value, website: f.website.value,
      popiaConsent: $("popiaConsent").checked, marketingOptIn: $("marketingOptIn").checked, galleryConsent: $("galleryConsent").checked
    };
    document.querySelectorAll(".field").forEach(x => x.classList.remove("invalid"));
    $("popiaWrap").classList.remove("invalid");
    const missing = ["firstName", "lastName", "email", "mobile", "company"].filter(k => !body[k].trim());
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email.trim())) missing.push("email");
    if (!/^\+?[0-9 ()-]{9,20}$/.test(body.mobile.trim())) missing.push("mobile");
    if (missing.length || !body.popiaConsent) {
      missing.forEach(k => f[k].closest(".field").classList.add("invalid"));
      if (!body.popiaConsent) $("popiaWrap").classList.add("invalid");
      return err("detailsError", missing.length ? "Please check the highlighted fields." : "Please accept the privacy notice to continue.");
    }
    const btn = $("detailsBtn"); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Saving…';
    const r = await FX.api("/api/register", { method: "POST", body });
    btn.disabled = false; btn.textContent = "Next: take my selfie →";
    if (!r.ok) {
      (r.data.fields || []).forEach(k => f[k]?.closest(".field")?.classList.add("invalid"));
      return err("detailsError", r.data.error || "Something went wrong. Please try again.");
    }
    session = { entryId: r.data.entryId, token: r.data.token, firstName: r.data.firstName, remaining: r.data.remaining };
    save(); goSelfie();
  });

  // ---------- Step 2: selfie ----------
  async function onFile(e) {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    err("selfieError");
    if (!/^image\//.test(file.type) && !/\.(heic|heif|jpe?g|png|webp)$/i.test(file.name)) return err("selfieError", "Please choose a photo.");
    $("preview").innerHTML = '<span class="spinner" style="border-color:#c7d0e6;border-top-color:#3459a4;width:34px;height:34px"></span>';
    try {
      selfie = await prepareSelfie(file);
      $("preview").innerHTML = `<img src="${selfie}" alt="Your selfie">`;
      $("generateBtn").disabled = false;
    } catch {
      $("preview").innerHTML = "📸"; selfie = null; $("generateBtn").disabled = true;
      err("selfieError", "We couldn't read that photo. Please try a JPG or PNG, or take a new selfie.");
    }
  }
  $("cameraInput").addEventListener("change", onFile);
  $("fileInput").addEventListener("change", onFile);
  $("notYou").addEventListener("click", resetAll);
  $("newGuestBtn").addEventListener("click", resetAll);

  let timer;
  function startProgress() {
    let p = 4, i = 0; $("bar").style.width = p + "%"; $("genStatus").textContent = STATUS[0];
    clearInterval(timer);
    timer = setInterval(() => {
      p = Math.min(92, p + (92 - p) * .09); $("bar").style.width = p + "%";
      if (++i % 4 === 0) $("genStatus").textContent = STATUS[Math.min(STATUS.length - 1, i / 4)];
    }, 800);
  }
  const stopProgress = () => { clearInterval(timer); $("bar").style.width = "100%"; };

  async function generate() {
    if (!selfie || !session) return;
    err("selfieError"); show("generating"); startProgress();
    let r, attempt = 0;
    while (true) {
      r = await FX.api("/api/generate", { method: "POST", body: { entryId: session.entryId, token: session.token, image: selfie }, timeout: 75000 });
      const retryable = r.status === 0 || r.status === 502 || r.status === 504 || (r.status === 503 && r.data.code !== "key");
      if (r.ok || !retryable || attempt >= 2) break;
      attempt++;
      $("genStatus").textContent = "Lots of elves at work - retrying…";
      await new Promise(res => setTimeout(res, 2500 * attempt + Math.random() * 2000));
    }
    if (r.ok) {
      session.remaining = r.data.remaining; save();
      try {
        const card = await composeCard({ photo: r.data.image, greeting: r.data.theme.greeting, message: cfg.cardMessage, eventName: cfg.eventName, themeName: r.data.theme.name });
        result = { ...card, cardId: r.data.cardId, theme: r.data.theme.name };
        stopProgress(); showResult();
        FX.api("/api/cards", { method: "POST", body: { entryId: session.entryId, token: session.token, cardId: r.data.cardId, image: card.dataUrl, themeName: r.data.theme.name }, timeout: 45000 })
          .then(s => { if (s.ok) result.shareUrl = location.origin + s.data.url; });
      } catch (e) { stopProgress(); showFallback("We couldn't finish your postcard design."); }
      return;
    }
    stopProgress();
    const code = r.data.code;
    if (code === "session") { resetAll(); return err("detailsError", r.data.error); }
    if (code === "limit") { session.remaining = 0; save(); updateRemaining(); show("selfie"); return err("selfieError", r.data.error); }
    if (code === "blocked" || code === "noimage" || code === "image") { show("selfie"); return err("selfieError", r.data.error); }
    showFallback(r.data.error);
  }
  $("generateBtn").addEventListener("click", generate);
  $("retryBtn").addEventListener("click", generate);

  function showFallback(msg) { $("fallbackMsg").textContent = (msg || "The AI postcard maker is very busy right now.") + " You can try again, or get a classic festive postcard straight away."; show("fallback"); }

  $("classicBtn").addEventListener("click", async () => {
    if (!selfie) return show("selfie");
    const card = await composeCard({ photo: selfie, greeting: "Season's Greetings", message: cfg.cardMessage, eventName: cfg.eventName, themeName: "Classic Festive", classic: true });
    result = { ...card, theme: "Classic Festive" }; showResult();
  });

  // ---------- Step 3: result ----------
  function showResult() {
    $("resultImg").src = URL.createObjectURL(result.blob);
    $("resultTheme").textContent = result.theme;
    updateRemaining();
    $("shareBtn").classList.toggle("hidden", !(navigator.share));
    $("iosHint").classList.toggle("hidden", !/iPhone|iPad|iPod/.test(navigator.userAgent));
    $("newGuestBtn").classList.toggle("hidden", !kiosk);
    show("result");
  }
  const fileName = () => `festive-postcard-${(session?.firstName || "guest").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`;

  $("downloadBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(result.blob); a.download = fileName();
    document.body.appendChild(a); a.click(); a.remove();
  });
  $("shareBtn").addEventListener("click", async () => {
    const file = new File([result.blob], fileName(), { type: "image/jpeg" });
    const text = `My festive postcard from ${cfg.eventName || "the event"} 🎄`;
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "My festive postcard", text });
      else if (result.shareUrl) await navigator.share({ title: "My festive postcard", text, url: result.shareUrl });
      else $("downloadBtn").click();
    } catch {}
  });
  $("againBtn").addEventListener("click", () => { if ((session?.remaining ?? 0) > 0) { selfie ? generate() : show("selfie"); } });

  // ---------- Init ----------
  document.querySelectorAll("[data-open]").forEach(el => el.addEventListener("click", (e) => { e.preventDefault(); $(el.dataset.open).showModal(); }));
  FX.snow(); FX.mountLogos();
  FX.api("/api/config").then(r => {
    if (!r.ok) return;
    cfg = { ...cfg, ...r.data };
    if (cfg.eventName) { $("eventName").textContent = cfg.eventName; $("eventFooter").textContent = cfg.eventName; }
    $("themeCount").textContent = cfg.themeCount;
    if (!cfg.galleryEnabled) $("galleryWrap").classList.add("hidden");
    if (cfg.privacyContact) $("privacyContact").textContent = ` by contacting ${cfg.privacyContact}`;
    updateRemaining();
  });
  if (session?.entryId) goSelfie(); else show("details");
})();
