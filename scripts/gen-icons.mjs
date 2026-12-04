import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function png(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/*
 * The Phosphor icon: the home screen's torus (the ring of twelve notes),
 * rendered as a halftone of dots on a warm black panel. Each dot's size is
 * the light on the surface there, as in the ASCII rendering; the stretch of
 * ring where a note was just played is lit in the signal amber.
 * Drawn with 4x4 supersampling for clean edges at every size.
 */
const BG = [13, 12, 10];
const INK = [241, 233, 214];
const SIGNAL = [255, 179, 64];

/** Light (0..1, or -1 where the torus isn't) and lit-note glow per cell, donut.c style. */
function torusCells(n) {
  const lum = new Float32Array(n * n).fill(-1);
  const hot = new Float32Array(n * n);
  const z = new Float32Array(n * n);
  const A = 1.15, B = 0.42;
  const cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(B), sB = Math.sin(B);
  const R1 = 0.82, R2 = 2.15, K2 = 5.6, K1 = (n * K2 * 0.33) / (R1 + R2);
  const litAt = Math.PI * 0.32; // a note on the front-right of the ring
  for (let j = 0; j < 400; j++) {
    const t = (j / 400) * Math.PI * 2, cT = Math.cos(t), sT = Math.sin(t);
    for (let i = 0; i < 800; i++) {
      const ph = (i / 800) * Math.PI * 2, cP = Math.cos(ph), sP = Math.sin(ph);
      let d = Math.abs(ph - litAt) % (Math.PI * 2);
      if (d > Math.PI) d = Math.PI * 2 - d;
      const sw = Math.exp(-(d * d) / (2 * 0.32 * 0.32));
      const r1 = R1 * (1 + 0.28 * sw);
      const cx = R2 + r1 * cT, cy = r1 * sT;
      const x = cx * (cB * cP + sA * sB * sP) - cy * cA * sB;
      const y = cx * (sB * cP - sA * cB * sP) + cy * cA * cB;
      const ooz = 1 / (K2 + cA * cx * sP + cy * sA);
      const xp = Math.floor(n / 2 + K1 * ooz * x), yp = Math.floor(n / 2 - K1 * ooz * y);
      if (xp < 0 || yp < 0 || xp >= n || yp >= n) continue;
      const k = yp * n + xp;
      if (ooz <= z[k]) continue;
      z[k] = ooz;
      const L = cP * cT * sB - cA * cT * sP - sA * sT + cB * (cA * sT - cT * sA * sP);
      lum[k] = Math.max(0.04, Math.max(L / 1.42, sw * 0.8));
      hot[k] = sw;
    }
  }
  return { lum, hot };
}

function drawIcon(size, opts = {}) {
  const S = size;
  const full = opts.maskable === true || opts.square === true;
  const corner = full ? 0 : S * 0.22;
  // Cells across the art: fewer on the favicon so each dot stays a dot.
  const n = S <= 48 ? 11 : 19;
  // Maskable icons get cropped to a circle: keep the art in the safe zone.
  const art = S * (opts.maskable ? 0.66 : 0.84);
  const cell = art / n;
  // The tilted ring sits a little high in its box: nudge it to the optical centre.
  const ox = (S - art) / 2, oy = (S - art) / 2 + cell * 0.9;
  const { lum, hot } = torusCells(n);

  const inPanel = (x, y) => {
    if (corner <= 0) return true;
    const cx = Math.min(Math.max(x, corner), S - corner);
    const cy = Math.min(Math.max(y, corner), S - corner);
    return (x - cx) ** 2 + (y - cy) ** 2 <= corner * corner;
  };
  const sample = (x, y) => {
    if (!inPanel(x, y)) return null;
    const c = [...BG];
    const over = (col, a) => {
      for (let k = 0; k < 3; k++) c[k] = c[k] + (col[k] - c[k]) * a;
    };
    const ci = Math.floor((x - ox) / cell), cj = Math.floor((y - oy) / cell);
    if (ci < 0 || cj < 0 || ci >= n || cj >= n) return c;
    const k = cj * n + ci;
    const dx = x - (ox + (ci + 0.5) * cell), dy = y - (oy + (cj + 0.5) * cell);
    const d2 = dx * dx + dy * dy;
    if (lum[k] < 0) {
      // The panel's perforations, faint, where the ring isn't.
      if (S >= 120 && d2 <= (cell * 0.07) ** 2) over(INK, 0.1);
      return c;
    }
    const r = cell * 0.5 * (0.16 + 0.8 * lum[k]);
    if (d2 <= r * r) {
      const h = Math.min(1, Math.max(0, (hot[k] - 0.25) / 0.45));
      over(INK.map((v, i) => v + (SIGNAL[i] - v) * h), 0.92);
    }
    return c;
  };

  const buf = Buffer.alloc(S * S * 4);
  const N = 4;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const c = sample(x + (sx + 0.5) / N, y + (sy + 0.5) / N);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          a++;
        }
      }
      const i = (y * S + x) * 4;
      if (a) {
        buf[i] = Math.round(r / a);
        buf[i + 1] = Math.round(g / a);
        buf[i + 2] = Math.round(b / a);
      }
      buf[i + 3] = Math.round((a / (N * N)) * 255);
    }
  }
  return png(S, S, buf);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', drawIcon(192));
writeFileSync('public/icons/icon-512.png', drawIcon(512));
writeFileSync('public/icons/maskable-512.png', drawIcon(512, { maskable: true }));
writeFileSync('public/icons/apple-touch-icon.png', drawIcon(180, { square: true }));
writeFileSync('public/icons/favicon-32.png', drawIcon(32));
console.log('icons written');