// Verifies the race-safety logic (per-guest limit + duplicate registration)
// against an in-memory store with atomic conditional writes, like Netlify Blobs
// in production. (The local `netlify dev` emulator does not write atomically.)
//   node --test --experimental-test-module-mocks tests/concurrency.test.mjs
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

const data = new Map(); let n = 0;
const tick = () => new Promise(r => setTimeout(r, Math.random() * 15)); // simulate network latency
const atomicStore = {
  async get(k, o = {}) { await tick(); const v = data.get(k); if (!v) return null; return o.type === "json" ? JSON.parse(v.body) : v.body; },
  async getWithMetadata(k, o = {}) { await tick(); const v = data.get(k); if (!v) return null; return { data: o.type === "json" ? JSON.parse(v.body) : v.body, etag: v.etag, metadata: v.metadata || {} }; },
  async getMetadata(k) { await tick(); const v = data.get(k); return v ? { etag: v.etag, metadata: v.metadata || {} } : null; },
  async set(k, body, o = {}) {
    await tick(); // the check-and-write below happens in one step (atomic)
    const cur = data.get(k);
    if (o.onlyIfNew && cur) return { modified: false };
    if (o.onlyIfMatch && (!cur || cur.etag !== o.onlyIfMatch)) return { modified: false };
    const etag = `e${++n}`; data.set(k, { body: typeof body === "string" ? body : body, etag, metadata: o.metadata }); return { modified: true, etag };
  },
  async setJSON(k, v, o) { return this.set(k, JSON.stringify(v), o); },
  async delete(k) { data.delete(k); },
  async list({ prefix = "" } = {}) { return { blobs: [...data.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key, etag: data.get(key).etag })), directories: [] }; }
};
mock.module("@netlify/blobs", { namedExports: { getStore: () => atomicStore } });
mock.module("@netlify/cache", { namedExports: { purgeCache: async () => {} } });

// Mock Gemini
const server = http.createServer((req, res) => { req.resume(); req.on("end", () => setTimeout(() => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] } }] })); }, 50 + Math.random() * 100)); });
await new Promise(r => server.listen(0, r));
process.env.GEMINI_API_BASE = `http://127.0.0.1:${server.address().port}/v1beta`;
process.env.GEMINI_API_KEY = "k"; process.env.SESSION_SECRET = "s";

const register = (await import("../netlify/functions/register.mjs")).default;
const generate = (await import("../netlify/functions/generate.mjs")).default;
const post = (fn, body) => fn(new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } })).then(async r => ({ status: r.status, data: await r.json() }));
const guest = { firstName: "A", lastName: "B", email: "race@example.com", mobile: "+27821234567", company: "C", popiaConsent: true };
const JPEG = "data:image/jpeg;base64,/9j/4AAQ";

test("10 simultaneous registrations with one email create one guest", async () => {
  const rs = await Promise.all(Array.from({ length: 10 }, () => post(register, guest)));
  assert.ok(rs.every(r => r.status === 200));
  assert.equal(new Set(rs.map(r => r.data.entryId)).size, 1);
  assert.equal([...data.keys()].filter(k => k.startsWith("entries/")).length, 1);
  assert.equal(JSON.parse(data.get(`entries/${rs[0].data.entryId}`).body).visits, 10);
});

test("8 simultaneous generates never exceed the 3-postcard limit", async () => {
  const g = (await post(register, { ...guest, email: "burst@example.com" })).data;
  const rs = await Promise.all(Array.from({ length: 8 }, () => post(generate, { entryId: g.entryId, token: g.token, image: JPEG })));
  assert.equal(rs.filter(r => r.status === 200).length, 3, rs.map(r => r.status).join(","));
  assert.equal(rs.filter(r => r.status === 429).length, 5);
  const e = JSON.parse(data.get(`entries/${g.entryId}`).body);
  assert.equal(e.cardsCreated, 3); assert.equal(e.cardIds.length, 3); assert.equal(new Set(e.themesUsed).size, 3);
});

test("a failed AI call gives the slot back", async () => {
  server.removeAllListeners("request");
  server.on("request", (req, res) => { req.resume(); res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: "bad" } })); });
  const g = (await post(register, { ...guest, email: "fail@example.com" })).data;
  const r = await post(generate, { entryId: g.entryId, token: g.token, image: JPEG });
  assert.equal(r.status, 502);
  assert.equal(JSON.parse(data.get(`entries/${g.entryId}`).body).cardsCreated, 0);
  server.close();
});
