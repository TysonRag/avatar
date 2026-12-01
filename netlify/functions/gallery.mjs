import { json, store, listKeys, getSettings, mapLimit } from "../lib/util.mjs";

// Latest postcards from guests who agreed to appear on the display wall.
export default async (req) => {
  const settings = await getSettings();
  const limit = Math.min(60, Number(new URL(req.url).searchParams.get("limit")) || 24);
  const [galleryKeys, genKeys] = await Promise.all([listKeys("gallery/"), listKeys("stats/gen/")]);
  const cache = { "Cache-Control": "public, max-age=5", "Netlify-CDN-Cache-Control": "public, s-maxage=8, stale-while-revalidate=30", "Netlify-Cache-Tag": "gallery" };
  if (!settings.galleryEnabled) return json({ total: genKeys.length, items: [] }, 200, cache);
  const latest = galleryKeys.sort().reverse().slice(0, limit);
  const s = store();
  const items = (await mapLimit(latest, 12, k => s.get(k, { type: "json" }))).filter(Boolean)
    .map(g => ({ url: `/api/cards/${g.cardId}`, id: g.cardId, firstName: g.firstName, theme: g.theme, ts: g.ts }));
  return json({ total: genKeys.length, items }, 200, cache);
};
export const config = { path: "/api/gallery", method: ["GET"] };
