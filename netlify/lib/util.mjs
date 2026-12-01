import { getStore } from "@netlify/blobs";
import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { purgeCache } from "@netlify/cache";
import { THEMES } from "./themes.mjs";

// Remove cached responses from Netlify's CDN (e.g. after a postcard is deleted).
// Never fails the request: outside Netlify (local dev) it is simply skipped.
export async function purge(tags) {
  try { await purgeCache({ tags }); } catch (e) { if (globalThis.Netlify) console.warn("CDN purge failed", e.message); }
}

export const STORE_NAME = "festive-postcards";
export const store = () => getStore({ name: STORE_NAME, consistency: "strong" });

export const DEFAULT_SETTINGS = {
  geminiKey: "",
  model: "gemini-2.5-flash-image",
  aspectRatio: "4:5",
  eventName: "Alviva Year-End Celebration",
  cardMessage: "Wishing you a joyful festive season and a prosperous 2027",
  maxPerGuest: 3,
  enabledThemes: THEMES.map(t => t.id),
  privacyContact: "",
  publicUrl: ""
};

export const env = (name) => (globalThis.Netlify?.env?.get?.(name) ?? process.env[name] ?? "");

// Security headers for API responses (netlify.toml [[headers]] only covers static files).
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'"
};
export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...SECURITY_HEADERS, ...extraHeaders }
  });
}
export const fail = (message, status = 400, extra = {}) => json({ ok: false, error: message, ...extra }, status);

export async function readJson(req, maxBytes = 6_000_000) {
  const text = await req.text();
  if (text.length > maxBytes) throw Object.assign(new Error("Request too large"), { status: 413 });
  try { return JSON.parse(text || "{}"); } catch { throw Object.assign(new Error("Invalid JSON"), { status: 400 }); }
}

export const newId = (bytes = 9) => randomBytes(bytes).toString("hex");
export const sha256 = (s) => createHash("sha256").update(String(s)).digest("hex");

let cachedSecret = null;
export async function getSecret() {
  if (cachedSecret) return cachedSecret;
  const fromEnv = env("SESSION_SECRET");
  if (fromEnv) return (cachedSecret = fromEnv);
  const s = store();
  let secret = await s.get("config/secret", { type: "text" });
  if (!secret) {
    secret = randomBytes(32).toString("hex");
    await s.set("config/secret", secret);
  }
  return (cachedSecret = secret);
}

export async function sign(value) {
  return createHmac("sha256", await getSecret()).update(value).digest("hex");
}
export async function verify(value, signature) {
  if (!signature || typeof signature !== "string") return false;
  const expected = Buffer.from(await sign(value));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// Settings are read on almost every request. Cache them briefly in each warm
// function instance so a busy event doesn't hammer Blobs. Admin saves clear it.
const SETTINGS_TTL_MS = 10_000;
let settingsCache = null;
export async function getSettings({ fresh = false } = {}) {
  if (!fresh && settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) return { ...settingsCache.value };
  const saved = (await store().get("config/settings", { type: "json" })) || {};
  const value = { ...DEFAULT_SETTINGS, ...saved };
  settingsCache = { at: Date.now(), value };
  return { ...value };
}
export async function saveSettings(settings) {
  await store().setJSON("config/settings", settings);
  settingsCache = { at: Date.now(), value: { ...DEFAULT_SETTINGS, ...settings } };
}

// Safe read-modify-write of a JSON blob. Uses ETags so two requests updating the
// same record at the same moment can't overwrite each other's changes.
// `fn(current)` returns the next value, or `undefined` to abort without writing.
export async function updateJSON(key, fn, attempts = 12) {
  const s = store();
  for (let i = 0; i < attempts; i++) {
    const cur = await s.getWithMetadata(key, { type: "json" });
    const next = await fn(cur?.data ?? null);
    if (next === undefined) return { value: cur?.data ?? null, written: false };
    const res = cur?.etag
      ? await s.setJSON(key, next, { onlyIfMatch: cur.etag })
      : await s.setJSON(key, next, { onlyIfNew: true });
    if (res?.modified !== false) return { value: next, written: true };
    await new Promise(r => setTimeout(r, 25 + Math.random() * 60 * Math.min(i + 1, 5)));
  }
  throw Object.assign(new Error("Busy, please try again"), { status: 503 });
}

// Where AI requests go, in order of preference:
// 1. A key pasted in the admin screen -> straight to Google (best for a live event).
// 2. GEMINI_API_KEY env var. On Netlify this is injected automatically by the
//    Netlify AI Gateway (with GOOGLE_GEMINI_BASE_URL), billed in Netlify credits;
//    otherwise it's your own key set in Netlify and goes straight to Google.
// GEMINI_API_BASE overrides the address (used by the local test mock).
const GOOGLE_BASE = "https://generativelanguage.googleapis.com/v1beta";
export function getGeminiConfig(settings) {
  const override = env("GEMINI_API_BASE");
  if (settings.geminiKey) return { key: settings.geminiKey, base: override || GOOGLE_BASE, source: "admin" };
  const key = env("GEMINI_API_KEY");
  if (!key) return { key: "", base: "", source: "none" };
  const gateway = env("GOOGLE_GEMINI_BASE_URL");
  if (gateway && !override) return { key, base: gateway.replace(/\/+$/, "") + "/v1beta", source: "netlify-ai-gateway" };
  return { key, base: override || GOOGLE_BASE, source: "env" };
}
export async function getGeminiKey(settings) {
  return getGeminiConfig(settings).key;
}

// Guest token = HMAC of the entry id, so nobody can generate on another guest's entry.
export const guestToken = (entryId) => sign(`guest.${entryId}`);
export async function checkGuest(entryId, token) {
  if (!entryId || !/^[a-f0-9]{8,40}$/.test(entryId)) return false;
  return verify(`guest.${entryId}`, token);
}

// Admin token = expiry.hmac
export async function adminToken(hours = 12) {
  const exp = Date.now() + hours * 3600_000;
  return `${exp}.${await sign(`admin.${exp}`)}`;
}
export async function checkAdmin(req) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return verify(`admin.${exp}`, sig);
}

export async function listKeys(prefix) {
  const { blobs } = await store().list({ prefix });
  return blobs.map(b => b.key);
}

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  });
  await Promise.all(workers);
  return out;
}

// Client IP for login lockout. Stored only as a salted hash.
export async function ipKey(req, context) {
  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return sha256(`${await getSecret()}|${ip}`).slice(0, 32);
}

export const clean = (v, max = 120) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
