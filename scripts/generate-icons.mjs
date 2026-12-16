#!/usr/bin/env node
/**
 * Generates committed PWA PNG icons and Apple Touch Icon from public/favicon.svg using sharp.
 * Run via: npm run generate:icons
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const iconsDir = path.join(publicDir, 'icons');

const faviconSvgPath = path.join(publicDir, 'favicon.svg');
const rawFaviconSvg = fs.readFileSync(faviconSvgPath, 'utf8');

// Cobalt brand background from public/favicon.svg (#1D63E0)
const BRAND_BG = '#1D63E0';

// Extract the cloud <path .../> from favicon.svg so standard, maskable, and apple-touch
// icons share the exact same brand mark geometry.
const cloudPathMatch = rawFaviconSvg.match(/<path[^>]*\/>/);
if (!cloudPathMatch) {
  throw new Error('Could not find cloud <path> inside public/favicon.svg');
}
const cloudPath = cloudPathMatch[0];

function buildFullBleedIconSvg(scale = 1) {
  // Center the 24x24 viewBox cloud mark around (12, 13) inside a full-bleed square canvas.
  const translate = 12 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 24 24" fill="none">
  <rect width="24" height="24" fill="${BRAND_BG}"/>
  <g transform="translate(${translate.toFixed(4)} ${translate.toFixed(4)}) scale(${scale})">
    ${cloudPath}
  </g>
</svg>`;
}

async function generate() {
  fs.mkdirSync(iconsDir, { recursive: true });

  // 1. Standard icons (192x192 and 512x512) rendered directly from public/favicon.svg
  await sharp(Buffer.from(rawFaviconSvg), { density: 384 })
    .resize(192, 192)
    .png({ compressionLevel: 9 })
    .toFile(path.join(iconsDir, 'icon-192.png'));

  await sharp(Buffer.from(rawFaviconSvg), { density: 512 })
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toFile(path.join(iconsDir, 'icon-512.png'));

  // 2. Maskable icon (512x512): full-bleed cobalt background with cloud mark scaled into
  //    the 80% safe zone so Android circular/squircle masks never clip the icon.
  const maskableSvg = buildFullBleedIconSvg(0.74);
  await sharp(Buffer.from(maskableSvg), { density: 512 })
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toFile(path.join(iconsDir, 'icon-512-maskable.png'));

  // 3. Apple Touch Icon (180x180): solid full-bleed cobalt square (iOS applies its own mask)
  const appleTouchSvg = buildFullBleedIconSvg(0.92);
  await sharp(Buffer.from(appleTouchSvg), { density: 384 })
    .resize(180, 180)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  console.log(
    'Generated PWA icons: public/icons/icon-192.png, public/icons/icon-512.png, public/icons/icon-512-maskable.png, public/apple-touch-icon.png'
  );
}

generate().catch((err) => {
  console.error('Icon generation failed:', err);
  process.exit(1);
});
