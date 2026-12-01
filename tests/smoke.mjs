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
const guest = (n) => ({ firstName: "Test", lastName: `Guest${n}`, email: `smoke${n}.${Date.now()}@example.com`, mobile: "+27 82 123 4567", company: "Acme", jobTitle: "QA", popiaConsent: true, marketingOptIn: false, galleryConsent: true });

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

// Generate + save card
const gen = await api("/api/generate", { method: "POST", body: { entryId: r1.data.entryId, token: r1.data.token, image: JPEG } });
check("generate ok", gen.status === 200 && gen.data.image?.startsWith("data:image/png") && gen.data.remaining === 2, `${gen.status} ${gen.data.error || ""}`);
const save = await api("/api/cards", { method: "POST", body: { entryId: r1.data.entryId, token: r1.data.token, cardId: gen.data.cardId, image: JPEG, themeName: gen.data.theme?.name } });
check("save card ok", save.status === 200 && save.data.url);
const img = await fetch(BASE + save.data.url);
check("card image served", img.status === 200 && img.headers.get("content-type") === "image/jpeg");
check("save rejects someone else's card", (await api("/api/cards", { method: "POST", body: { entryId: r1b.data.entryId, token: r1.data.token, cardId: "deadbeefdeadbeefdead", image: JPEG } })).status === 404);
const gal = await api("/api/gallery");
check("gallery shows card", gal.data.items.some(i => i.id === gen.data.cardId));

// Per-guest limit (max 3) and no repeated themes. Parallel bursts are covered by tests/concurrency.test.mjs
const g2 = (await api("/api/register", { method: "POST", body: guest(2) })).data;
const seq = [];
for (let i = 0; i < 4; i++) seq.push(await api("/api/generate", { method: "POST", body: { entryId: g2.entryId, token: g2.token, image: JPEG } }));
check("limit: 3 succeed, 4th refused", seq.slice(0, 3).every(r => r.status === 200) && seq[3].status === 429 && seq[3].data.code === "limit", seq.map(r => r.status).join(","));
check("no repeated theme", new Set(seq.slice(0, 3).map(r => r.data.theme.id)).size === 3);

// Admin
check("admin rejects bad login", (await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: "wrong" } })).status === 401);
check("admin endpoints need auth", (await api("/api/admin/stats")).status === 401);
const login = await api("/api/admin/login", { method: "POST", body: { username: ADMIN_USER, password: ADMIN_PASS } });
check("admin login", login.status === 200 && login.data.token);
const T = login.data.token;
const stats = await api("/api/admin/stats", { token: T });
check("admin stats", stats.status === 200 && stats.data.generated >= 4, JSON.stringify(stats.data));
const entries = await api("/api/admin/entries", { token: T });
check("admin entries (no user agent leaked)", entries.data.entries.length >= 2 && !("userAgent" in entries.data.entries[0]));
const csv = await api("/api/admin/export", { token: T });
check("CSV export", csv.status === 200 && String(csv.data).includes(g1.email));
const settings = await api("/api/admin/settings", { token: T });
check("settings hide key", settings.data.settings.geminiKey === "");
check("settings save", (await api("/api/admin/settings", { method: "POST", token: T, body: { eventName: "Smoke Test Event" } })).status === 200);
check("test key", (await api("/api/admin/test-key", { method: "POST", token: T })).status !== 500);
check("hide card", (await api("/api/admin/card-hide", { method: "POST", token: T, body: { id: gen.data.cardId } })).status === 200);
check("hidden card gone from wall", !(await api("/api/gallery")).data.items.some(i => i.id === gen.data.cardId));
check("delete card", (await api("/api/admin/card-delete", { method: "POST", token: T, body: { id: gen.data.cardId } })).status === 200);
check("deleted card 404", (await fetch(BASE + save.data.url)).status === 404);
await api("/api/admin/settings", { method: "POST", token: T, body: { eventName: "Alviva Year-End Celebration" } });

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
