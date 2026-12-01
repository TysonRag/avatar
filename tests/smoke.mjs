// End-to-end API smoke test.  BASE=http://localhost:8888 ADMIN_PASSWORD=... node tests/smoke.mjs
const BASE = process.env.BASE || "http://localhost:8888";
const ADMIN_USER = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin";
// 1x1 white JPEG
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : failN++; console.log(`${cond ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
async function api(path, { method = "GET", body, token } = {}) {
  const res = await fetch(BASE + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = res.headers.get("content-type") || "";
  return { status: res.status, headers: res.headers, data: ct.includes("json") ? await res.json() : await res.text() };
}
const guest = (n) => ({ firstName: "Test", lastName: `Guest${n}`, email: `smoke${n}.${Date.now()}@example.com`, mobile: "+27 82 123 4567", company: "Acme", jobTitle: "QA", popiaConsent: true, marketingOptIn: false, });

// Pages
for (const p of ["/", "/display/", "/admin/", "/assets/app.js", "/assets/card.js", "/assets/alviva-logo.png"]) {
  const r = await fetch(BASE + p); check(`GET ${p}`, r.status === 200, String(r.status));
}
const cfg = await api("/api/config");
check("config ready", cfg.data.ready === true && cfg.data.themeCount === 12);

// Validation
check("register rejects missing consent", (await api("/api/register", { method: "POST", body: { ...guest(0), popiaConsent: false } })).status === 400);
check("register rejects bad email", (await api("/api/register", { method: "POST", body: { ...guest(0), email: "nope" } })).status === 400);
check("register honeypot", (await api("/api/register", { method: "POST", body: { ...guest(0), website: "x" } })).status === 400);

// Register + duplicate merge
const g1 = guest(1);
const r1 = await api("/api/register", { method: "POST", body: g1 });
check("register ok", r1.status === 200 && r1.data.entryId && r1.data.remaining === 3);
const r1b = await api("/api/register", { method: "POST", body: { ...g1, email: g1.email.toUpperCase() } });
check("duplicate email merges", r1b.data.entryId === r1.data.entryId && r1b.data.returning === true);

// Auth on generate
check("generate rejects bad token", (await api("/api/generate", { method: "POST", body: { entryId: r1.data.entryId, token: "x", image: JPEG } })).status === 401);
check("generate rejects non-image", (await api("/api/generate", { method: "POST", body: { entryId: r1.data.entryId, token: r1.data.token, image: "data:text/plain;base64,aGk=" } })).status === 400);

// Generate: postcard comes back to the phone and NOTHING image-like is stored
const gen = await api("/api/generate", { method: "POST", body: { entryId: r1.data.entryId, token: r1.data.token, image: JPEG } });
check("generate ok", gen.status === 200 && gen.data.image?.startsWith("data:image/png") && gen.data.remaining === 2, `${gen.status} ${gen.data.error || ""}`);
check("no postcard upload endpoint", (await fetch(BASE + "/api/cards", { method: "POST", body: "{}" })).status === 404);
check("no postcard download endpoint", (await fetch(BASE + `/api/cards/${gen.data.cardId}`)).status === 404);
check("no public photo wall", (await fetch(BASE + "/api/gallery")).status === 404);
check("API sends security headers", gen.headers.get("x-content-type-options") === "nosniff" && /frame-ancestors 'none'/.test(gen.headers.get("content-security-policy") || ""));

// Display slideshow (fictional AI people) fills itself
let sc = await api("/api/showcase");
check("showcase responds", sc.status === 200 && Array.isArray(sc.data.items) && sc.data.total >= 1);
for (let i = 0; i < 40 && sc.data.items.length < 2; i++) { await new Promise(r => setTimeout(r, 500)); sc = await api("/api/showcase"); }
check("showcase generates images", sc.data.items.length >= 1, `${sc.data.items.length} images`);
if (sc.data.items[0]) { const im = await fetch(BASE + `/api/showcase/${sc.data.items[0].id}`); check("showcase image served", im.status === 200 && /^image\//.test(im.headers.get("content-type"))); }
check("showcase rejects bad ids", (await fetch(BASE + "/api/showcase/..%2Fentries")).status === 404);

// Per-guest limit (max 3) and no repeated themes. Parallel bursts are covered by tests/concurrency.test.mjs
const g2 = (await api("/api/register", { method: "POST", body: guest(2) })).data;
const seq = [];
for (let i = 0; i < 4; i++) seq.push(await api("/api/generate", { method: "POST", body: { entryId: g2.entryId, token: g2.token, image: JPEG } }));
check("limit: 3 succeed, 4th refused", seq.slice(0, 3).every(r => r.status === 200) && seq[3].status === 429 && seq[3].data.code === "limit", seq.map(r => r.status).join(","));
check("no repeated theme", new Set(seq.slice(0, 3).map(r => r.data.theme.id)).size === 3);

// Admin
check("admin rejects bad login", (await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: "wrong-password" } })).status === 401);
check("admin endpoints need auth", (await api("/api/admin/stats")).status === 401);
check("forged admin token rejected", (await api("/api/admin/stats", { token: `${Date.now() + 9e6}.deadbeef` })).status === 401);
const login = await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: ADMIN_PASS } });
check("admin login", login.status === 200 && login.data.token);
const T = login.data.token;
const stats = await api("/api/admin/stats", { token: T });
check("admin stats", stats.status === 200 && stats.data.generated >= 4, JSON.stringify(stats.data));
const entries = await api("/api/admin/entries", { token: T });
check("admin entries (no device info stored)", entries.data.entries.length >= 2 && !("userAgent" in entries.data.entries[0]) && !("galleryConsent" in entries.data.entries[0]));
const csv = await api("/api/admin/export", { token: T });
check("CSV export", csv.status === 200 && String(csv.data).includes(g1.email));
const settings = await api("/api/admin/settings", { token: T });
check("settings never reveal the key", settings.data.settings.geminiKey === "");
check("settings save", (await api("/api/admin/settings", { method: "POST", token: T, body: { eventName: "Smoke Test Event" } })).status === 200);
check("test key", (await api("/api/admin/test-key", { method: "POST", token: T })).status !== 500);
check("old postcard actions removed", (await api("/api/admin/cards", { token: T })).status === 404);
await api("/api/admin/settings", { method: "POST", token: T, body: { eventName: "Alviva Year-End Celebration" } });

// Lockout after repeated wrong passwords (run last: it locks this IP out)
let last;
for (let i = 0; i < 9; i++) last = await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: "guess" + i } });
check("login locks after 8 wrong attempts", last.status === 429);
check("even the right password is refused while locked", (await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: ADMIN_PASS } })).status === 429);

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
