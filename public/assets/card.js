/* Composes the final branded postcard (1080 x 1350, social-ready 4:5).
   The AI creates only the festive picture; the greeting and the exact
   Alviva + Impactful logos are drawn here so they are always correct. */
(function(){
  const W = 1080, H = 1350;
  const C = { navy:"#283572", blue:"#3459a4", teal:"#00a29a", yellow:"#ffcc00" };

  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawCover(ctx, img, x, y, w, h) {
    const s = Math.max(w / img.width, h / img.height);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2.6, sw, sh, x, y, w, h);
  }
  function drawContain(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width || w, ih = img.naturalHeight || img.height || h;
    const s = Math.min(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  }
  function wrap(ctx, text, maxW) {
    const words = String(text || "").split(/\s+/); const lines = []; let line = "";
    for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line); return lines;
  }
  function fitText(ctx, text, maxW, size, weight) {
    let s = size; do { ctx.font = `${weight} ${s}px "Open Sans", Arial, sans-serif`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 20);
  }
  function snowflakes(ctx, n, seed) {
    let r = seed || 7; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.fillStyle = `rgba(255,255,255,${.15 + rnd() * .35})`; ctx.arc(rnd() * W, rnd() * H, 1 + rnd() * 3, 0, 6.283); ctx.fill(); }
  }

  window.composeCard = async function({ photo, greeting, message, eventName, themeName, classic }) {
    try { await Promise.all([document.fonts.load('800 60px "Open Sans"'), document.fonts.load('600 28px "Open Sans"')]); } catch {}
    const [img, alviva, impactful] = await Promise.all([loadImg(photo), FX.loadLogo("alviva"), FX.loadLogo("impactful")]);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");

    // Background
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, C.blue); g.addColorStop(.55, C.navy); g.addColorStop(1, "#1b2456");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    snowflakes(ctx, 140, 11);

    // Photo
    const px = 44, py = 44, pw = W - 88, ph = 1000;
    ctx.save(); roundRect(ctx, px, py, pw, ph, 30); ctx.clip();
    drawCover(ctx, img, px, py, pw, ph);
    if (classic) { // festive vignette for the non-AI fallback
      const v = ctx.createRadialGradient(W / 2, py + ph / 2, ph * .35, W / 2, py + ph / 2, ph * .75);
      v.addColorStop(0, "rgba(40,53,114,0)"); v.addColorStop(1, "rgba(40,53,114,.75)");
      ctx.fillStyle = v; ctx.fillRect(px, py, pw, ph); ctx.save(); snowflakes(ctx, 90, 3); ctx.restore();
    }
    const shade = ctx.createLinearGradient(0, py + ph - 220, 0, py + ph);
    shade.addColorStop(0, "rgba(27,36,86,0)"); shade.addColorStop(1, "rgba(27,36,86,.55)");
    ctx.fillStyle = shade; ctx.fillRect(px, py + ph - 220, pw, 220);
    ctx.restore();
    ctx.lineWidth = 6; ctx.strokeStyle = C.yellow; roundRect(ctx, px, py, pw, ph, 30); ctx.stroke();

    // Theme pill on the photo
    if (themeName) {
      ctx.font = '700 24px "Open Sans", Arial, sans-serif';
      const label = "✦  " + themeName.toUpperCase();
      const tw = ctx.measureText(label).width + 40;
      ctx.fillStyle = "rgba(27,36,86,.78)"; roundRect(ctx, px + 24, py + 24, tw, 50, 25); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(label, px + 44, py + 50);
    }

    // Bottom brand band: soft glow so the logos sit naturally on the navy
    const band = ctx.createLinearGradient(0, 1050, 0, H);
    band.addColorStop(0, "rgba(27,36,86,0)"); band.addColorStop(1, "rgba(15,21,56,.55)");
    ctx.fillStyle = band; ctx.fillRect(0, 1050, W, H - 1050);

    // Alviva logo (light wordmark made for dark backgrounds) placed straight on the navy
    const lx = 742, ly = 1074, lw = 290, lh = 150;
    const glow = ctx.createRadialGradient(lx + lw / 2, ly + lh / 2, 10, lx + lw / 2, ly + lh / 2, lw * .75);
    glow.addColorStop(0, "rgba(0,162,154,.22)"); glow.addColorStop(1, "rgba(0,162,154,0)");
    ctx.fillStyle = glow; ctx.fillRect(lx - 60, ly - 40, lw + 120, lh + 80);
    if (alviva) drawContain(ctx, alviva, lx, ly + 10, lw, lh - 20);
    else { ctx.fillStyle = "#e6e6e6"; ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = '600 72px "Open Sans", Arial, sans-serif'; ctx.fillText("alviva", lx + lw / 2, ly + lh / 2 + 6); ctx.textAlign = "left"; }
    // Gold divider between greeting and logo
    const dv = ctx.createLinearGradient(0, ly, 0, ly + lh);
    dv.addColorStop(0, "rgba(255,204,0,0)"); dv.addColorStop(.5, "rgba(255,204,0,.9)"); dv.addColorStop(1, "rgba(255,204,0,0)");
    ctx.fillStyle = dv; ctx.fillRect(lx - 34, ly, 3, lh);

    // Greeting + message
    ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#fff";
    fitText(ctx, greeting || "Season's Greetings", 630, 66, 800);
    ctx.fillText(greeting || "Season's Greetings", 52, 1140);
    ctx.fillStyle = "#dfe6ff"; ctx.font = '600 28px "Open Sans", Arial, sans-serif';
    wrap(ctx, message, 630).slice(0, 2).forEach((l, i) => ctx.fillText(l, 52, 1188 + i * 38));

    // Footer: event name + Impactful (white reversed logo, no box)
    const fl = ctx.createLinearGradient(0, 0, W, 0);
    fl.addColorStop(0, "rgba(255,204,0,0)"); fl.addColorStop(.15, "rgba(255,204,0,.8)"); fl.addColorStop(.85, "rgba(255,204,0,.8)"); fl.addColorStop(1, "rgba(255,204,0,0)");
    ctx.fillStyle = fl; ctx.fillRect(0, H - 86, W, 2);
    ctx.textBaseline = "middle";
    ctx.font = '700 22px "Open Sans", Arial, sans-serif'; ctx.fillStyle = C.yellow;
    ctx.fillText((eventName || "").toUpperCase().slice(0, 40), 52, H - 42);
    if (impactful) {
      const ih = 46, iw = Math.min(210, ((impactful.naturalWidth || impactful.width || 4.14) / (impactful.naturalHeight || impactful.height || 1)) * ih);
      drawContain(ctx, impactful, W - 52 - iw, H - 42 - ih / 2, iw, ih);
      ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.font = '600 18px "Open Sans", Arial, sans-serif';
      ctx.fillText("Created by", W - 52 - iw - 14, H - 42);
    } else {
      ctx.textAlign = "right"; ctx.fillStyle = "#fff"; ctx.font = '800 26px "Open Sans", Arial, sans-serif';
      ctx.fillText("impactful", W - 52, H - 42);
    }
    ctx.textAlign = "left";

    return new Promise(res => cv.toBlob(b => res({ blob: b, dataUrl: cv.toDataURL("image/jpeg", .88) }), "image/jpeg", .9));
  };

  // Shrinks a phone photo before upload (faster, cheaper, and stays under function limits)
  window.prepareSelfie = async function(file, max = 1024) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch { bmp = await loadImg(URL.createObjectURL(file)); }
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * s); cv.height = Math.round(bmp.height * s);
    cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", .86);
  };
})();
