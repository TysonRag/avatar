// POPIA retention: every day, delete guest records older than RETENTION_DAYS
// (default 30, as promised in the privacy notice). Postcards are never stored.
import { store, listKeys, mapLimit, sha256, env } from "../lib/util.mjs";

export default async () => {
  const days = Math.max(1, Number(env("RETENTION_DAYS")) || 30);
  const cutoff = Date.now() - days * 86_400_000;
  const s = store();
  const keys = await listKeys("entries/");
  let removed = 0;
  await mapLimit(keys, 10, async k => {
    const e = await s.get(k, { type: "json" });
    if (!e || new Date(e.createdAt).getTime() >= cutoff) return;
    await s.delete(k);
    if (e.email) await s.delete(`email/${sha256(e.email)}`);
    removed++;
  });
  // Old stats and lockout records hold no personal data, but tidy them too.
  for (const p of ["stats/fail/", "security/"]) {
    for (const k of await listKeys(p)) {
      const t = Number(k.split("/").pop().split("-")[0]);
      if (p === "security/" || (t && t < cutoff)) await s.delete(k);
    }
  }
  console.log(`retention: removed ${removed} guest records older than ${days} days`);
};
// 01:30 UTC = 03:30 South Africa time, daily
export const config = { schedule: "30 1 * * *" };
