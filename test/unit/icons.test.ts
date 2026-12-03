import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AMBER_400, NEUTRAL_900, PNG_SIGNATURE, faviconSvg, renderIcon } from '../../scripts/icons.ts';

const read = (name: string) => readFileSync(new URL(`../../public/${name}`, import.meta.url));

/** Width and height from a PNG's IHDR chunk. */
function pngSize(png: Buffer) {
  expect(png.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  expect(png.toString('ascii', 12, 16)).toBe('IHDR');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

const pixel = (rgba: Uint8Array, size: number, x: number, y: number) =>
  Array.from(rgba.subarray((y * size + x) * 4, (y * size + x) * 4 + 4));

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

describe('static icons', () => {
  it('commits public/favicon.svg as faviconSvg() writes it (run `npm run icons`)', () => {
    expect(read('favicon.svg').toString('utf8')).toBe(faviconSvg());
  });

  it('stores 16×16 and 32×32 PNG entries in favicon.ico', () => {
    const ico = read('favicon.ico');
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);

    const count = ico.readUInt16LE(4);
    const sizes = Array.from({ length: count }, (_, i) => {
      const entry = 6 + 16 * i;
      const length = ico.readUInt32LE(entry + 8);
      const offset = ico.readUInt32LE(entry + 12);
      const { width, height } = pngSize(ico.subarray(offset, offset + length));
      expect([ico[entry], ico[entry + 1]]).toEqual([width, height]);
      return `${width}x${height}`;
    });
    expect(sizes).toEqual(['16x16', '32x32']);
  });

  it('commits a 180×180 opaque apple-touch-icon.png', () => {
    const png = read('apple-touch-icon.png');
    expect(pngSize(png)).toEqual({ width: 180, height: 180 });
    expect(png[25]).toBe(2); // color type: RGB, no alpha
  });

  it('paints the mark over the tile, and leaves the hand and the rounded corners alone', () => {
    const size = 64;
    const icon = renderIcon(size, { rounded: true });

    expect(pixel(icon, size, 0, 0)[3]).toBe(0); // outside the rounded corner
    expect(pixel(icon, size, 2, 32)).toEqual([...rgb(NEUTRAL_900), 255]); // tile
    expect(pixel(icon, size, 20, 40)).toEqual([...rgb(AMBER_400), 255]); // face
    expect(pixel(icon, size, 28, 25)).toEqual([...rgb(NEUTRAL_900), 255]); // hand cut-out

    const square = renderIcon(size, { rounded: false });
    expect(pixel(square, size, 0, 0)).toEqual([...rgb(NEUTRAL_900), 255]);
  });
});
