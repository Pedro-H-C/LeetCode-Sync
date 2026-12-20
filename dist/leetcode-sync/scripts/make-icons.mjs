// Gera os ícones PNG da extensão sem dependências externas (Node puro + zlib).
// Uso: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const SS = 4; // supersampling para antialias
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const [pr, pg, pb, pa] = pixel((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size);
        r += pr * pa; g += pg * pa; b += pb * pa; a += pa;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))
  ]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const BG = hex('#161b22'), BORDER = hex('#30363d'), ORANGE = hex('#ffa116'), GREEN = hex('#3fb950');

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pixel(u, v) {
  // quadrado arredondado
  const r = 0.22, m = 0.02;
  const qx = Math.max(Math.abs(u - 0.5) - (0.5 - m - r), 0);
  const qy = Math.max(Math.abs(v - 0.5) - (0.5 - m - r), 0);
  const d = Math.hypot(qx, qy) - r;
  if (d > 0) return [0, 0, 0, 0];
  let color = d > -0.025 ? BORDER : BG;

  // arco laranja (sincronização), aberto no canto superior direito
  const cx = 0.5, cy = 0.5, R = 0.29, W = 0.065;
  const dist = Math.hypot(u - cx, v - cy);
  const ang = Math.atan2(v - cy, u - cx); // -PI..PI
  const inArc = !(ang > -1.45 && ang < -0.25);
  if (Math.abs(dist - R) < W / 2 && inArc) color = ORANGE;
  // ponta de seta no fim do arco
  const tipA = -1.45, tx = cx + R * Math.cos(tipA), ty = cy + R * Math.sin(tipA);
  if (segDist(u, v, tx, ty, tx + 0.1, ty - 0.04) < W / 2 || segDist(u, v, tx, ty, tx + 0.07, ty + 0.08) < W / 2) color = ORANGE;

  // check verde no centro
  const cw = 0.06;
  if (segDist(u, v, 0.37, 0.51, 0.46, 0.6) < cw / 2 || segDist(u, v, 0.46, 0.6, 0.64, 0.41) < cw / 2) color = GREEN;
  return [...color, 1];
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(outDir, `icon${size}.png`), png(size, pixel));
}
console.log('Ícones gerados em', outDir);
