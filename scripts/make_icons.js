// Иконки приложения PNG 192 и 512 (нужны для «Установить на главный экран»), рисуем лапу как в favicon.svg.
// Без пакетов: растеризация фигур со сглаживанием 4×4 и запись PNG через zlib.
// Запуск: node scripts/make_icons.js
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [15, 118, 110]; const FG = [255, 255, 255];
// Лапа в координатах 0..64 (как в favicon.svg), уменьшена к центру — запас для «маскируемой» иконки
const PAW = [[32, 41, 12, 10], [17, 28, 5, 6.5], [47, 28, 5, 6.5], [25, 17, 5, 6.5], [39, 17, 5, 6.5]];
const SCALE = 0.78;

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function icon(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const S = 4; // сглаживание
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const u = (((x + (sx + 0.5) / S) / size) * 64 - 32) / SCALE + 32;
        const v = (((y + (sy + 0.5) / S) / size) * 64 - 32) / SCALE + 32;
        if (PAW.some(([cx, cy, rx, ry]) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1)) hit++;
      }
      const a = hit / (S * S);
      const o = y * (size * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.round(BG[i] * (1 - a) + FG[i] * a);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; // 8 бит, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [192, 512]) writeFileSync(`public/app/icon-${size}.png`, icon(size));
console.log('Готово: public/app/icon-192.png, public/app/icon-512.png');
