import { store, SECURITY_HEADERS } from "../lib/util.mjs";

// Logos uploaded in the admin screen (alviva, impactful)
export default async (req, context) => {
  const name = context.params?.name;
  if (!["alviva", "impactful"].includes(name)) return new Response("Not found", { status: 404 });
  const res = await store().getWithMetadata(`assets/${name}`, { type: "arrayBuffer" });
  if (!res?.data) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
  return new Response(res.data, {
    // sandbox CSP: an uploaded SVG can never run scripts, even if opened directly
    headers: { ...SECURITY_HEADERS, "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "Content-Type": res.metadata?.contentType || "image/png", "Cache-Control": "public, max-age=300" }
  });
};
export const config = { path: "/api/asset/:name", method: ["GET"] };
