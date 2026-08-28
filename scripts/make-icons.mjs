/**
 * Generates the extension icons (PNG) with zero dependencies.
 *
 * Draws a simple flat mark: a dark navy rounded square with a rising
 * "portfolio line" in teal. Good enough for a dev/unlisted extension;
 * replace icons/*.png with real artwork before any store submission.
 */
import { deflateSync, crc32 } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons')
const SIZES = [16, 32, 48, 128]

const BG = [15, 23, 42, 255] // slate-900
const LINE = [45, 212, 191, 255] // teal-400

/** @param {number} size */
function renderPixels(size) {
  const px = Buffer.alloc(size * size * 4)
  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (y * size + x) * 4
    px[i] = c[0]
    px[i + 1] = c[1]
    px[i + 2] = c[2]
    px[i + 3] = c[3]
  }

  // Background with rounded corners.
  const r = Math.round(size * 0.18)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inCorner =
        (x < r && y < r && (r - x) ** 2 + (r - y) ** 2 > r * r) ||
        (x >= size - r && y < r && (x - (size - r)) ** 2 + (r - y) ** 2 > r * r) ||
        (x < r && y >= size - r && (r - x) ** 2 + (y - (size - r)) ** 2 > r * r) ||
        (x >= size - r &&
          y >= size - r &&
          (x - (size - r)) ** 2 + (y - (size - r)) ** 2 > r * r)
      set(x, y, inCorner ? [0, 0, 0, 0] : BG)
    }
  }

  // Rising line: 3 segments across the icon.
  const pts = [
    [0.18, 0.68],
    [0.42, 0.5],
    [0.62, 0.6],
    [0.84, 0.28],
  ].map(([fx, fy]) => [fx * size, fy * size])
  const thickness = Math.max(1, Math.round(size * 0.09))
  for (let s = 0; s < pts.length - 1; s++) {
    const [x0, y0] = pts[s]
    const [x1, y1] = pts[s + 1]
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2
    for (let t = 0; t <= steps; t++) {
      const x = x0 + ((x1 - x0) * t) / steps
      const y = y0 + ((y1 - y0) * t) / steps
      for (let dy = -thickness; dy <= thickness; dy++) {
        for (let dx = -thickness; dx <= thickness; dx++) {
          if (dx * dx + dy * dy <= thickness * thickness) {
            set(Math.round(x + dx), Math.round(y + dy), LINE)
          }
        }
      }
    }
  }

  return px
}

/** Minimal PNG encoder (8-bit RGBA, single IDAT). */
function encodePng(size, pixels) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length, 0)
    const typeBuf = Buffer.from(type, 'ascii')
    const body = Buffer.concat([typeBuf, data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0, 0)
    return Buffer.concat([len, body, crc])
  }

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type: RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  // Raw scanlines, filter byte 0 per row.
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  const idat = deflateSync(raw, { level: 9 })

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync(OUT_DIR, { recursive: true })
for (const size of SIZES) {
  const png = encodePng(size, renderPixels(size))
  writeFileSync(join(OUT_DIR, `icon${size}.png`), png)
}
console.log(`icons written to ${OUT_DIR}: ${SIZES.map((s) => `icon${s}.png`).join(', ')}`)
