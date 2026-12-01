// Load test: simulates guests going through the whole flow.
//   BASE=http://localhost:8888 USERS=1000 ARRIVAL_S=300 node tests/load.mjs
// Each virtual guest: opens the page (HTML, JS, CSS, config) -> registers ->
// generates a postcard (with the same client retries as the real app) -> saves it
// -> 30% try a second theme. A display screen polls the wall every 12s.
const BASE = process.env.BASE || "http://localhost:8888";
const USERS = Number(process.env.USERS || 1000);
const ARRIVAL_S = Number(process.env.ARRIVAL_S || 300); // guests arrive spread over this many seconds
const SECOND_RATE = Number(process.env.SECOND_RATE || 0.3);
const JPEG = "data:image/jpeg;base64," + Buffer.alloc(150_000, 7).toString("base64").replace(/^/, "/9j/"); // ~200KB like a real resized selfie

const stats = {}; const lat = {}; let active = 0, peakActive = 0, done = 0;
const rec = (k, ms, ok, status) => { (lat[k] ||= []).push(ms); const s = (stats[k] ||= { ok: 0, fail: 0, codes: {} }); ok ? s.ok++ : s.fail++; s.codes[status] = (s.codes[status] || 0) + 1; };
async function call(name, path, opts = {}) {
  const t = Date.now();
  try {
    const res = await fetch(BASE + path, { ...opts, signal: AbortSignal.timeout(opts.timeout || 80_000) });
    const data = (res.headers.get("content-type") || "").includes("json") ? await res.json() : await res.arrayBuffer();
    rec(name, Date.now() - t, res.ok, res.status); return { status: res.status, ok: res.ok, data };
  } catch (e) { rec(name, Date.now() - t, false, e.name === "TimeoutError" ? "timeout" : "neterr"); return { status: 0, ok: false, data: {} }; }
}
const post = (name, path, body, timeout) => call(name, path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), timeout });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const outcome = { aiPostcard: 0, fallbackOffered: 0, regFailed: 0 };
async function generateWithRetries(g) {
  let r, attempt = 0;
  while (true) { // mirrors public/assets/app.js
    r = await post("generate", "/api/generate", { entryId: g.entryId, token: g.token, image: JPEG }, 75_000);
    const retryable = r.status === 0 || r.status === 502 || r.status === 504 || (r.status === 503 && r.data.code !== "key");
    if (r.ok || !retryable || attempt >= 2) return r;
    attempt++; await sleep(2500 * attempt + Math.random() * 2000);
  }
}
async function guest(i) {
  active++; peakActive = Math.max(peakActive, active);
  try {
    await Promise.all(["/", "/assets/app.js", "/assets/card.js", "/assets/common.js", "/assets/styles.css", "/assets/alviva-logo.png"].map(p => call("static", p)));
    await call("config", "/api/config");
    await sleep(15_000 + Math.random() * 20_000); // filling in the form
    const reg = await post("register", "/api/register", { firstName: "Load", lastName: `T${i}`, email: `load${i}.${Date.now()}@example.com`, mobile: "+27 82 000 0000", company: "LoadCo", popiaConsent: true, galleryConsent: Math.random() < .6 });
    if (!reg.ok) { outcome.regFailed++; return; }
    await sleep(5_000 + Math.random() * 10_000); // taking the selfie
    const rounds = Math.random() < SECOND_RATE ? 2 : 1;
    for (let k = 0; k < rounds; k++) {
      const g = await generateWithRetries(reg.data);
      if (!g.ok) { outcome.fallbackOffered++; break; }
      outcome.aiPostcard++;
      await post("saveCard", "/api/cards", { entryId: reg.data.entryId, token: reg.data.token, cardId: g.data.cardId, image: "data:image/jpeg;base64," + Buffer.alloc(350_000, 3).toString("base64"), themeName: g.data.theme.name });
      await sleep(5_000);
    }
  } finally { active--; done++; }
}

const t0 = Date.now();
let displayOn = true;
(async () => { while (displayOn) { await call("gallery", "/api/gallery?limit=36"); await sleep(12_000); } })();
const progress = setInterval(() => console.log(`t=${Math.round((Date.now() - t0) / 1000)}s started=${Math.min(USERS, started)} active=${active} done=${done} ai=${outcome.aiPostcard} fallback=${outcome.fallbackOffered}`), 15_000);
let started = 0;
await Promise.all(Array.from({ length: USERS }, async (_, i) => { await sleep(Math.random() * ARRIVAL_S * 1000); started++; return guest(i); }));
displayOn = false; clearInterval(progress);

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
console.log(`\n=== ${USERS} guests, arrivals over ${ARRIVAL_S}s, finished in ${Math.round((Date.now() - t0) / 1000)}s, peak ${peakActive} guests in the flow at once ===`);
console.log("endpoint     ok    fail   p50ms   p95ms   p99ms   status codes");
for (const k of Object.keys(stats)) {
  const s = stats[k];
  console.log(`${k.padEnd(10)} ${String(s.ok).padStart(5)} ${String(s.fail).padStart(6)} ${String(pct(lat[k], .5)).padStart(7)} ${String(pct(lat[k], .95)).padStart(7)} ${String(pct(lat[k], .99)).padStart(7)}   ${JSON.stringify(s.codes)}`);
}
console.log("outcomes:", JSON.stringify(outcome));
