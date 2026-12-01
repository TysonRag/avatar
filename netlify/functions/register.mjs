import { json, fail, readJson, store, newId, sha256, clean, guestToken, getSettings, updateJSON } from "../lib/util.mjs";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 ()-]{9,20}$/;

export default async (req) => {
  let body;
  try { body = await readJson(req, 20_000); } catch (e) { return fail(e.message, e.status || 400); }
  if (body.website) return fail("Invalid submission", 400); // honeypot

  const entry = {
    firstName: clean(body.firstName, 60),
    lastName: clean(body.lastName, 60),
    email: clean(body.email, 120).toLowerCase(),
    mobile: clean(body.mobile, 25),
    company: clean(body.company, 120),
    jobTitle: clean(body.jobTitle, 120),
    popiaConsent: body.popiaConsent === true,
    marketingOptIn: body.marketingOptIn === true
  };
  const missing = ["firstName", "lastName", "email", "mobile", "company"].filter(k => !entry[k]);
  if (missing.length) return fail("Please complete all required fields.", 400, { fields: missing });
  if (!EMAIL.test(entry.email)) return fail("Please enter a valid email address.", 400, { fields: ["email"] });
  if (!PHONE.test(entry.mobile)) return fail("Please enter a valid mobile number.", 400, { fields: ["mobile"] });
  if (!entry.popiaConsent) return fail("Please accept the privacy notice to continue.", 400, { fields: ["popiaConsent"] });

  const s = store();
  const settings = await getSettings();
  const emailKey = `email/${sha256(entry.email)}`;
  const now = new Date().toISOString();

  // Claim the email atomically: a double-tapped submit can't create two guest records.
  let id = newId(8);
  const claim = await s.set(emailKey, id, { onlyIfNew: true });
  const existingId = claim?.modified === false ? await s.get(emailKey, { type: "text" }) : null;
  if (existingId) id = existingId;

  let record;
  try {
    ({ value: record } = await updateJSON(`entries/${id}`, prev => prev
      ? { ...prev, ...entry, id, updatedAt: now, visits: (prev.visits || 1) + 1 }
      : { ...entry, id, createdAt: now, updatedAt: now, visits: 1, cardsCreated: 0, themesUsed: [] }));
  } catch { return fail("Lots of guests right now. Please try again.", 503); }

  return json({
    ok: true,
    entryId: id,
    token: await guestToken(id),
    firstName: record.firstName,
    remaining: Math.max(0, settings.maxPerGuest - (record.cardsCreated || 0)),
    returning: Boolean(existingId)
  });
};
export const config = {
  path: "/api/register", method: ["POST"],
  // Per-device-IP limit. Generous because guests on venue Wi-Fi share one IP.
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
