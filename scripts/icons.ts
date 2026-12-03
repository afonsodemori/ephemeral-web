/**
 * The static icons (docs/specs/branding.md, "Static icons"): the dark version of the mark,
 * amber-400 on a neutral-900 tile, plus the web app manifest and the social preview image
 * ("Manifest and social preview"). Pure functions on Node built-ins only, so plain Node runs
 * them (scripts/generate-icons.ts) and the unit tests check the committed files against them.
 *
 * These icons are the fixed brand: they don't follow the color mode or the theme. That's why this
 * file, and the files it writes, are the only places in the repo with hex colors.
 */
import { crc32, deflateSync } from 'node:zlib';
import { face, hand, path, pixels, viewBox } from '../shared/logo-mark.ts';

/** Tailwind v4 amber-400, `oklch(82.8% 0.189 84.429)` clipped to sRGB. */
export const AMBER_400 = '#ffb900';
/** Tailwind v4 neutral-900, `oklch(20.5% 0 0)` clipped to sRGB. */
export const NEUTRAL_900 = '#171717';
/** The tile's corner radius, in viewBox units. */
export const TILE_RX = 14;

/** The viewBox is a square starting at 0,0: its side, in mark units. */
const SIDE = Number(viewBox.split(' ')[2]);

/** `public/favicon.svg`: the mark at its native position on a rounded neutral-900 tile. */
export function faviconSvg(): string {
  const rects = pixels.map(
    (p) => `    <rect x="${p.x}" y="${p.y}" width="${p.size}" height="${p.size}" opacity="${p.opacity}"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`,
    `  <rect width="${SIDE}" height="${SIDE}" rx="${TILE_RX}" fill="${NEUTRAL_900}"/>`,
    `  <g fill="${AMBER_400}">`,
    `    <path fill-rule="evenodd" d="${path}"/>`,
    ...rects,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}

// --- Rasterizer -------------------------------------------------------------------------------

/** Distance from (x, y) to the segment a–b. */
function distanceToSegment(x: number, y: number, a: readonly number[], b: readonly number[]) {
  const [ax, ay] = a as [number, number];
  const [bx, by] = b as [number, number];
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** The mark's opacity at a point in viewBox units: 1 on the face, a pixel's opacity, else 0. */
export function markAlpha(x: number, y: number): number {
  if (x < face.cut && Math.hypot(x - face.cx, y - face.cy) <= face.r) {
    // The hand is a stroke with round caps and joins: a chain of capsules, cut out of the face.
    for (let i = 1; i < hand.points.length; i++) {
      if (distanceToSegment(x, y, hand.points[i - 1]!, hand.points[i]!) <= hand.width / 2) return 0;
    }
    return 1;
  }
  for (const p of pixels) {
    if (x >= p.x && x < p.x + p.size && y >= p.y && y < p.y + p.size) return p.opacity;
  }
  return 0;
}

/** Whether a point in viewBox units is on the tile: the full square, or rounded by `TILE_RX`. */
function onTile(x: number, y: number, rounded: boolean): boolean {
  if (x < 0 || y < 0 || x > SIDE || y > SIDE) return false;
  if (!rounded) return true;
  const dx = Math.max(TILE_RX - x, x - (SIDE - TILE_RX), 0);
  const dy = Math.max(TILE_RX - y, y - (SIDE - TILE_RX), 0);
  return dx * dx + dy * dy <= TILE_RX * TILE_RX;
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Supersampling grid per output pixel (SAMPLES × SAMPLES). */
const SAMPLES = 8;

/**
 * Renders a `width` × `height` px image as RGBA: the tile fills the canvas, and the mark fills a
 * `markSize`-px square at its center. Each sample point blends the mark over the tile; a pixel takes
 * the average color of its samples on the tile, and the share of them as its alpha. With
 * `rounded: false` the tile fills the canvas, so every pixel is opaque. Rounded corners scale
 * `TILE_RX` to the canvas width, so use them on square canvases only.
 */
export function render(
  width: number,
  height: number,
  { rounded, markSize }: { rounded: boolean; markSize: number },
): Uint8Array {
  const tile = rgb(NEUTRAL_900);
  const mark = rgb(AMBER_400);
  const out = new Uint8Array(width * height * 4);
  const tileScale = SIDE / width;
  const markScale = SIDE / markSize;
  const offsetX = (width - markSize) / 2;
  const offsetY = (height - markSize) / 2;

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const i = (py * width + px) * 4;
      // Away from the mark and the corners, a pixel is plain tile: skip the samples.
      const nearMark = px + 1 > offsetX && px < offsetX + markSize && py + 1 > offsetY && py < offsetY + markSize;
      if (!nearMark && !rounded) {
        out.set([...tile, 255], i);
        continue;
      }

      let covered = 0;
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const fx = px + (sx + 0.5) / SAMPLES;
          const fy = py + (sy + 0.5) / SAMPLES;
          if (!onTile(fx * tileScale, fy * tileScale, rounded)) continue;
          const a = nearMark ? markAlpha((fx - offsetX) * markScale, (fy - offsetY) * markScale) : 0;
          covered++;
          for (let c = 0; c < 3; c++) sum[c]! += tile[c]! * (1 - a) + mark[c]! * a;
        }
      }
      for (let c = 0; c < 3; c++) out[i + c] = covered ? Math.round(sum[c]! / covered) : 0;
      out[i + 3] = Math.round((covered / (SAMPLES * SAMPLES)) * 255);
    }
  }
  return out;
}

/** Renders a square icon at `size` × `size` px, the mark filling it (see `render`). */
export function renderIcon(size: number, { rounded }: { rounded: boolean }): Uint8Array {
  return render(size, size, { rounded, markSize: size });
}

// --- PNG and ICO ------------------------------------------------------------------------------

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/**
 * Encodes RGBA pixels as an 8-bit PNG. With `alpha: false` the alpha channel is dropped
 * (color type 2, RGB): for opaque images such as the apple-touch icon.
 */
export function encodePng(width: number, height: number, rgba: Uint8Array, { alpha }: { alpha: boolean }): Buffer {
  const channels = alpha ? 4 : 3;
  const raw = Buffer.alloc(height * (width * channels + 1));
  for (let y = 0; y < height; y++) {
    const row = y * (width * channels + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        raw[row + 1 + x * channels + c] = rgba[(y * width + x) * 4 + c]!;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = alpha ? 6 : 2; // color type: RGBA or RGB
  // compression, filter and interlace methods: 0

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Wraps square PNGs (at most 256 px) in an ICO file, one directory entry per image. */
export function buildIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);

  let offset = header.length + 16 * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size % 256; // width (0 means 256)
    entry[1] = size % 256; // height
    entry[2] = 0; // palette colors
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

// --- Manifest and social preview -------------------------------------------------------------

/** The OG / social preview image: 1200 × 630, the mark centered on a neutral-900 background. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
const OG_MARK_SIZE = 360;

/** The maskable icon's mark, as a share of the icon: inside the safe zone (a circle of radius 40%). */
export const MASKABLE_MARK_SCALE = 0.75;

/** `public/site.webmanifest`. It holds the tile color, so the generator writes it. */
export function manifest(): string {
  const data = {
    name: 'Ephemeral',
    short_name: 'Ephemeral',
    start_url: '/',
    display: 'standalone',
    theme_color: NEUTRAL_900,
    background_color: NEUTRAL_900,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

/** The files the generator writes into `public/`, by name. */
export function iconFiles(): Record<string, string | Buffer> {
  const png = (size: number, rounded: boolean) =>
    encodePng(size, size, renderIcon(size, { rounded }), { alpha: rounded });
  const maskableMark = Math.round(512 * MASKABLE_MARK_SCALE);
  return {
    'favicon.svg': faviconSvg(),
    'favicon.ico': buildIco([16, 32].map((size) => ({ size, png: png(size, true) }))),
    // iOS rounds the corners itself: a full-bleed, opaque square.
    'apple-touch-icon.png': png(180, false),
    'site.webmanifest': manifest(),
    'icon-192.png': png(192, true),
    'icon-512.png': png(512, true),
    // The platform crops a maskable icon to its own shape: full bleed, the mark inside the safe zone.
    'icon-maskable-512.png': encodePng(512, 512, render(512, 512, { rounded: false, markSize: maskableMark }), {
      alpha: false,
    }),
    'og-image.png': encodePng(
      OG_WIDTH,
      OG_HEIGHT,
      render(OG_WIDTH, OG_HEIGHT, { rounded: false, markSize: OG_MARK_SIZE }),
      { alpha: false },
    ),
  };
}
