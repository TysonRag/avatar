// Calls the Gemini image model with the guest's selfie + a festive theme prompt.
// Nothing sent or returned here is stored or logged: the image only passes through.

export class GeminiError extends Error {
  constructor(message, status, kind) { super(message); this.status = status; this.kind = kind; }
}

async function callOnce({ key, base, model, prompt, imageB64, mimeType, aspectRatio, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = {
      contents: [{ role: "user", parts: imageB64 ? [{ text: prompt }, { inline_data: { mime_type: mimeType, data: imageB64 } }] : [{ text: prompt }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
    };
    if (aspectRatio) body.generationConfig.imageConfig = { aspectRatio };
    const res = await fetch(`${base.replace(/\/$/, "")}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Gemini returned ${res.status}`;
      const kind = res.status === 429 ? "busy" : res.status >= 500 ? "unavailable" : (res.status === 400 && /api key/i.test(msg)) || res.status === 403 ? "key" : "request";
      throw new GeminiError(msg, res.status, kind);
    }
    if (data?.promptFeedback?.blockReason) throw new GeminiError(`Blocked: ${data.promptFeedback.blockReason}`, 422, "blocked");
    const cand = data?.candidates?.[0];
    const parts = cand?.content?.parts || [];
    const img = parts.find(p => p.inlineData?.data || p.inline_data?.data);
    if (!img) {
      const reason = cand?.finishReason || "NO_IMAGE";
      const kind = /SAFETY|PROHIBITED|BLOCK|RECITATION|IMAGE_SAFETY/i.test(reason) ? "blocked" : "noimage";
      throw new GeminiError(`No image returned (${reason})`, 422, kind);
    }
    const inline = img.inlineData || img.inline_data;
    return { data: inline.data, mimeType: inline.mimeType || inline.mime_type || "image/png" };
  } catch (e) {
    if (e.name === "AbortError") throw new GeminiError("Gemini timed out", 504, "timeout");
    if (e instanceof GeminiError) throw e;
    throw new GeminiError(e.message || "Network error", 502, "unavailable");
  } finally { clearTimeout(timer); }
}

// Retries busy/unavailable/no-image once while staying inside the 60s function limit.
export async function generateImage(opts) {
  const started = Date.now();
  const budget = 52_000;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = budget - (Date.now() - started);
    if (remaining < 12_000) break;
    try {
      return await callOnce({ ...opts, timeoutMs: remaining });
    } catch (e) {
      lastErr = e;
      if (!["busy", "unavailable", "noimage"].includes(e.kind)) throw e;
      if (e.kind === "noimage" && attempt >= 1) throw e;
      // Jittered back-off so a crowd of retries doesn't hit Gemini in lockstep
      await new Promise(r => setTimeout(r, 1200 * (attempt + 1) + Math.random() * 1500));
    }
  }
  throw lastErr || new GeminiError("Gemini timed out", 504, "timeout");
}
