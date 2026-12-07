/* Gera os ícones do app (logo do Tilt Maze) em assets/images. Uso: node scripts/generate-icons.js */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'assets', 'images');

const COLORS = {
  page: [9, 13, 22],
  badge: [30, 41, 59],
  badgeBorder: [56, 189, 248],
  ring: [16, 185, 129],
  ball: [56, 189, 248],
  ballBorder: [224, 242, 254],
  white: [255, 255, 255],
};

// ---------- PNG ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Desenho (distâncias com sinal, antialias de 1 px) ----------
function sdRoundRect(px, py, cx, cy, half, r) {
  const qx = Math.abs(px - cx) - (half - r);
  const qy = Math.abs(py - cy) - (half - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function coverage(d) {
  return Math.max(0, Math.min(1, 0.5 - d));
}
function over(dst, i, color, alpha) {
  const a = alpha;
  const da = dst[i + 3] / 255;
  const outA = a + da * (1 - a);
  if (outA <= 0) return;
  for (let k = 0; k < 3; k += 1) {
    dst[i + k] = Math.round((color[k] * a + dst[i + k] * da * (1 - a)) / outA);
  }
  dst[i + 3] = Math.round(outA * 255);
}

/**
 * @param size lado da imagem em px
 * @param opts.bg cor de fundo opaca (ou null para transparente)
 * @param opts.badge lado do quadrado do logo (0 = sem quadrado)
 * @param opts.mono desenha só ring + bolinha em branco
 * @param opts.symbol escala do símbolo (ring + bolinha) em relação ao lado do logo
 */
function render(size, { bg = null, badge = 0, mono = false, symbolBase = badge || size, symbol = 1 }) {
  const buf = Buffer.alloc(size * size * 4);
  const c = size / 2;
  const B = symbolBase;
  const ringR = 0.3 * B * symbol;
  const ringW = 0.06 * B * symbol;
  const ballR = 0.15 * B * symbol;
  const ballB = 0.018 * B * symbol;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const px = x + 0.5;
      const py = y + 0.5;
      if (bg) {
        buf[i] = bg[0];
        buf[i + 1] = bg[1];
        buf[i + 2] = bg[2];
        buf[i + 3] = 255;
      }
      if (badge && !mono) {
        const half = badge / 2;
        const r = 0.28 * badge;
        const dOuter = sdRoundRect(px, py, c, c, half, r);
        over(buf, i, COLORS.badgeBorder, coverage(dOuter));
        const border = 0.04 * badge;
        const dInner = sdRoundRect(px, py, c, c, half - border, r - border);
        over(buf, i, COLORS.badge, coverage(dInner));
      }
      const dc = Math.hypot(px - c, py - c);
      const ringCov = coverage(Math.abs(dc - ringR) - ringW / 2);
      over(buf, i, mono ? COLORS.white : COLORS.ring, ringCov);
      if (mono) {
        over(buf, i, COLORS.white, coverage(dc - ballR));
      } else {
        over(buf, i, COLORS.ballBorder, coverage(dc - ballR));
        over(buf, i, COLORS.ball, coverage(dc - (ballR - ballB)));
      }
    }
  }
  return encodePng(size, size, buf);
}

function write(name, data) {
  fs.writeFileSync(path.join(OUT, name), data);
  console.log('gerado', name);
}

// Ícone principal (iOS/loja): fundo escuro cheio + logo centralizado
write('icon.png', render(1024, { bg: COLORS.page, badge: 700 }));
// Android adaptativo: fundo sólido + logo dentro da zona segura
write('android-icon-background.png', render(1024, { bg: COLORS.page, badge: 0, symbol: 0 }));
write('android-icon-foreground.png', render(1024, { badge: 560 }));
write('android-icon-monochrome.png', render(1024, { mono: true, symbolBase: 560 }));
// Splash e favicon
write('splash-icon.png', render(512, { badge: 400 }));
write('favicon.png', render(96, { bg: null, badge: 88 }));
