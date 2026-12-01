import { json, fail, readJson, store, newId, checkGuest, getSettings, getGeminiConfig, updateJSON } from "../lib/util.mjs";
import { THEMES, buildPrompt } from "../lib/themes.mjs";
import { generateImage } from "../lib/gemini.mjs";

const FRIENDLY = {
  busy: "Our elves are very busy right now. Please try again in a moment.",
  unavailable: "The festive magic machine is temporarily unavailable. Please try again.",
  timeout: "That took a little too long. Please try again.",
  blocked: "We couldn't use that photo. Please try a clear, well-lit selfie of your face.",
  noimage: "We couldn't create a postcard from that photo. Please try a different selfie.",
  key: "The postcard booth isn't set up yet. Please ask the stand team for help.",
  request: "Something went wrong creating your postcard. Please try again."
};

export default async (req) => {
  let body;
  try { body = await readJson(req, 6_000_000); } catch (e) { return fail(e.message, e.status || 400); }
  const { entryId, token, image } = body;
  if (!(await checkGuest(entryId, token))) return fail("Your session has expired. Please register again.", 401, { code: "session" });

  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image || "");
  if (!m) return fail("Please upload a JPG or PNG photo.", 400, { code: "image" });
  if (m[2].length > 4_400_000) return fail("That photo is too large. Please try another.", 413, { code: "image" });

  const s = store();
  const entryKey = `entries/${entryId}`;
  const settings = await getSettings();
  const { key, base } = getGeminiConfig(settings);
  if (!key) return fail(FRIENDLY.key, 503, { code: "key" });
  const enabled = THEMES.filter(t => settings.enabledThemes.includes(t.id));
  if (!enabled.length) return fail(FRIENDLY.key, 503, { code: "key" });

  // Reserve one postcard slot up front (atomic), so rapid double-taps or several
  // tabs can't go past the per-guest limit or spend extra AI quota.
  // The theme is chosen inside the same atomic update, so parallel requests never get the same theme.
  let entry, theme, limitHit = false;
  try {
    ({ value: entry } = await updateJSON(entryKey, cur => {
      if (!cur) return undefined;
      if ((cur.cardsCreated || 0) >= settings.maxPerGuest) { limitHit = true; return undefined; }
      const used = cur.themesUsed || [];
      const unused = enabled.filter(t => !used.includes(t.id));
      const pool = unused.length ? unused : enabled;
      theme = pool[Math.floor(Math.random() * pool.length)];
      return { ...cur, cardsCreated: (cur.cardsCreated || 0) + 1, themesUsed: [...used, theme.id] };
    }));
  } catch (e) { return fail("Lots of guests right now. Please try again.", 503, { code: "busy", retryable: true }); }
  if (!entry) return fail("We couldn't find your details. Please register again.", 401, { code: "session" });
  if (limitHit) return fail(`You've created the maximum of ${settings.maxPerGuest} postcards. Enjoy them!`, 429, { code: "limit", remaining: 0 });

  try {
    const result = await generateImage({
      key, base, model: settings.model, prompt: buildPrompt(theme),
      imageB64: m[2], mimeType: m[1], aspectRatio: settings.aspectRatio
    });
    // The postcard image is returned to the guest's phone only. It is never stored.
    const cardId = newId(10);
    const { value: fresh } = await updateJSON(entryKey, cur => ({ ...(cur || entry), lastCardAt: new Date().toISOString() }));
    await s.setJSON(`stats/gen/${cardId}`, { t: Date.now(), theme: theme.id, ok: true });

    return json({
      ok: true,
      cardId,
      image: `data:${result.mimeType};base64,${result.data}`,
      theme: { id: theme.id, name: theme.name, greeting: theme.greeting },
      remaining: Math.max(0, settings.maxPerGuest - (fresh.cardsCreated || 0))
    });
  } catch (e) {
    // Give the reserved slot back: a failed attempt shouldn't count against the guest.
    await updateJSON(entryKey, cur => {
      if (!cur) return undefined;
      const used = [...(cur.themesUsed || [])];
      const i = used.lastIndexOf(theme.id); if (i >= 0) used.splice(i, 1);
      return { ...cur, cardsCreated: Math.max(0, (cur.cardsCreated || 1) - 1), themesUsed: used };
    }).catch(() => {});
    const kind = e.kind || "request";
    console.error("generate failed", kind, e.status, e.message);
    await s.setJSON(`stats/fail/${Date.now()}-${newId(3)}`, { t: Date.now(), kind, msg: String(e.message).slice(0, 300) }).catch(() => {});
    const status = kind === "busy" ? 503 : kind === "blocked" || kind === "noimage" ? 422 : kind === "key" ? 503 : 502;
    return fail(FRIENDLY[kind] || FRIENDLY.request, status, { code: kind, retryable: ["busy", "unavailable", "timeout"].includes(kind) });
  }
};
export const config = {
  path: "/api/generate", method: ["POST"],
  // Caps AI spend from any one IP. Each guest is also limited per email (maxPerGuest).
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
