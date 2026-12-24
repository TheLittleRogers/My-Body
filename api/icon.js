// Ícone PNG do My Body gerado na hora, só com a biblioteca padrão do Node.
// Mesmo desenho do favicon.svg: gradiente rosa -> roxo, cantos arredondados
// e linha de pulso/atividade branca grossa.
// Uso (via rewrites do vercel.json):
//   /icon-192.png            -> /api/icon?size=192
//   /icon-512.png            -> /api/icon?size=512
//   /icon-maskable-512.png   -> /api/icon?size=512&maskable=1
//   /apple-touch-icon.png    -> /api/icon?size=180&apple=1
import { deflateSync } from 'node:zlib';

// Linha de pulso num quadrado de 100x100 (mesmos pontos do favicon.svg).
const PULSE = [[16, 55], [33, 55], [41, 37], [52, 71], [60, 47], [66, 55], [84, 55]];
const STROKE_HALF = 4.5; // espessura 9, igual ao stroke-width do SVG
const PINK = [255, 79, 163];    // #ff4fa3
const PURPLE = [166, 107, 255]; // #a66bff

function distToSegment(px, py, [x1, y1], [x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Renderiza com supersampling 2x para bordas suaves.
// radius: canto arredondado em % do tamanho (0 = quadrado cheio).
// pulseScale: menor no maskable, para caber na zona segura.
export function renderIconRgba(size, { radius = 0.30, pulseScale = 1 } = {}) {
  const SS = 2, big = size * SS;
  const acc = new Float64Array(size * size * 4);
  const r = radius * 100;
  const pulse = PULSE.map(([x, y]) => [50 + (x - 50) * pulseScale, 50 + (y - 50) * pulseScale]);
  const half = STROKE_HALF * pulseScale;
  for (let by = 0; by < big; by++) {
    for (let bx = 0; bx < big; bx++) {
      const x = ((bx + 0.5) / big) * 100, y = ((by + 0.5) / big) * 100;
      // distância ao retângulo arredondado (SDF) para o alfa dos cantos
      const qx = Math.abs(x - 50) - (50 - r), qy = Math.abs(y - 50) - (50 - r);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      if (d > 0) continue;
      const t = Math.min(1, Math.max(0, (x * 0.57 + y * 0.82) / 139));
      let [cr, cg, cb] = PINK.map((c, i) => c + (PURPLE[i] - c) * t);
      let onPulse = false;
      for (let i = 0; i < pulse.length - 1 && !onPulse; i++) {
        onPulse = distToSegment(x, y, pulse[i], pulse[i + 1]) <= half;
      }
      if (onPulse) [cr, cg, cb] = [255, 255, 255];
      const o = (Math.floor(by / SS) * size + Math.floor(bx / SS)) * 4;
      acc[o] += cr; acc[o + 1] += cg; acc[o + 2] += cb; acc[o + 3] += 255;
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < acc.length; i++) rgba[i] = Math.round(acc[i] / (SS * SS));
  return rgba;
}

// --- Codificador PNG mínimo (RGBA, sem filtro, zlib do Node) ---
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function renderIconPng(size, opts) {
  return encodePng(size, renderIconRgba(size, opts));
}

const ALLOWED_SIZES = [180, 192, 512];

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'Método não permitido.' }));
  }
  const params = new URL(req.url, 'http://localhost').searchParams;
  const size = ALLOWED_SIZES.includes(Number(params.get('size'))) ? Number(params.get('size')) : 512;
  const maskable = params.get('maskable') === '1';
  const apple = params.get('apple') === '1';
  const png = renderIconPng(size, {
    radius: maskable || apple ? 0 : 0.30,
    pulseScale: maskable ? 0.78 : 1,
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.end(png);
}
