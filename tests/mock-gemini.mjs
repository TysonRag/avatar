// Local stand-in for the Gemini image API, for testing and load tests.
// It returns a small PNG after a realistic delay and can simulate rate limits.
//
//   node tests/mock-gemini.mjs                 (port 8787)
//   MOCK_MIN_MS=8000 MOCK_MAX_MS=20000 MOCK_429_RATE=0.1 MOCK_RPM=300 node tests/mock-gemini.mjs
//
// Then run the site with GEMINI_API_BASE=http://localhost:8787/v1beta and any GEMINI_API_KEY.
import http from "node:http";
import zlib from "node:zlib";

const PORT = Number(process.env.MOCK_PORT || 8787);
const MIN = Number(process.env.MOCK_MIN_MS ?? 8000);
const MAX = Number(process.env.MOCK_MAX_MS ?? 15000);
const RATE_429 = Number(process.env.MOCK_429_RATE ?? 0);
const RPM = Number(process.env.MOCK_RPM ?? 0); // 0 = unlimited

// Build a real 896x1120 PNG (gradient) so the browser can draw it on the postcard.
function png(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 30 + (x * 120) / w; raw[i + 1] = 60 + (y * 120) / h; raw[i + 2] = 140; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const IMG = png(896, 1120).toString("base64");

let window = [], served = 0, limited = 0, inFlight = 0, peak = 0;
http.createServer((req, res) => {
  let body = "";
  req.on("data", c => (body += c));
  req.on("end", () => {
    const now = Date.now();
    window = window.filter(t => now - t < 60_000);
    const send = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
    if (req.method === "GET") return send(200, { name: "models/mock", displayName: "Mock Gemini Image" });
    if ((RPM && window.length >= RPM) || Math.random() < RATE_429) { limited++; return send(429, { error: { code: 429, message: "Resource exhausted (mock)" } }); }
    window.push(now); inFlight++; peak = Math.max(peak, inFlight);
    const delay = MIN + Math.random() * (MAX - MIN);
    setTimeout(() => {
      inFlight--; served++;
      send(200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: IMG } }] }, finishReason: "STOP" }] });
    }, delay);
  });
}).listen(PORT, () => console.log(`mock gemini on :${PORT} (delay ${MIN}-${MAX}ms, 429 rate ${RATE_429}, rpm ${RPM || "∞"})`));

setInterval(() => console.log(`[mock] served=${served} limited=${limited} inFlight=${inFlight} peak=${peak}`), 10_000).unref?.();
