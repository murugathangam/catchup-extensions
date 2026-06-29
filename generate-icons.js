/*
 * Generates simple indigo icon PNGs for the Chrome extension.
 * Run once: node generate-icons.js
 * Requires: npm install canvas  (only needed to run this script)
 */

import { createCanvas } from 'canvas';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SIZES = [16, 48, 128];

for (const size of SIZES) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Background: rounded rect in indigo
  const r = size * 0.22;
  ctx.fillStyle = '#6366f1';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.fill();

  // Lightning bolt emoji as text
  ctx.fillStyle = '#ffffff';
  ctx.font = `${Math.round(size * 0.6)}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚡', size / 2, size / 2 + size * 0.03);

  const outPath = join(__dirname, 'extension', 'icons', `icon${size}.png`);
  writeFileSync(outPath, canvas.toBuffer('image/png'));
  console.log(`Created ${outPath}`);
}

console.log('\nDone! Reload the extension in chrome://extensions/');
