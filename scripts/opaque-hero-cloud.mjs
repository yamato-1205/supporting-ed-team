/**
 * hero-cloud.png の内側だけをページ背景色で不透明にする。
 * 外縁の半透明はそのまま残す。
 */
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const file = fileURLToPath(
  new URL("../src/assets/sections/hero-cloud.png", import.meta.url),
);
const rim = 22;
const outsideAlpha = 28;
const bg = [255, 251, 236];

const { data, info } = await sharp(file)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const exterior = new Uint8Array(w * h);
const queue = new Int32Array(w * h);
let head = 0;
let tail = 0;

function markOutside(x, y) {
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const index = y * w + x;
  if (exterior[index] || data[index * 4 + 3] >= outsideAlpha) return;
  exterior[index] = 1;
  queue[tail++] = index;
}

for (let x = 0; x < w; x++) {
  markOutside(x, 0);
  markOutside(x, h - 1);
}
for (let y = 0; y < h; y++) {
  markOutside(0, y);
  markOutside(w - 1, y);
}

const steps = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
while (head < tail) {
  const index = queue[head++];
  const x = index % w;
  const y = (index / w) | 0;
  for (const [dx, dy] of steps) markOutside(x + dx, y + dy);
}

const dist = new Uint16Array(w * h);
dist.fill(65535);
head = 0;
tail = 0;
for (let index = 0; index < exterior.length; index++) {
  if (!exterior[index]) continue;
  const x = index % w;
  const y = (index / w) | 0;
  for (const [dx, dy] of steps) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const next = ny * w + nx;
    if (exterior[next] || dist[next] !== 65535) continue;
    dist[next] = 1;
    queue[tail++] = next;
  }
}
while (head < tail) {
  const index = queue[head++];
  if (dist[index] >= rim) continue;
  const x = index % w;
  const y = (index / w) | 0;
  for (const [dx, dy] of steps) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const next = ny * w + nx;
    if (exterior[next] || dist[next] !== 65535) continue;
    dist[next] = dist[index] + 1;
    queue[tail++] = next;
  }
}

let filled = 0;
for (let index = 0; index < exterior.length; index++) {
  if (exterior[index] || (dist[index] !== 65535 && dist[index] <= rim)) continue;
  const offset = index * 4;
  const alpha = data[offset + 3] / 255;
  data[offset] = Math.round(data[offset] * alpha + bg[0] * (1 - alpha));
  data[offset + 1] = Math.round(data[offset + 1] * alpha + bg[1] * (1 - alpha));
  data[offset + 2] = Math.round(data[offset + 2] * alpha + bg[2] * (1 - alpha));
  data[offset + 3] = 255;
  filled++;
}

await sharp(data, { raw: { width: w, height: h, channels: 4 } })
  .png()
  .toFile(file);
console.log(`filled ${filled}`);
