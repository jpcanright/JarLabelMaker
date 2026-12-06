(() => {
'use strict';

/* ------------------------------------------------------------------ */
/* Constants (all geometry is in inches, label centre = (0,0), y down) */
/* ------------------------------------------------------------------ */
const R = 1;                 // 2" circle -> 1" radius
const LOGO_BASE_H = 0.9;     // logo height at 100%
const GAP = 0.06;            // gap between logo and title/date
const TITLE_MAX = 0.2, DATE_MAX = 0.16, SIDE_MAX = 0.14, MIN_SIZE = 0.03;
const STORE_KEY = 'jj-jar-label-v1';

const TITLE_FONTS = {
  forum:     { label: 'Forum (closest free match)',  family: '"Forum"',        weight: 400 },
  cormorant: { label: 'Cormorant SC Light',          family: '"Cormorant SC"', weight: 300 },
  cinzel:    { label: 'Cinzel',                      family: '"Cinzel"',       weight: 400 },
  marcellus: { label: 'Marcellus',                   family: '"Marcellus"',    weight: 400 },
  perpetua:  { label: 'Perpetua Titling MT Light (only if installed on this computer)',
               family: '"Perpetua Titling MT","Perpetua Titling MT Light","Forum"', weight: 300 },
};
const SIDE_FONTS = {
  barlow:  '"Barlow Condensed"',
  archivo: '"Archivo Narrow"',
  roboto:  '"Roboto Condensed"',
};

const $ = id => document.getElementById(id);
const cv = $('cv'), ov = $('ov');

/* ------------------------------------------------------------------ */
/* Controls <-> state                                                  */
/* ------------------------------------------------------------------ */
const FIELDS = ['title','date','side','titleFont','sideFont','sideWeight','ls','logoScale','titleScale',
  'dateScale','sideScale','sideSide','sidePos','safe','ring','bleed','dpi','bw','thr','guides'];
const DEFAULTS = {};
FIELDS.forEach(id => { const e = $(id); DEFAULTS[id] = e.type === 'checkbox' ? e.checked : e.value; });

// title-font dropdown
Object.entries(TITLE_FONTS).forEach(([k, f]) => {
  const o = document.createElement('option'); o.value = k; o.textContent = f.label; $('titleFont').appendChild(o);
});
$('titleFont').value = DEFAULTS.titleFont = 'forum';

function getState() {
  const s = {};
  FIELDS.forEach(id => {
    const e = $(id);
    s[id] = e.type === 'checkbox' ? e.checked : (e.type === 'range' || e.type === 'number') ? parseFloat(e.value) : e.value;
  });
  return s;
}
function setState(s) {
  FIELDS.forEach(id => {
    if (!(id in s)) return;
    const e = $(id);
    if (e.type === 'checkbox') e.checked = !!s[id]; else e.value = s[id];
  });
}
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(getState())); } catch (e) {} }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s) { if (s.titleFont === 'custom') s.titleFont = 'forum'; setState(s); }
  } catch (e) {}
}
function updateOutputs() {
  document.querySelectorAll('label output').forEach(o => {
    const inp = o.parentElement.querySelector('input[type=range]'); if (!inp) return;
    const v = parseFloat(inp.value);
    if (inp.id === 'ls') o.textContent = v.toFixed(3) + ' em';
    else if (inp.id === 'safe') o.textContent = v.toFixed(3) + '"';
    else if (inp.id === 'thr') o.textContent = Math.round(v);
    else o.textContent = Math.round(v * 100) + '%';
  });
}

/* ------------------------------------------------------------------ */
/* Text measuring                                                      */
/* ------------------------------------------------------------------ */
const mctx = document.createElement('canvas').getContext('2d');
const REF = 1000;
const fontStr = (w, fam, px) => `${w} ${px}px ${fam}`;
function textWidth(text, w, fam, size, ls) {
  mctx.font = fontStr(w, fam, REF);
  return mctx.measureText(text).width / REF * size + Math.max(0, [...text].length - 1) * ls * size;
}
function capHeight(w, fam, size) {
  mctx.font = fontStr(w, fam, REF);
  return mctx.measureText('H').actualBoundingBoxAscent / REF * size;
}
const chordHalf = (y, r) => Math.sqrt(Math.max(0, r * r - y * y));

function fit(maxS, ok) {
  if (ok(maxS)) return maxS;
  let lo = MIN_SIZE, hi = maxS;
  if (!ok(lo)) return lo;
  for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; ok(mid) ? (lo = mid) : (hi = mid); }
  return lo;
}

/* ------------------------------------------------------------------ */
/* Logo path + silhouette extents                                      */
/* ------------------------------------------------------------------ */
const logoPath = new Path2D(LOGO_PATH);
const MASK_PPI = 120;
function logoExtents(logoH) {
  const h = Math.ceil(logoH * MASK_PPI), w = Math.ceil(logoH * LOGO_W / LOGO_H * MASK_PPI);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.scale(w / LOGO_W, h / LOGO_H); x.fill(logoPath, 'evenodd');
  const d = x.getImageData(0, 0, w, h).data;
  const right = new Float32Array(h).fill(-Infinity), left = new Float32Array(h).fill(Infinity);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 100) {
    if (i < left[j]) left[j] = i; if (i > right[j]) right[j] = i;
  }
  const lw = logoH * LOGO_W / LOGO_H;
  return {
    h, w, lw,
    // x in inches relative to logo centre
    R: j => right[j] === -Infinity ? -Infinity : (right[j] + 1) / MASK_PPI - lw / 2,
    L: j => left[j] === Infinity ? Infinity : left[j] / MASK_PPI - lw / 2,
  };
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */
function layout(s) {
  const safeR = R - s.safe;
  const caps = s.titleFont === 'custom' ? CUSTOM : TITLE_FONTS[s.titleFont];
  const tFam = caps.family, tW = caps.weight;
  const sFam = SIDE_FONTS[s.sideFont], sW = parseInt(s.sideWeight, 10);

  const logoH = LOGO_BASE_H * s.logoScale, logoW = logoH * LOGO_W / LOGO_H;
  const logoTop = -logoH / 2, logoBot = logoH / 2;

  const lines = t => t.replace(/\r/g, '').split('\n').map(x => x.trim()).filter(x => x.length);
  const titleLines = lines(s.title).map(x => x.toUpperCase());
  const dateLines  = lines(s.date).map(x => x.toUpperCase());
  const sideLines  = lines(s.side);

  const out = { logoH, logoW, logoTop, titleLines, dateLines, sideLines, tFam, tW, sFam, sW };

  // ---- Title: bottom anchored just above the logo, grows upward
  if (titleLines.length) {
    const ok = sz => {
      const ch = capHeight(tW, tFam, sz), step = ch * 1.6, n = titleLines.length;
      const top = logoTop - GAP - ch - (n - 1) * step;
      for (let i = 0; i < n; i++) {
        const lt = top + i * step;
        if (Math.abs(lt) >= safeR) return false;
        if (textWidth(titleLines[i], tW, tFam, sz, s.ls) / 2 > chordHalf(lt, safeR)) return false;
      }
      return true;
    };
    const sz = fit(TITLE_MAX, ok) * s.titleScale;
    const ch = capHeight(tW, tFam, sz), step = ch * 1.6, n = titleLines.length;
    const top = logoTop - GAP - ch - (n - 1) * step;
    out.title = { sz, baselines: titleLines.map((_, i) => top + ch + i * step) };
  }
  // ---- Date: top anchored just below the logo, grows downward
  if (dateLines.length) {
    const ok = sz => {
      const ch = capHeight(tW, tFam, sz), step = ch * 1.6, n = dateLines.length;
      const top = logoBot + GAP;
      for (let i = 0; i < n; i++) {
        const base = top + ch + i * step + ch * 0.12;
        if (base >= safeR) return false;
        if (textWidth(dateLines[i], tW, tFam, sz, s.ls) / 2 > chordHalf(base, safeR)) return false;
      }
      return true;
    };
    const sz = fit(DATE_MAX, ok) * s.dateScale;
    const ch = capHeight(tW, tFam, sz), step = ch * 1.6;
    const top = logoBot + GAP;
    out.date = { sz, baselines: dateLines.map((_, i) => top + ch + i * step) };
  }
  // ---- Side note: tucked into the free space beside Dahli's silhouette
  if (sideLines.length) {
    const ext = logoExtents(logoH);
    const right = s.sideSide === 'right';
    const n = sideLines.length;
    const geom = sz => {
      const step = sz * 1.12, bh = n * step;
      let top = logoTop + s.sidePos * logoH - bh / 2;
      top = Math.min(Math.max(top, logoTop), logoBot - bh);
      const bot = top + bh;
      let edge = right ? -Infinity : Infinity;
      for (let y = top; y <= bot + 1e-6; y += 1 / MASK_PPI) {
        const j = Math.min(ext.h - 1, Math.max(0, Math.round((y - logoTop) * MASK_PPI)));
        edge = right ? Math.max(edge, ext.R(j)) : Math.min(edge, ext.L(j));
      }
      const yEdge = Math.max(Math.abs(top), Math.abs(bot));
      const wall = chordHalf(yEdge, safeR);
      const x0 = right ? edge + 0.05 : -wall, x1 = right ? wall : edge - 0.05;
      return { step, top, bot, x0, x1, avail: x1 - x0 };
    };
    const ok = sz => {
      const g = geom(sz);
      if (!isFinite(g.avail) || g.avail <= 0) return false;
      return Math.max(...sideLines.map(l => textWidth(l, sW, sFam, sz, 0))) <= g.avail;
    };
    const base = fit(SIDE_MAX, ok);
    const sz = base * s.sideScale;
    const g = geom(base);
    const stepS = sz * 1.12, bhS = n * stepS;
    const cy = (g.top + g.bot) / 2, topS = cy - bhS / 2;
    out.side = { sz, cx: (g.x0 + g.x1) / 2, baselines: sideLines.map((_, i) => topS + i * stepS + stepS / 2 + sz * 0.33), fits: ok(MIN_SIZE) };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */
function drawSpaced(ctx, text, cx, y, font, sizePx, ls) {
  ctx.font = fontStr(font.w, font.fam, sizePx);
  const chars = [...text];
  if (ls === 0 || chars.length < 2) { ctx.textAlign = 'center'; ctx.fillText(text, cx, y); return; }
  ctx.textAlign = 'left';
  const total = ctx.measureText(text).width + (chars.length - 1) * ls * sizePx;
  let x0 = cx - total / 2, pre = '';
  chars.forEach((c, i) => {
    ctx.fillText(c, x0 + ctx.measureText(pre).width + i * ls * sizePx, y);
    pre += c;
  });
}

function render(canvas, s, dpi) {
  const L = layout(s);
  const px = Math.round((2 + 2 * s.bleed) * dpi);
  canvas.width = px; canvas.height = px;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cx = px / 2, cy = px / 2, k = dpi;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.textBaseline = 'alphabetic';

  if (s.ring) {
    ctx.lineWidth = Math.max(1, 0.012 * k);
    ctx.beginPath(); ctx.arc(cx, cy, (R - 0.035) * k, 0, Math.PI * 2); ctx.stroke();
  }
  // logo
  ctx.save();
  ctx.translate(cx - L.logoW / 2 * k, cy - L.logoH / 2 * k);
  ctx.scale(L.logoH * k / LOGO_H, L.logoH * k / LOGO_H);
  ctx.fill(logoPath, 'evenodd');
  ctx.restore();

  const tfont = { w: L.tW, fam: L.tFam };
  if (L.title) L.titleLines.forEach((t, i) => drawSpaced(ctx, t, cx, cy + L.title.baselines[i] * k, tfont, L.title.sz * k, s.ls));
  if (L.date)  L.dateLines.forEach((t, i) => drawSpaced(ctx, t, cx, cy + L.date.baselines[i] * k, tfont, L.date.sz * k, s.ls));
  if (L.side) {
    const sfont = { w: L.sW, fam: L.sFam };
    L.sideLines.forEach((t, i) => drawSpaced(ctx, t, cx + L.side.cx * k, cy + L.side.baselines[i] * k, sfont, L.side.sz * k, 0));
  }

  if (s.bw) {
    const img = ctx.getImageData(0, 0, px, px), d = img.data, thr = s.thr;
    for (let i = 0; i < d.length; i += 4) {
      const v = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) < thr ? 0 : 255;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  return L;
}

function drawGuides(s) {
  const px = cv.width; ov.width = px; ov.height = px;
  const ctx = ov.getContext('2d'); ctx.clearRect(0, 0, px, px);
  if (!s.guides) return;
  const k = s.dpi, c = px / 2, lw = Math.max(1.5, px / 400);
  ctx.lineWidth = lw;
  ctx.setLineDash([lw * 5, lw * 4]); ctx.strokeStyle = '#d33';
  ctx.beginPath(); ctx.arc(c, c, R * k, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([lw * 2, lw * 3]); ctx.strokeStyle = '#27c';
  ctx.beginPath(); ctx.arc(c, c, (R - s.safe) * k, 0, Math.PI * 2); ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */
let CUSTOM = null;
async function ensureFonts(s) {
  const caps = s.titleFont === 'custom' ? CUSTOM : TITLE_FONTS[s.titleFont];
  const specs = [fontStr(caps.weight, caps.family, 20), fontStr(parseInt(s.sideWeight, 10), SIDE_FONTS[s.sideFont], 20)];
  try { await Promise.all(specs.map(f => document.fonts.load(f, 'AaHh0123'))); } catch (e) {}
}
$('fontFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const face = new FontFace('CustomTitle', await f.arrayBuffer());
    await face.load(); document.fonts.add(face);
    CUSTOM = { label: 'My font: ' + f.name, family: '"CustomTitle"', weight: 400 };
    let o = [...$('titleFont').options].find(x => x.value === 'custom');
    if (!o) { o = document.createElement('option'); o.value = 'custom'; $('titleFont').appendChild(o); }
    o.textContent = CUSTOM.label; $('titleFont').value = 'custom';
    schedule();
  } catch (err) { alert('Could not load that font file.'); }
});

/* ------------------------------------------------------------------ */
/* Refresh loop                                                        */
/* ------------------------------------------------------------------ */
let pending = false, gen = 0;
function schedule() { if (pending) return; pending = true; requestAnimationFrame(refresh); }
async function refresh() {
  pending = false;
  const my = ++gen;
  const s = getState();
  updateOutputs(); save();
  await ensureFonts(s);
  if (my !== gen) return;
  const L = render(cv, s, s.dpi);
  drawGuides(s);
  const wIn = 2 + 2 * s.bleed;
  const warn = L.side && !L.side.fits ? ' · side note is too long for the space beside Dahli' : '';
  prepareShare();
  $('meta').textContent = `${wIn.toFixed(3)}″ × ${wIn.toFixed(3)}″ with bleed · ${cv.width}×${cv.height}px @ ${s.dpi} dpi${warn}`;
}
FIELDS.forEach(id => { $(id).addEventListener('input', schedule); $(id).addEventListener('change', schedule); });
document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', schedule);

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function pngBlob(canvas, dpi) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const src = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(src.length + 21);
  out.set(src.subarray(0, 33)); out.set(chunk, 33); out.set(src.subarray(33), 54);
  return new Blob([out], { type: 'image/png' });
}
async function exportBlob() {
  const s = getState(); await ensureFonts(s);
  const c = document.createElement('canvas'); render(c, s, s.dpi);
  return { blob: await pngBlob(c, s.dpi), s };
}
const slug = t => (t.split('\n')[0] || 'label').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'label';

$('download').addEventListener('click', async () => {
  const { blob, s } = await exportBlob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `jar-label-${slug(s.title)}-${s.dpi}dpi.png`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

/* Share: native share sheet on phones/tablets (HTTPS needed, which GitHub Pages provides).
   The PNG is prepared shortly after each edit so the click can share immediately; some
   browsers (notably iOS Safari) only allow sharing right after a tap. */
let shareCache = null, shareTimer = null;
const stateKey = () => JSON.stringify(getState()) + (CUSTOM ? CUSTOM.label : '');
function prepareShare() {
  clearTimeout(shareTimer);
  shareTimer = setTimeout(async () => {
    const key = stateKey();
    try { const r = await exportBlob(); shareCache = { key, blob: r.blob, s: r.s }; } catch (e) { shareCache = null; }
  }, 350);
}
function pngFile(blob, s) {
  return new File([blob], `jar-label-${slug(s.title)}-${s.dpi}dpi.png`, { type: 'image/png' });
}
$('share').addEventListener('click', async () => {
  const btn = $('share');
  let r = shareCache && shareCache.key === stateKey() ? shareCache : null;
  if (!r) { const e = await exportBlob(); r = { blob: e.blob, s: e.s }; }
  const file = pngFile(r.blob, r.s);
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Jar label' });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;   // user closed the share sheet
  }
  // Fallback for browsers without file sharing: download instead
  const a = document.createElement('a');
  a.href = URL.createObjectURL(r.blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  const old = btn.textContent; btn.textContent = 'Saved as download'; setTimeout(() => { btn.textContent = old; }, 2000);
});

$('print').addEventListener('click', async () => {
  const { blob, s } = await exportBlob();
  const url = URL.createObjectURL(blob), size = (2 + 2 * s.bleed).toFixed(4) + 'in';
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = `<!doctype html><style>@page{size:${size} ${size};margin:0}html,body{margin:0;padding:0}img{display:block;width:${size};height:${size}}</style><img src="${url}">`;
  f.onload = () => {
    const img = f.contentDocument.querySelector('img');
    const go = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); };
    img.complete ? go() : (img.onload = go);
  };
  document.body.appendChild(f);
});

$('reset').addEventListener('click', () => { setState(DEFAULTS); schedule(); });

load(); schedule();
})();
