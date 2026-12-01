import { json, getSettings, getGeminiKey } from "../lib/util.mjs";
import { THEMES } from "../lib/themes.mjs";

// Public, non-secret settings for the guest and display pages.
export default async () => {
  const s = await getSettings();
  const enabled = THEMES.filter(t => s.enabledThemes.includes(t.id));
  return json({
    eventName: s.eventName,
    cardMessage: s.cardMessage,
    maxPerGuest: s.maxPerGuest,
    privacyContact: s.privacyContact,
    publicUrl: s.publicUrl,
    themeCount: enabled.length,
    themes: enabled.map(t => t.name),
    ready: Boolean(await getGeminiKey(s)) && enabled.length > 0
  }, 200, { "Cache-Control": "public, max-age=15", "Netlify-CDN-Cache-Control": "public, s-maxage=20, stale-while-revalidate=60", "Netlify-Cache-Tag": "config", "Content-Security-Policy": "default-src 'none'" });
};
export const config = { path: "/api/config", method: ["GET"] };
