// "Save as image" on the Stats page: a 1080×1350 picture of the year (the size Instagram and most apps show
// whole), drawn in the browser in the site's colours, like the link-preview share card (share-card.js).
export const YEAR_CARD_W = 1080;
export const YEAR_CARD_H = 1350;

const FONT = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clip(ctx, text, maxW) {
  text = String(text || '');
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * opts: { heading, owner, title, accent, mode, tiles: [{ v, l }], timeline: [[label, count]], types: [text],
 *         covers: [HTMLImageElement], host }
 */
export function drawYearCard(ctx, opts = {}) {
  const W = YEAR_CARD_W, H = YEAR_CARD_H;
  const dark = opts.mode !== 'light';
  const accent = /^#[0-9a-f]{6}$/i.test(opts.accent || '') ? opts.accent : '#d99a4e';
  const ink = dark ? '#f4ede1' : '#2a2219';
  const soft = dark ? 'rgba(244,237,225,0.68)' : 'rgba(42,34,25,0.68)';
  const panel = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
  const left = 72, maxW = W - left * 2;

  ctx.fillStyle = dark ? '#1e1f22' : '#ece7de';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.9, 0, 10, W * 0.9, 0, W * 0.9);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Heading
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = `800 26px ${FONT}`;
  try { ctx.letterSpacing = '4px'; } catch {}
  ctx.fillText(clip(ctx, (opts.owner ? `${opts.owner}'s shelf` : opts.title || 'MyShelf').toUpperCase(), maxW), left, 118);
  try { ctx.letterSpacing = '0px'; } catch {}
  ctx.fillStyle = ink;
  ctx.font = `800 96px ${FONT}`;
  ctx.fillText(clip(ctx, opts.heading || 'Year in review', maxW), left, 222);
  if (opts.types?.length) {
    ctx.fillStyle = soft;
    ctx.font = `500 32px ${FONT}`;
    ctx.fillText(clip(ctx, opts.types.join(' · '), maxW), left, 280);
  }

  // Number tiles, two to a row
  const tiles = (opts.tiles || []).slice(0, 6);
  const gap = 20, tw = (maxW - gap) / 2, th = 150;
  let y = 330;
  tiles.forEach((t, i) => {
    const x = left + (i % 2) * (tw + gap);
    const ty = y + Math.floor(i / 2) * (th + gap);
    ctx.fillStyle = panel;
    roundRect(ctx, x, ty, tw, th, 22);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = `800 64px ${FONT}`;
    ctx.fillText(clip(ctx, t.v, tw - 56), x + 28, ty + 84);
    ctx.fillStyle = soft;
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(clip(ctx, t.l, tw - 56), x + 28, ty + 124);
  });
  y += Math.ceil(tiles.length / 2) * (th + gap) + 20;

  // Little column chart of the months (or years)
  const tl = (opts.timeline || []).slice(-16);
  if (tl.length > 1 && tl.some(([, n]) => n > 0)) {
    const chartH = 160, cw = maxW / tl.length, max = Math.max(1, ...tl.map(([, n]) => n));
    ctx.fillStyle = accent;
    tl.forEach(([, n], i) => {
      const h = n ? Math.max(6, (n / max) * chartH) : 3;
      const bw = Math.min(44, cw * 0.62);
      roundRect(ctx, left + i * cw + (cw - bw) / 2, y + chartH - h, bw, h, Math.min(6, h / 2));
      ctx.fill();
    });
    ctx.fillStyle = soft;
    ctx.font = `600 20px ${FONT}`;
    ctx.textAlign = 'center';
    tl.forEach(([label], i) => {
      const l = tl.length > 12 ? `’${String(label).slice(2)}` : String(label).slice(0, 3);
      ctx.fillText(l, left + i * cw + cw / 2, y + chartH + 32);
    });
    ctx.textAlign = 'left';
    y += chartH + 70;
  }

  // Covers standing on a shelf at the bottom
  const covers = (opts.covers || []).slice(0, 6);
  const plankY = H - 110;
  if (covers.length) {
    const maxH = Math.min(240, plankY - y - 10);
    let widths = covers.map((img) => (img.naturalWidth / img.naturalHeight) * maxH);
    const total = widths.reduce((a, b) => a + b, 0) + (covers.length - 1) * 18;
    const scale = Math.min(1, maxW / total);
    let x = left + (maxW - total * scale) / 2;
    covers.forEach((img, i) => {
      const w = widths[i] * scale, h = maxH * scale;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(img, x, plankY - h, w, h);
      ctx.restore();
      x += w + 18 * scale;
    });
  }
  if (covers.length) {
    const wood = ctx.createLinearGradient(0, plankY, 0, plankY + 26);
    wood.addColorStop(0, '#6f6964');
    wood.addColorStop(0.12, '#36322f');
    wood.addColorStop(1, '#171514');
    ctx.fillStyle = wood;
    ctx.fillRect(0, plankY, W, 26);
  }

  if (opts.host) {
    ctx.fillStyle = soft;
    ctx.font = `600 24px ${FONT}`;
    ctx.fillText(clip(ctx, opts.host, maxW), left, H - 40);
  }
}
