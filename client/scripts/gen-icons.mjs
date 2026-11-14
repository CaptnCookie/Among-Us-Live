import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 255];
}

function inRoundedRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(x - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (hh - r), 0);
  return dx * dx + dy * dy <= r * r;
}

function drawCrewmate(S, padding) {
  const px = new Uint8Array(S * S * 4);
  const bg = hex('#0b0d17');
  const body = hex('#c51111');
  const bodyShade = hex('#7a0838');
  const visor = hex('#9acadf');
  const visorRim = hex('#39354a');
  const scale = S / 512;
  const k = (v) => padding + v * (S - 2 * padding) / 512;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const gx = (x - padding) * 512 / (S - 2 * padding);
      const gy = (y - padding) * 512 / (S - 2 * padding);
      const i = (y * S + x) * 4;
      let c = bg;
      const inBody =
        inRoundedRect(gx, gy, k(276), k(268), 118 * scale * 1, 168 * scale * 1, 96 * scale) ||
        inRoundedRect(gx, gy, k(148), k(288), 46 * scale, 92 * scale, 34 * scale) ||
        inRoundedRect(gx, gy, k(224), k(452), 52 * scale, 66 * scale, 40 * scale) ||
        inRoundedRect(gx, gy, k(344), k(452), 52 * scale, 66 * scale, 40 * scale);
      if (inBody) c = gx < k(190) ? bodyShade : body;
      const vdx = (gx - k(312)) / (82 * scale);
      const vdy = (gy - k(208)) / (54 * scale);
      if (vdx * vdx + vdy * vdy <= 1) c = visor;
      const rdx = (gx - k(312)) / (90 * scale);
      const rdy = (gy - k(208)) / (62 * scale);
      if (rdx * rdx + rdy * rdy <= 1 && (vdx * vdx + vdy * vdy > 1)) c = visorRim;
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
      px[i + 3] = c[3];
    }
  }
  return Buffer.from(px);
}

const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });
for (const [name, size, pad] of [['icon-192.png', 192, 24], ['icon-512.png', 512, 48], ['icon-maskable-512.png', 512, 96]]) {
  writeFileSync(join(outDir, name), png(size, drawCrewmate(size, pad)));
  console.log('wrote', name);
}
