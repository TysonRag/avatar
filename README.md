# 🎄 Festive Selfie Postcards

An AI Christmas postcard booth for events. Guests scan a QR code, enter their details, take a selfie and get a one-of-a-kind festive postcard, branded with the **Alviva Holdings** logo and created by **Impactful (powered by LRMG)**, to download and share.

## How it works

| Screen | URL | Who |
|---|---|---|
| Guest flow (phone) | `/` | Guests, after scanning the QR code |
| Big-screen display (QR code + festive slideshow of sample postcards) | `/display/` | The TV or screen on the stand |
| Admin (locked until you set `ADMIN_PASSWORD`) | `/admin/` | You |
| Kiosk mode (shared iPad on the stand) | `/?kiosk=1` | Adds a "Next guest" button |

**Guest flow:** details (name, surname, email, mobile, company, job title, POPIA consent, optional marketing opt-in) → selfie (camera or upload) → AI picks a random theme from **12 festive postcards** → branded postcard → download or share.

### Why it is built this way
- **Your Gemini key never reaches a guest's phone.** It is saved on the server (admin screen) or set as an environment variable. All AI calls go through a serverless function.
- **The logos are always exact.** The AI creates only the festive picture. The greeting, message, Alviva logo and Impactful branding are added by code on top (1080 × 1350, Instagram/LinkedIn ready).
- **Built for a crowd.** The static pages are served from a CDN and the serverless functions scale automatically. Selfies are shrunk on the phone before upload (about 150 KB). The postcard design runs on the guest's own phone. Busy-AI errors are retried automatically on the server and the phone.
- **Always a result.** If the AI is down or busy, guests can get a "Classic Festive" postcard (their selfie in a branded festive frame) straight away.
- **Fair use.** Each guest can make 3 postcards by default (adjustable), and never gets the same theme twice. Duplicate emails are merged into one guest record.

## Deploy (about 10 minutes)

1. Create a new GitHub repository and push this folder to it.
2. Sign in at [netlify.com](https://www.netlify.com) → **Add new site → Import an existing project → GitHub**. Choose the repo. Build settings are read from `netlify.toml` (no build command needed).
3. **(Required for admin)** In **Project configuration → Environment variables**, add:
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD` (10+ characters). Admin sign-in stays locked until this is set.
   - `SESSION_SECRET`: any long random string.
   - `RETENTION_DAYS` *(optional, default 30)*: guest details older than this are deleted automatically every night.
   - `GEMINI_API_KEY` *(optional)*: or paste the key in the admin screen instead.
4. Deploy. Storage (Netlify Blobs) needs no setup.
5. Open `https://<your-site>.netlify.app/admin/`, sign in and:
   - **AI & event settings:** paste your Gemini key → **Save** → **Test key**. Set the event name and postcard message.
   - **Logos:** already built in (Alviva light wordmark, Impactful reversed to white for the navy design). Upload only to replace them.
   - **Dashboard:** check every readiness item is ✅ and download the QR code if you want it printed.
6. Open `/display/` full-screen on the stand TV (press F11).

### Local testing
```bash
npm install
npx netlify dev     # http://localhost:8888
```

### Automated tests (no Gemini key or quota needed)
`tests/mock-gemini.mjs` is a stand-in for the Gemini API. Point the site at it with `GEMINI_API_BASE=http://localhost:8787/v1beta` and any `GEMINI_API_KEY`.
```bash
node tests/mock-gemini.mjs &                                      # fake AI (8-15 s per image)
node --test --experimental-test-module-mocks tests/concurrency.test.mjs   # race-condition checks
BASE=http://localhost:8888 ADMIN_PASSWORD=... node tests/smoke.mjs        # end-to-end API checks
WORKERS=2 node tests/harness.mjs &                                # production-like server on :8899
BASE=http://localhost:8899 USERS=1000 ARRIVAL_S=300 node tests/load.mjs   # load test
```
Use `tests/harness.mjs` (not `netlify dev`) for load tests: `netlify dev` is a single-process emulator and becomes the bottleneck long before the app does.

## Which Gemini key is used
1. **A key pasted in the admin screen** goes straight to Google. Use this for a live event (paid, billing-enabled key).
2. **Otherwise, Netlify's built-in AI Gateway**, which Netlify switches on automatically (no key needed). It is billed in Netlify credits and has low per-minute limits on the Free plan, so it suits a quick demo, not a 1,000-guest event.
3. A `GEMINI_API_KEY` you set yourself in Netlify's environment variables also goes straight to Google.

**Test key** in the admin screen shows which route is in use.

## Event-day checklist
- [ ] Gemini API key is on a **paid (billing-enabled) tier**. Free-tier image limits are far too low for a live event.
- [ ] Do 3–5 test postcards on different phones (iPhone and Android) the day before.
- [ ] `ADMIN_PASSWORD` set in Netlify (admin is locked without it).
- [ ] Open `/display/` once a day or more before the event so its slideshow images are created.
- [ ] Privacy contact email filled in (shown in the privacy notice).
- [ ] Stand has a printed QR code as backup and a phone hotspot in case venue Wi-Fi is weak.
- [ ] After the event: **Guest details → Export CSV** if you need the leads. Guest details are deleted automatically after 30 days, or straight away with **Data & privacy → Delete all guest details now**.

## Capacity and cost
- **Load tested with 1,000 guests** arriving within 5 minutes (each registering and generating 1–2 postcards, with the display screen polling): 0 errors, registration p95 under 30 ms. Generation time is the AI's own time.
- **The real limit is your Gemini quota, not the site.** Google also applies a spend-based limit per 10 minutes on lower tiers. Check your project's limits in Google AI Studio before the event. If the AI is busy, guests get automatic retries and then the instant "Classic Festive" postcard.
- 800 guests with roughly 30–50% taking part is about **250–400 guests and up to 1,200 AI images** at 3 each. A realistic peak is 10–30 guests generating at once.
- Each AI postcard takes about 10–25 seconds. Netlify allows 60 seconds per request; the server retries busy errors within that window.
- The AI quota on your Gemini key is the real limit. On a paid tier, the image model's per-minute limit easily covers this peak. Check current pricing and limits in Google AI Studio.
- Netlify's free plan covers a demo. For a big event, check your plan's function and bandwidth allowance.

## Privacy (POPIA) and security
- **No guest photos are ever stored.** The selfie is sent (encrypted) to Gemini to create the picture and discarded. The finished postcard is built on the guest's own phone and only downloaded or shared from there. There is no upload, gallery or share link, and guest photos are never shown on the display.
- The display slideshow uses AI pictures of **fictional** people only.
- Consent tick box (required) plus a privacy notice before any data is captured; optional marketing opt-in.
- Guest contact details are stored privately (Netlify Blobs, never public) and **deleted automatically** after `RETENTION_DAYS` (default 30) by a nightly scheduled function. No device or browser details are kept.
- Admin: locked until a strong `ADMIN_PASSWORD` is set; 8 wrong attempts lock that connection out for 15 minutes; sessions expire after 8 hours; keys are never sent back to the browser.
- Abuse limits: per-guest postcard limit (enforced atomically), plus Netlify rate limits on every API.
- Security headers on every page and API: strict Content-Security-Policy (only this site's own code, fonts and images; no third-party scripts or trackers), HSTS, no framing, nosniff. Fonts and the QR library are self-hosted.
- For a live event use your own **paid** (billing-enabled) Gemini key: on paid services Google doesn't use the selfies or results to improve its products, though it logs requests for a limited period. On the free tier Google may use them to improve its products, so never use a free key with real guests. Netlify's AI Gateway does not store prompts or outputs.
- Review the privacy notice wording in `public/index.html` with your compliance team before going live.
- Review the privacy notice wording in `public/index.html` with your compliance team before going live.

## Customising
- **Themes:** `netlify/lib/themes.mjs` (12 themes; switch them on/off in admin). Prompts deliberately ask for no text or logos.
- **Card layout:** `public/assets/card.js`.
- **Colours and fonts:** `public/assets/styles.css` (Impactful CI: #283572, #3459a4, #00a29a, #ffcc00, Open Sans).
- **AI model:** set in admin (default `gemini-2.5-flash-image`).
- **Logo files:** `public/assets/alviva-logo.png`, `public/assets/impactful-logo.svg` (white-reversed for dark backgrounds) and `impactful-logo-colour.svg` (full-colour original).

## Project structure
```
public/
  index.html            guest flow
  display/index.html    big-screen QR + festive slideshow
  admin/index.html      admin console
  assets/               styles, shared JS, card designer, (optional) logo files
netlify/
  functions/            register, generate, config, showcase, asset, admin, retention (nightly)
  lib/                  storage + security helpers, Gemini client, themes
netlify.toml            hosting config
```
