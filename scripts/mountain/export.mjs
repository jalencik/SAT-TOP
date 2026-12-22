// Turns the two drawings into the small files the site shows.
// node <project>/scripts/mountain/export.mjs phone.png desk.png
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const [, , phone, desk] = process.argv;
const out = (name) => fileURLToPath(new URL(`../../src/components/climb/${name}.webp`, import.meta.url));

for (const [from, name, width, height] of [
  [phone, "mountain-phone", 960, 800],
  [desk, "mountain-wide", 2550, 600],
]) {
  const { size } = await sharp(from)
    .resize(width, height, { kernel: "lanczos3" })
    .webp({ quality: 66, effort: 6, smartSubsample: true })
    .toFile(out(name));
  console.log(`${name}.webp ${Math.round(size / 1024)} KB`);
}
