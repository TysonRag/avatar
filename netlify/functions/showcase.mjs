// Display-screen slideshow: AI-generated festive scenes of FICTIONAL people
// (no guest photos are ever used or stored). The set fills itself the first
// time the display is opened: one image at a time, capped at SHOWCASE.length,
// so the cost is bounded. Admin can clear and regenerate the set.
//   GET /api/showcase          -> { total, items: [{ id, theme, greeting }], filling }
//   GET /api/showcase/:id      -> image
import { json, store, listKeys, getSettings, getGeminiConfig, updateJSON, newId, SECURITY_HEADERS, mapLimit } from "../lib/util.mjs";
import { THEMES } from "../lib/themes.mjs";
import { generateImage } from "../lib/gemini.mjs";

const PEOPLE = [
  ["alpine-cabin", "a smiling young Black South African woman with braids"],
  ["mzansi-summer", "a cheerful middle-aged Indian South African man with a neat beard"],
  ["santas-workshop", "two laughing colleagues in their thirties, a Coloured woman and a white man"],
  ["bushveld-sunset", "a happy older Black couple in their sixties"],
  ["fireside", "a young Asian woman with glasses holding a mug"],
  ["cape-town-lights", "a family: a mother, father and young daughter, all smiling"],
  ["winter-lights", "a stylish young Black man with a warm smile"],
  ["gingerbread", "a joyful grandmother with silver hair"],
  ["snow-globe", "a small group of three diverse friends in their twenties"],
  ["sleigh-ride", "a smiling young woman with red curly hair and freckles"]
];
const LOCK = "showcase/lock";

function prompt(themeId, who) {
  const t = THEMES.find(x => x.id === themeId) || THEMES[0];
  return [
    `Create a premium, festive Christmas postcard picture of ${who}.`,
    "These are fictional people, not any real or famous person.",
    "Show them from roughly the chest up, happy and smiling, as the clear hero of the image.",
    `Scene: ${t.scene}.`, `Style: ${t.style}.`,
    "Colour accents: deep navy blue, teal and golden yellow alongside classic festive colours.",
    "Family-friendly, tasteful and professional.",
    "IMPORTANT: do not add any text, letters, words, numbers, logos, signatures or watermarks anywhere in the image."
  ].join(" ");
}

async function fillOne() {
  const s = store();
  const done = new Set((await listKeys("showcase/img/")).map(k => k.split("/").pop().split("-")[0]));
  const next = PEOPLE.findIndex((_, i) => !done.has(String(i)));
  if (next < 0) return;
  // One generation at a time across all instances (lock expires after 2 minutes).
  let got = false;
  await updateJSON(LOCK, cur => { if (cur && Date.now() - cur.at < 120_000) return undefined; got = true; return { at: Date.now() }; }).catch(() => {});
  if (!got) return;
  try {
    const settings = await getSettings();
    const { key, base } = getGeminiConfig(settings);
    if (!key) return;
    const [themeId, who] = PEOPLE[next];
    const img = await generateImage({ key, base, model: settings.model, prompt: prompt(themeId, who), aspectRatio: "4:5" });
    await s.set(`showcase/img/${next}-${newId(6)}`, Buffer.from(img.data, "base64"), { metadata: { theme: themeId, contentType: img.mimeType } });
  } catch (e) {
    console.error("showcase generation failed", e.kind || "", e.message);
  } finally {
    await s.delete(LOCK).catch(() => {});
  }
}

export default async (req, context) => {
  const s = store();
  const id = context.params?.id;
  if (id) {
    if (!/^\d{1,2}-[a-f0-9]{12}$/.test(id)) return new Response("Not found", { status: 404 });
    const res = await s.getWithMetadata(`showcase/img/${id}`, { type: "arrayBuffer" });
    if (!res?.data) return new Response("Not found", { status: 404 });
    return new Response(res.data, { headers: { ...SECURITY_HEADERS, "Content-Type": res.metadata?.contentType || "image/png", "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, max-age=86400", "Netlify-Cache-Tag": "showcase" } });
  }

  const [keys, gen] = await Promise.all([listKeys("showcase/img/"), listKeys("stats/gen/")]);
  const metas = await mapLimit(keys, 10, async k => ({ id: k.split("/").pop(), meta: (await s.getMetadata(k))?.metadata || {} }));
  const items = metas.map(({ id, meta }) => {
    const t = THEMES.find(x => x.id === meta.theme) || THEMES[0];
    return { id, theme: t.name, greeting: t.greeting };
  }).sort((a, b) => Number(a.id.split("-")[0]) - Number(b.id.split("-")[0]));
  const filling = items.length < PEOPLE.length;
  if (filling) {
    const work = fillOne();
    if (context?.waitUntil) context.waitUntil(work); else work.catch(() => {});
  }
  return json({ total: gen.length, items, filling }, 200, { "Cache-Control": "public, max-age=10", "Netlify-CDN-Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" });
};
export const config = {
  path: ["/api/showcase", "/api/showcase/:id"], method: ["GET"],
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
