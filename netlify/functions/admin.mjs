import {
  json, fail, readJson, store, env, adminToken, checkAdmin, getSettings, saveSettings,
  listKeys, mapLimit, clean, DEFAULT_SETTINGS, purge, getGeminiConfig
} from "../lib/util.mjs";
import { THEMES } from "../lib/themes.mjs";
import { timingSafeEqual, createHash } from "node:crypto";

const same = (a, b) => timingSafeEqual(createHash("sha256").update(String(a ?? "")).digest(), createHash("sha256").update(String(b ?? "")).digest());

const csvCell = (v) => {
  let s = v == null ? "" : String(v);
  if (/^[=@]/.test(s) || /^[+\-][^0-9 ]/.test(s)) s = "'" + s; // protect against spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function allEntries() {
  const s = store();
  const keys = await listKeys("entries/");
  const rows = await mapLimit(keys, 25, k => s.get(k, { type: "json" }));
  return rows.filter(Boolean).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

async function deletePrefix(prefix) {
  const s = store();
  const keys = await listKeys(prefix);
  await mapLimit(keys, 25, k => s.delete(k));
  return keys.length;
}

export default async (req, context) => {
  const action = context.params?.action;
  const s = store();

  if (action === "login") {
    const body = await readJson(req, 5_000).catch(() => ({}));
    const user = env("ADMIN_USERNAME") || "admin";
    const pass = env("ADMIN_PASSWORD") || "admin";
    await new Promise(r => setTimeout(r, 400)); // slow down guessing
    if (!(same(body.username, user) & same(body.password, pass))) return fail("Incorrect username or password", 401);
    return json({ ok: true, token: await adminToken(12), defaultPassword: pass === "admin" });
  }

  if (!(await checkAdmin(req))) return fail("Please sign in again", 401, { code: "auth" });

  switch (action) {
    case "settings": {
      const settings = await getSettings();
      if (req.method === "GET") {
        const k = settings.geminiKey || "";
        return json({
          ok: true,
          settings: { ...settings, geminiKey: "", geminiKeyHint: k ? `••••${k.slice(-4)}` : "", geminiKeyFromEnv: Boolean(env("GEMINI_API_KEY")), geminiSource: getGeminiConfig(settings).source },
          themes: THEMES.map(({ id, name, greeting }) => ({ id, name, greeting }))
        });
      }
      const b = await readJson(req, 20_000);
      const next = { ...settings };
      if (typeof b.geminiKey === "string" && b.geminiKey.trim()) next.geminiKey = b.geminiKey.trim();
      if (b.clearGeminiKey) next.geminiKey = "";
      for (const k of ["model", "aspectRatio", "eventName", "cardMessage", "privacyContact", "publicUrl"]) {
        if (typeof b[k] === "string") next[k] = clean(b[k], 200);
      }
      if (b.maxPerGuest != null) next.maxPerGuest = Math.max(1, Math.min(10, Number(b.maxPerGuest) || DEFAULT_SETTINGS.maxPerGuest));
      if (typeof b.galleryEnabled === "boolean") next.galleryEnabled = b.galleryEnabled;
      if (Array.isArray(b.enabledThemes)) next.enabledThemes = b.enabledThemes.filter(id => THEMES.some(t => t.id === id));
      if (!next.model) next.model = DEFAULT_SETTINGS.model;
      await saveSettings(next);
      await purge(["config", "gallery"]);
      return json({ ok: true });
    }

    case "test-key": {
      const settings = await getSettings();
      const { key, base, source } = getGeminiConfig(settings);
      if (!key) return fail("No Gemini key saved yet", 400);
      const via = source === "netlify-ai-gateway" ? "Netlify AI Gateway" : "your Gemini key";
      if (source === "netlify-ai-gateway") {
        // The gateway doesn't list models, so make a tiny real call instead.
        const res = await fetch(`${base}/models/gemini-flash-lite-latest:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify({ contents: [{ parts: [{ text: "Say OK" }] }] }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return fail(`${via}: ${data?.error?.message || `returned ${res.status}`}`, 400);
        return json({ ok: true, model: settings.model, displayName: `${settings.model} via ${via}`, source });
      }
      const res = await fetch(`${base}/models/${encodeURIComponent(settings.model)}`, { headers: { "x-goog-api-key": key } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return fail(data?.error?.message || `Gemini returned ${res.status}`, 400);
      return json({ ok: true, model: data.name, displayName: `${data.displayName} via ${via}`, source });
    }

    case "stats": {
      const [entries, gen, fails, cards, gallery] = await Promise.all([
        listKeys("entries/"), listKeys("stats/gen/"), listKeys("stats/fail/"), listKeys("cards/"), listKeys("gallery/")
      ]);
      return json({ ok: true, entries: entries.length, generated: gen.length, failed: fails.length, saved: cards.length, onWall: gallery.length });
    }

    case "entries": {
      const rows = await allEntries();
      return json({ ok: true, entries: rows.map(({ userAgent, ...r }) => r) });
    }

    case "export": {
      const rows = await allEntries();
      const cols = ["createdAt", "firstName", "lastName", "email", "mobile", "company", "jobTitle", "popiaConsent", "marketingOptIn", "galleryConsent", "cardsCreated", "themesUsed", "visits"];
      const lines = [cols.join(",")].concat(rows.map(r => cols.map(c => csvCell(Array.isArray(r[c]) ? r[c].join("; ") : r[c])).join(",")));
      return new Response("\ufeff" + lines.join("\n"), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="festive-postcard-leads-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" }
      });
    }

    case "cards": {
      const [cardKeys, galleryKeys] = await Promise.all([listKeys("cards/"), listKeys("gallery/")]);
      const onWall = new Set(galleryKeys.map(k => k.split("-").pop()));
      const metas = await mapLimit(cardKeys, 25, async k => ({ id: k.slice(6), ...((await s.getMetadata(k))?.metadata || {}) }));
      return json({ ok: true, cards: metas.map(m => ({ ...m, onWall: onWall.has(m.id) })).sort((a, b) => (b.ts || 0) - (a.ts || 0)) });
    }

    case "card-hide":
    case "card-delete": {
      const b = await readJson(req, 2_000);
      const id = String(b.id || "");
      if (!/^[a-f0-9]{10,40}$/.test(id)) return fail("Invalid id");
      const galleryKeys = (await listKeys("gallery/")).filter(k => k.endsWith(`-${id}`));
      await Promise.all(galleryKeys.map(k => s.delete(k)));
      if (action === "card-delete") await s.delete(`cards/${id}`);
      await purge(action === "card-delete" ? ["gallery", `card-${id}`] : ["gallery"]);
      return json({ ok: true });
    }

    case "upload-asset": {
      const b = await readJson(req, 3_000_000);
      if (!["alviva", "impactful"].includes(b.name)) return fail("Unknown asset");
      if (b.remove) { await s.delete(`assets/${b.name}`); return json({ ok: true }); }
      const m = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(b.dataUrl || "");
      if (!m) return fail("Please upload a PNG, JPG, WEBP or SVG logo");
      await s.set(`assets/${b.name}`, Buffer.from(m[2], "base64"), { metadata: { contentType: m[1] } });
      return json({ ok: true });
    }

    case "purge-images": {
      const n = (await deletePrefix("cards/")) + (await deletePrefix("gallery/"));
      await purge(["cards", "gallery"]);
      return json({ ok: true, deleted: n });
    }

    case "purge-all": {
      const b = await readJson(req, 2_000);
      if (b.confirm !== "DELETE") return fail("Type DELETE to confirm");
      let n = 0;
      for (const p of ["cards/", "gallery/", "entries/", "email/", "stats/"]) n += await deletePrefix(p);
      await purge(["cards", "gallery"]);
      return json({ ok: true, deleted: n });
    }

    default:
      return fail("Unknown action", 404);
  }
};
export const config = { path: "/api/admin/:action", method: ["GET", "POST"] };
