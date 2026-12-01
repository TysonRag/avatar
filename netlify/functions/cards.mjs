import { json, fail, readJson, store, checkGuest, getSettings, purge } from "../lib/util.mjs";

// POST /api/cards       -> save the finished, branded postcard (composed in the browser)
// GET  /api/cards/:id   -> serve a postcard image (unguessable id, used for share links + display wall)
export default async (req, context) => {
  const s = store();
  const id = context.params?.id;

  if (req.method === "GET") {
    if (!id || !/^[a-f0-9]{10,40}$/.test(id)) return new Response("Not found", { status: 404 });
    const buf = await s.get(`cards/${id}`, { type: "arrayBuffer" });
    if (!buf) return new Response("Not found", { status: 404 });
    return new Response(buf, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400",
        "Netlify-CDN-Cache-Control": "public, max-age=86400, durable",
        "Netlify-Cache-Tag": `cards,card-${id}`,
        "Content-Disposition": `inline; filename="festive-postcard-${id}.jpg"`
      }
    });
  }

  let body;
  try { body = await readJson(req, 4_000_000); } catch (e) { return fail(e.message, e.status || 400); }
  const { entryId, token, cardId, image } = body;
  if (!(await checkGuest(entryId, token))) return fail("Session expired", 401, { code: "session" });
  const entry = await s.get(`entries/${entryId}`, { type: "json" });
  if (!entry || !(entry.cardIds || []).includes(cardId)) return fail("Unknown postcard", 404);
  if (await s.getMetadata(`cards/${cardId}`)) return json({ ok: true, url: `/api/cards/${cardId}` });

  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(image || "");
  if (!m) return fail("Invalid image", 400);
  const bytes = Buffer.from(m[1], "base64");
  if (bytes.length > 2_500_000) return fail("Postcard image too large", 413);
  const ts = Date.now();
  await s.set(`cards/${cardId}`, bytes, { metadata: { entryId, ts, firstName: entry.firstName, company: entry.company, theme: body.themeName || "" } });

  const settings = await getSettings();
  if (entry.galleryConsent && settings.galleryEnabled) {
    await s.setJSON(`gallery/${ts}-${cardId}`, { cardId, ts, firstName: entry.firstName, theme: body.themeName || "" });
    await purge(["gallery"]);
  }
  return json({ ok: true, url: `/api/cards/${cardId}` });
};
export const config = { path: ["/api/cards", "/api/cards/:id"], method: ["GET", "POST"] };
