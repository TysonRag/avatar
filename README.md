# 🎄 Festive Selfie Postcards

An AI Christmas postcard booth for events. Guests scan a QR code, enter their details, take a selfie and get a one-of-a-kind festive postcard, branded with the **Alviva Holdings** logo and created by **Impactful (powered by LRMG)**, to download and share.

## How it works

| Screen | URL | Who |
|---|---|---|
| Guest flow (phone) | `/` | Guests, after scanning the QR code |
| Big-screen display (QR code + live postcard wall) | `/display/` | The TV or screen on the stand |
| Admin (login `admin` / `admin` by default) | `/admin/` | You |
| Kiosk mode (shared iPad on the stand) | `/?kiosk=1` | Adds a "Next guest" button |

**Guest flow:** details (name, surname, email, mobile, company, job title, POPIA consent, optional marketing and display-wall opt-ins) → selfie (camera or upload) → AI picks a random theme from **12 festive postcards** → branded postcard → download or share.

### Why it is built this way
- **Your Gemini key never reaches a guest's phone.** It is saved on the server (admin screen) or set as an environment variable. All AI calls go through a serverless function.
- **The logos are always exact.** The AI creates only the festive picture. The greeting, message, Alviva logo and Impactful branding are added by code on top (1080 × 1350, Instagram/LinkedIn ready).
- **Built for a crowd.** The static pages are served from a CDN and the serverless functions scale automatically. Selfies are shrunk on the phone before upload (about 150 KB). The postcard design runs on the guest's own phone. Busy-AI errors are retried automatically on the server and the phone.
- **Always a result.** If the AI is down or busy, guests can get a "Classic Festive" postcard (their selfie in a branded festive frame) straight away.
- **Fair use.** Each guest can make 3 postcards by default (adjustable), and never gets the same theme twice. Duplicate emails are merged into one guest record.

## Deploy (about 10 minutes)

1. Create a new GitHub repository and push this folder to it.
2. Sign in at [netlify.com](https://www.netlify.com) → **Add new site → Import an existing project → GitHub**. Choose the repo. Build settings are read from `netlify.toml` (no build command needed).
3. *(Recommended)* In **Site configuration → Environment variables**, add:
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD`: replace the demo `admin` / `admin` login.
   - `SESSION_SECRET`: any long random string.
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
- [ ] Admin password changed from `admin` / `admin`.
- [ ] Privacy contact email filled in (shown in the privacy notice).
- [ ] Stand has a printed QR code as backup and a phone hotspot in case venue Wi-Fi is weak.
- [ ] After the event: **Guest details → Export CSV**, then **Data & privacy → Delete everything** within 30 days (as promised in the privacy notice).

## Capacity and cost
- **Load tested with 1,000 guests** arriving within 5 minutes (each registering, generating 1–2 postcards and saving them, with the display wall polling): 0 errors, registration p95 under 30 ms, saving p95 under 50 ms. Generation time is the AI's own time.
- **The real limit is your Gemini quota, not the site.** Google also applies a spend-based limit per 10 minutes on lower tiers. Check your project's limits in Google AI Studio before the event. If the AI is busy, guests get automatic retries and then the instant "Classic Festive" postcard.
- 800 guests with roughly 30–50% taking part is about **250–400 guests and up to 1,200 AI images** at 3 each. A realistic peak is 10–30 guests generating at once.
- Each AI postcard takes about 10–25 seconds. Netlify allows 60 seconds per request; the server retries busy errors within that window.
- The AI quota on your Gemini key is the real limit. On a paid tier, the image model's per-minute limit easily covers this peak. Check current pricing and limits in Google AI Studio.
- Netlify's free plan covers a demo. For a big event, check your plan's function and bandwidth allowance.

## POPIA
- Consent tick box (required) plus a privacy notice before any data is captured.
- Separate, optional opt-ins for marketing contact and for appearing on the display wall.
- Original selfies are **not stored**. They are sent to Gemini only to create the postcard. Finished postcards are stored until you delete them.
- Admin tools: CSV export, hide/delete single postcards, delete all postcards, delete everything.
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
  display/index.html    big-screen QR + live wall
  admin/index.html      admin console
  assets/               styles, shared JS, card designer, (optional) logo files
netlify/
  functions/            register, generate, cards, gallery, config, asset, admin
  lib/                  storage + security helpers, Gemini client, themes
netlify.toml            hosting config
```
