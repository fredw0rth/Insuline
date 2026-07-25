// Generates the app icons.
//
// A generated icon rather than a committed binary blob: the shape is a dozen lines
// of maths, it regenerates at any size, and there is no opaque file in the repo
// nobody can edit. PNG encoding is done by hand against zlib (built into Node), so
// this adds no dependency.
//
// The design is a droplet, drawn 4x supersampled so the curve is not jagged.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'icons');

const BG = [0x0f, 0x17, 0x20];
const FG = [0x4a, 0xa8, 0xff];

/**
 * Is this normalised point inside the droplet?
 *
 * The droplet is the union of a circle and the cone drawn from the tip along the
 * two lines tangent to that circle. Using the tangents rather than an arbitrary
 * taper is what makes the join seamless — the sides meet the curve without a kink,
 * which is the difference between a teardrop and a lollipop on a pin.
 */
function inDroplet(x, y, scale) {
  const cx = 0.5;
  const cy = 0.5 + 0.09 * scale;
  const r = 0.29 * scale;
  const d = 0.47 * scale; // tip to circle centre
  const tipY = cy - d;

  const dx = Math.abs(x - cx);
  const dy = y - cy;
  if (dx * dx + dy * dy <= r * r) return true;

  // Tangent geometry: the cone's half-angle has sin = r/d, and the tangent points
  // sit at height cy - r²/d. Below that the circle is already wider, so the cone
  // is only applied above it.
  const tangentY = cy - (r * r) / d;
  if (y >= tipY && y <= tangentY) {
    const tanHalfAngle = r / Math.sqrt(d * d - r * r);
    return dx <= (y - tipY) * tanHalfAngle;
  }
  return false;
}

function render(size, scale) {
  // RGB, one filter byte per row (filter 0 = None).
  const raw = Buffer.alloc(size * (size * 3 + 1));
  const SS = 4; // supersampling factor

  for (let py = 0; py < size; py += 1) {
    const rowStart = py * (size * 3 + 1);
    raw[rowStart] = 0;
    for (let px = 0; px < size; px += 1) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const x = (px + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (inDroplet(x, y, scale)) hits += 1;
        }
      }
      const alpha = hits / (SS * SS);
      const offset = rowStart + 1 + px * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        raw[offset + channel] = Math.round(BG[channel] + (FG[channel] - BG[channel]) * alpha);
      }
    }
  }
  return raw;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });

// Maskable icons get cropped to a circle by the launcher, so the artwork is shrunk
// to sit inside the safe zone.
const ICONS = [
  ['icon-180.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.62],
];

for (const [name, size, scale] of ICONS) {
  writeFileSync(join(OUT, name), png(size, render(size, scale)));
  console.log(`wrote icons/${name} (${size}x${size})`);
}
