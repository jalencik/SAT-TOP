// Draw the SAT TOP mark once, and emit every icon the web asks for from it.
//
// WHY THIS EXISTS. The mark lived in three places that could disagree: a
// hand-written src/app/icon.svg, a binary src/app/favicon.ico nobody could
// read, and public/apple-icon.png. layout.tsx already carries a warning about
// exactly that failure - the stock create-next-app triangle survived on every
// tab for months because the metadata pointed at the wrong file. Three copies
// of a logo is three chances to ship the wrong one. This makes the polygon the
// only source and regenerates the rest.
//
// WHY IT RASTERISES BY HAND. There is no sharp, no PIL, no cairosvg on this
// machine, and CLAUDE.md forbids adding an npm package without asking. A
// mountain is a convex-ish polygon and a PNG is a zlib stream, both of which
// node's standard library can do: scanline-fill with 4x supersampling for the
// edges, then deflate. No dependency, and the whole pipeline is readable.
//
// WHY THE MARK CHANGED. It was a STROKED outline - 2.1 units wide on a 20-unit
// viewBox. At the 16px a browser tab actually draws, that stroke lands near one
// physical pixel, so the mark read as a faint wireframe scribble, and in
// Google's search results, which crop the favicon into a small circle, it
// barely read at all. The owner's words: "there is no picture in that circle",
// and make it "more elegant, professional and solid good looking". So it is
// now a SOLID silhouette, which is what a logo at 16px has to be.
//
// THE CIRCLE IS THE REAL CONSTRAINT. Google, Chrome's tab strip and Android
// all crop a favicon to a circle. Anything outside the inscribed circle is
// cut. On this 64-unit canvas that circle has radius 32, and the furthest
// point of the mark below sits 24.7 from the centre - so it clears the crop
// with room to spare, and the black field fills the circle rather than
// leaving the pale ring a transparent icon would.
//
// Usage: npx tsx scripts/generate-brand-icons.ts
// Writes: public/icon.svg, public/favicon.ico, public/apple-icon.png,
//         public/icon-192.png

import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

// THE MARK, on a 64x64 canvas. Same silhouette as MountainIcon's path in
// src/components/app/icons.tsx ("M4 19 9.4 6l3.1 6.1L16 8.4 20 19Z"), scaled
// 2.4x and centred, so the tab, the sidebar and the loading screen are one
// mark rather than three.
const SIZE = 64;
const MOUNTAIN: [number, number][] = [
  [12.8, 47.6], // left foot
  [25.8, 16.4], // main summit
  [33.2, 31.0], // the saddle between the peaks
  [41.6, 22.2], // second summit
  [51.2, 47.6], // right foot
];

const CANVAS = { r: 0x0a, g: 0x0c, b: 0x10 }; // --color-canvas #0A0C10
const YELLOW = { r: 0xff, g: 0xc5, b: 0x3d }; // --color-yellow #FFC53D

// ---------------------------------------------------------------------------
// Rasteriser: even-odd scanline fill, supersampled 4x4 so the diagonals of a
// mountain do not come out as staircases at 16px.

const SS = 4;

function insidePolygon(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** RGBA pixel buffer of the mark at `size` px, opaque, on the canvas colour. */
function render(size: number): Buffer {
  const scale = size / SIZE;
  const poly = MOUNTAIN.map(([x, y]) => [x * scale, y * scale] as [number, number]);
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (insidePolygon(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS, poly)) hits++;
        }
      }
      // Coverage blends the mark over the black field rather than over
      // transparency, so no pale halo appears when a client composites it on
      // white.
      const a = hits / (SS * SS);
      const i = (y * size + x) * 4;
      out[i] = Math.round(CANVAS.r + (YELLOW.r - CANVAS.r) * a);
      out[i + 1] = Math.round(CANVAS.g + (YELLOW.g - CANVAS.g) * a);
      out[i + 2] = Math.round(CANVAS.b + (YELLOW.b - CANVAS.b) * a);
      out[i + 3] = 255;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// PNG. Minimal, correct: one IHDR, one IDAT, one IEND, colour type 6 (RGBA).

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size: number, rgba: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  // Filter byte 0 (None) per scanline. The image is tiny and mostly flat, so
  // deflate does the work and a filter search would buy nothing.
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// ICO: a directory of PNG-compressed frames. 16 and 32 for tab strips and
// bookmarks; 48 because Google asks for 48 or a multiple of it.

function ico(sizes: number[]): Buffer {
  const frames = sizes.map((s) => png(s, render(s)));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + sizes.length * 16;
  const entries = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s; // 0 means 256
    e[1] = s >= 256 ? 0 : s;
    e[2] = 0; // palette
    e[4] = 1; // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(frames[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += frames[i].length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...frames]);
}

// ---------------------------------------------------------------------------

const points = MOUNTAIN.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">
  <title>SAT TOP</title>
  <rect width="${SIZE}" height="${SIZE}" fill="#0A0C10"/>
  <path d="${points} Z" fill="#FFC53D"/>
</svg>
`;

// EVERYTHING GOES IN public/, NOT src/app/, AND THAT IS THE POINT.
//
// Next generates its own <link rel="icon"> for any icon it finds under
// src/app/ (the file convention), and layout.tsx ALSO declares an `icons`
// object. With the files in src/app/ both fired, so the live homepage carried
// five icon links - a bare shortcut icon, a cache-busted ICO, the SVG, and a
// second plain ICO - three of them pointing at two different URLs for the same
// file. A browser shrugs at that. Google picks one and moves on, and which one
// is not something the site gets to decide.
//
// Served from public/ these are plain static files at the same URLs
// (/favicon.ico still answers a blind request for it), Next generates nothing,
// and the only icon links on the page are the ones layout.tsx writes.
writeFileSync("public/icon.svg", svg, "utf-8");
writeFileSync("public/favicon.ico", ico([16, 32, 48]));
// Apple wants a PNG and silently ignores an ICO or an SVG; 180 is the size
// iOS actually asks for.
writeFileSync("public/apple-icon.png", png(180, render(180)));
// The one Google is most likely to take: a plain raster, square, 192 = 4x48.
writeFileSync("public/icon-192.png", png(192, render(192)));

console.log("Wrote public/icon.svg, public/favicon.ico, public/apple-icon.png, public/icon-192.png");
