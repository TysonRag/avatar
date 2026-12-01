// Production-like local harness for load testing (an alternative to `netlify dev`,
// which is a single-process emulator and falls over long before the app does).
// - A shared Blobs store server (separate process), like Netlify Blobs
// - N worker processes that call the real function handlers, like parallel Lambdas
// - Static files served directly (on Netlify they come from the CDN)
//   WORKERS=2 PORT=8899 node tests/harness.mjs
import cluster from "node:cluster";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT || 8899);
const BLOBS_PORT = Number(process.env.BLOBS_PORT || 8898);
const WORKERS = Number(process.env.WORKERS || 2);
const TOKEN = "harness-token";

if (cluster.isPrimary) {
  const { BlobsServer } = await import("@netlify/blobs/server");
  const dir = `/tmp/harness-blobs-${Date.now()}`;
  await new BlobsServer({ directory: dir, port: BLOBS_PORT, token: TOKEN }).start();
  console.log(`blobs store on :${BLOBS_PORT} (${dir}); starting ${WORKERS} workers on :${PORT}`);
  for (let i = 0; i < WORKERS; i++) cluster.fork();
  cluster.on("exit", (w, code) => { console.error(`worker ${w.process.pid} died (${code}), restarting`); cluster.fork(); });
} else {
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: `http://127.0.0.1:${BLOBS_PORT}`, uncachedEdgeURL: `http://127.0.0.1:${BLOBS_PORT}`, siteID: "harness-site", token: TOKEN, deployID: "harness" })).toString("base64");
  const fns = {};
  for (const n of ["admin", "asset", "config", "generate", "register", "showcase"]) fns[n] = (await import(join(ROOT, "netlify/functions", `${n}.mjs`))).default;
  const routes = [
    [/^\/api\/admin\/([^/]+)$/, "admin", m => ({ action: m[1] })],
    [/^\/api\/asset\/([^/]+)$/, "asset", m => ({ name: m[1] })],
    [/^\/api\/config$/, "config", () => ({})],
    [/^\/api\/showcase(?:\/([^/]+))?$/, "showcase", m => ({ id: m[1] })],
    [/^\/api\/generate$/, "generate", () => ({})],
    [/^\/api\/register$/, "register", () => ({})]
  ];
  const TYPES = { ".woff2": "font/woff2", ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const fileCache = new Map();
  http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    try {
      for (const [re, name, params] of routes) {
        const m = re.exec(url.pathname); if (!m) continue;
        const chunks = []; for await (const c of req) chunks.push(c);
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : body });
        const r = await fns[name](request, { params: params(m), ip: req.socket.remoteAddress });
        res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
      }
      let p = normalize(url.pathname).replace(/^(\.\.[/\\])+/, ""); if (p.endsWith("/")) p += "index.html";
      const file = join(ROOT, "public", p);
      if (!fileCache.has(file)) fileCache.set(file, await readFile(file));
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }); res.end(fileCache.get(file));
    } catch (e) {
      if (e.code === "ENOENT") { res.writeHead(404); return res.end("Not found"); }
      console.error("harness error", req.url, e); res.writeHead(500); res.end("error");
    }
  }).listen(PORT);
}
