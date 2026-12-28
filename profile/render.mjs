// Draws every profile card twice (light and dark) into profile/cards/ and writes README.md.
// Everything comes from profile/config.json and, when present, profile/data/github.json.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));

let data = null;
try {
  data = JSON.parse(await readFile(path.join(here, 'data', 'github.json'), 'utf8'));
} catch {}
const SAMPLE = !data;

// ---------- colours ----------

const THEMES = {
  light: {
    name: 'light',
    bg: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', muted: '#7A5E5A',
    sq: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    accent: '#E1141A',
    // Photo shades, ordered from darkest to lightest as they appear on the page.
    face: ['#5E070A', '#9A0B10', '#C11016', '#E1141A', '#EA5A55', '#F08A80', '#F7C6BF'],
    // Pixel-art avatar: hair, beard, skin, skin shade, blush, eye white, pupil, mouth, shirt, shirt shade, collar.
    avatar: { H: '#3E0507', B: '#5E070A', S: '#F7C6BF', s: '#F08A80', N: '#F08A80', K: '#F08A80', W: '#FFFFFF', P: '#1E0B0C', M: '#9A0B10', R: '#E1141A', r: '#9A0B10', C: '#F08A80' },
  },
  dark: {
    name: 'dark',
    bg: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', muted: '#A98F8B',
    sq: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    accent: '#FF5A5E',
    face: ['#3A0B0E', '#5A0D12', '#9A1218', '#C8131A', '#E1141A', '#FF5A5E', '#FF9EA0'],
    avatar: { H: '#6A0E13', B: '#8A1016', S: '#FF9EA0', s: '#FF5A5E', N: '#FF5A5E', K: '#FF5A5E', W: '#FBF3EC', P: '#140A0B', M: '#5A0D12', R: '#E1141A', r: '#9A1218', C: '#FF5A5E' },
  },
};

// ---------- small helpers ----------

const r = (n) => +(+n).toFixed(2);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CW = 0.6; // JetBrains Mono advance width, in em
const textWidth = (s, size) => s.length * size * CW;
const shortHash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 7);
const fmt = (n) => (n >= 100000 ? `${Math.round(n / 1000)}k` : n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString('en-US'));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
};
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function rng(seedText) {
  let a = parseInt(shortHash(seedText), 16) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrap(text, maxChars) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

if (SAMPLE) data = sampleData();

// ---------- fonts ----------

const FONT_FILES = {
  400: path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'),
  700: path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2'),
};
const fontBuffers = {};
const fontCache = new Map();
async function fontFace(weight, chars) {
  const text = [...new Set(chars)].sort().join('');
  const key = `${weight}:${text}`;
  if (!fontCache.has(key)) {
    fontBuffers[weight] ??= await readFile(FONT_FILES[weight]);
    const sub = await subsetFont(fontBuffers[weight], text, { targetFormat: 'woff2' });
    fontCache.set(key, sub.toString('base64'));
  }
  return `@font-face{font-family:'JBM';font-weight:${weight};src:url(data:font/woff2;base64,${fontCache.get(key)}) format('woff2')}`;
}

// ---------- icons ----------

// Simple line icons (24x24) for tools simple-icons does not have.
const LINE_ICONS = {
  rag: '<path d="M14 3H4v18h6"/><path d="M7.5 8h6M7.5 12h3"/><rect x="12" y="12" width="7" height="7"/><path d="M19 19l3 3"/>',
  mcp: '<rect x="9" y="9" width="6" height="6"/><rect x="2" y="2" width="4" height="4"/><rect x="18" y="2" width="4" height="4"/><rect x="2" y="18" width="4" height="4"/><rect x="18" y="18" width="4" height="4"/><path d="M6 6l3 3M18 6l-3 3M6 18l3-3M18 18l-3-3"/>',
  lora: '<rect x="2" y="2" width="9" height="9"/><rect x="14" y="2" width="3" height="9"/><rect x="2" y="14" width="9" height="3"/><path d="M14 19.5h7M17.5 16v7"/>',
  guardrails: '<path d="M12 2l8 3v6c0 5-3.4 8.6-8 11-4.6-2.4-8-6-8-11V5z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  pgvector: '<path d="M3 3v18h18"/><path d="M3 21L15 9"/><path d="M10 9h5v5"/><path d="M3 21l14-5"/><path d="M14 13.5l3 2.5-3.5 1.5"/>',
  api: '<path d="M8 3H6.5A2.5 2.5 0 0 0 4 5.5v3A2.5 2.5 0 0 1 1.5 11v2A2.5 2.5 0 0 1 4 15.5v3A2.5 2.5 0 0 0 6.5 21H8"/><path d="M16 3h1.5A2.5 2.5 0 0 1 20 5.5v3a2.5 2.5 0 0 0 2.5 2.5v2a2.5 2.5 0 0 0-2.5 2.5v3a2.5 2.5 0 0 1-2.5 2.5H16"/><rect x="8.5" y="11" width="2" height="2"/><rect x="13.5" y="11" width="2" height="2"/>',
  linkedin: '<rect x="2.5" y="2.5" width="19" height="19" rx="2"/><path d="M7.5 10.5v6.5M7.5 7v.5M11.5 17v-6.5M11.5 13.5c0-2 1.2-3 2.7-3s2.6 1 2.6 3V17"/>',
  mail: '<rect x="2.5" y="5" width="19" height="14"/><path d="M2.5 6l9.5 7.5L21.5 6"/>',
  square: '<rect x="4" y="4" width="16" height="16"/>',
};

function icon(slug, x, y, size, color) {
  const si = simpleIcons[`si${slug.charAt(0).toUpperCase()}${slug.slice(1)}`];
  const s = r(size / 24);
  if (si) return `<path transform="translate(${r(x)} ${r(y)}) scale(${s})" d="${si.path}" fill="${color}"/>`;
  const body = LINE_ICONS[slug] ?? LINE_ICONS.square;
  return `<g transform="translate(${r(x)} ${r(y)}) scale(${s})" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="square">${body}</g>`;
}

// ---------- 5x7 pixel font ----------

const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
};
function pixelText(text) {
  const rows = Array.from({ length: 7 }, () => []);
  [...text.toUpperCase()].forEach((ch, i) => {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    if (i > 0) rows.forEach((row) => row.push(0));
    g.forEach((line, y) => rows[y].push(...[...line].map(Number)));
  });
  return rows;
}

// ---------- photo ----------

// ---------- pixel-art avatar ----------

// A hand-drawn 40x40 portrait. Each row: "m:" = the left 20 cells, mirrored; otherwise all 40 cells.
// Run-length: "6.4H" = 6 empty cells then 4 hair cells. Letters are keys of theme.avatar.
const AVATAR = [
  'm:20.', 'm:20.', 'm:14.6H', 'm:11.9H', 'm:9.11H', 'm:8.12H', 'm:7.13H', 'm:7.13H', 'm:6.14H', 'm:6.14H',
  '6.28H6.', 'm:6.2H3S9H', '6.2H8S3H1H1H3S8H2H6.', 'm:6.2H12S', 'm:6.2H12S',
  'm:6.2H4S5H3S', 'm:6.2H12S', 'm:6.1H5S1W2P2W3S', 'm:6.1H5S1W2P2W3S', 'm:6.1B13S',
  'm:6.1B5S3K4S1N', 'm:6.1B11S1N1S', 'm:6.2B12S', 'm:6.3B5S6B', 'm:6.3B4S2M5W',
  'm:6.5B3B1M5W', 'm:7.9B4M', 'm:7.13B', 'm:8.12B', 'm:10.10B',
  'm:12.8B', 'm:15.5s', 'm:8.5R3C4s', 'm:5.8R4C3S', 'm:3.10R4C3S',
  'm:2.12R4C2S', 'm:1.15R3C1S', 'm:1.18R1r', 'm:19R1r', 'm:19R1r',
];
function avatarGrid() {
  const expand = (rle) => rle.match(/\d+./g).map((t) => t.slice(-1).repeat(+t.slice(0, -1))).join('');
  return AVATAR.flatMap((row, i) => {
    const line = row.startsWith('m:') ? ((h) => h + [...h].reverse().join(''))(expand(row.slice(2))) : expand(row);
    if (line.length !== 40) throw new Error(`avatar row ${i} has ${line.length} cells, expected 40`);
    return [...line].map((part, j) => ({ i, j, bg: part === '.', part }));
  });
}

async function photoGrid() {
  const { path: p, crop } = config.photo;
  const S = 200; // sample resolution: 5x5 pixels per cell
  const N = 40;
  const { data: px } = await sharp(path.join(root, p))
    .extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size })
    .resize(S, S, { kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const cells = [];
  const block = S / N;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      let bg = 0, sum = 0, fg = 0;
      for (let y = i * block; y < (i + 1) * block; y++) {
        for (let x = j * block; x < (j + 1) * block; x++) {
          const o = (y * S + x) * 3;
          const [R, G, B] = [px[o], px[o + 1], px[o + 2]];
          const sky = B > R + 25 && B > G;
          const leaves = G >= R - 8 && G > B + 20; // olive/green trees; skin has R well above G
          if (sky || leaves) bg++;
          else { fg++; sum += 0.299 * R + 0.587 * G + 0.114 * B; }
        }
      }
      cells.push({ i, j, bg: bg > block * block * 0.5, lum: fg ? sum / fg : 0 });
    }
  }
  // Drop lone squares: a face cell with fewer than 3 face neighbours becomes background.
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? null : cells[i * N + j]);
  const lone = cells.filter((c) => !c.bg && [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]].filter(([a, b]) => at(c.i + a, c.j + b) && !at(c.i + a, c.j + b).bg).length < 3);
  for (const c of lone) c.bg = true;
  // Equalise: split the face's brightness into 7 equal-sized bands.
  const lums = cells.filter((c) => !c.bg).map((c) => c.lum).sort((a, b) => a - b);
  const cuts = [1, 2, 3, 4, 5, 6].map((k) => lums[Math.floor((lums.length * k) / 7)]);
  for (const c of cells) {
    c.shade = cuts.filter((t) => c.lum >= t).length; // 0..6, dark to light
    c.rank = c.bg ? 0 : lums.findIndex((l) => l >= c.lum) / lums.length; // 0..1 brightness rank
  }
  return cells;
}

// ---------- card ----------

// Shared loop keyframes. The un-animated (resting) state of every element is the finished card.
const HOLD = 86; // % of the loop where the clear starts
const POP = `0%{transform:scale(0);opacity:0}2.5%{transform:scale(1.2);opacity:1}4%{transform:scale(1)}${HOLD}%{transform:scale(1);opacity:1}${HOLD + 3}%,100%{transform:scale(0);opacity:0}`;
const FADE_UP = (at) => `0%,${at}%{transform:translateY(10px);opacity:0}${at + 4}%{transform:translateY(0);opacity:1}${HOLD}%{transform:translateY(0);opacity:1}${HOLD + 3}%,100%{transform:translateY(0);opacity:0}`;

class Card {
  constructor(w, h, c, T = 12) {
    Object.assign(this, { w, h, c, T });
    this.parts = [];
    this.defs = [];
    this.kf = new Map();
    this.delays = new Map();
    this.chars = { 400: new Set(), 700: new Set() };
  }
  add(...s) { this.parts.push(...s); }
  delay(sec) {
    const n = Math.max(0, Math.round(sec * 50));
    if (!this.delays.has(n)) this.delays.set(n, `.d${n}{animation-delay:${(n / 50).toFixed(2)}s}`);
    return `d${n}`;
  }
  anim(name, frames, { ease = 'ease-out', origin = 'center', dur = this.T } = {}) {
    if (!this.kf.has(name)) {
      this.kf.set(name, `@keyframes ${name}{${frames}}.${name}{animation:${name} ${dur}s ${ease} infinite both;transform-box:fill-box;transform-origin:${origin}}`);
    }
    return name;
  }
  spans(x, y, spans, { size = 18, weight = 400, fill = this.c.text, anchor = 'start', cls = '' } = {}) {
    const inner = spans
      .map((sp) => {
        const w = sp.weight ?? weight;
        for (const ch of sp.s) this.chars[w].add(ch);
        const attrs = (w !== weight ? ` font-weight="${w}"` : '') + (sp.fill ? ` fill="${sp.fill}"` : '');
        return attrs ? `<tspan${attrs}>${esc(sp.s)}</tspan>` : esc(sp.s);
      })
      .join('');
    return `<text x="${r(x)}" y="${r(y)}" font-size="${size}"${weight !== 400 ? ` font-weight="${weight}"` : ''} fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${cls ? ` class="${cls}"` : ''}>${inner}</text>`;
  }
  text(x, y, s, o = {}) { return this.spans(x, y, [{ s }], o); }
  title(title, sub) {
    const { c } = this;
    this.add(`<rect x="40" y="34" width="14" height="14" rx="2" fill="${c.accent}"/>`);
    this.add(this.text(66, 47, title, { size: 22, weight: 700 }));
    if (sub) this.add(this.text(66 + textWidth(title, 22) + 16, 47, sub, { size: 16, fill: c.muted }));
  }
  sampleBadge() {
    if (!SAMPLE) return;
    const label = 'Sample data';
    const w = textWidth(label, 13) + 20;
    const x = this.w - 30 - w;
    this.add(`<rect x="${r(x)}" y="28" width="${r(w)}" height="26" rx="4" fill="none" stroke="${this.c.border}" stroke-width="1.5"/>`);
    this.add(this.text(x + 10, 45.5, label, { size: 13, fill: this.c.muted }));
  }
  async svg(alt) {
    const { w, h, c } = this;
    const css = [];
    for (const weight of [400, 700]) if (this.chars[weight].size) css.push(await fontFace(weight, this.chars[weight]));
    css.push("text{font-family:'JBM',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}");
    css.push(...this.kf.values(), ...this.delays.values());
    css.push('@media (prefers-reduced-motion:reduce){*{animation:none!important}}');
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title" xml:space="preserve">`,
      `<title id="title">${esc(alt)}</title>`,
      `<style>${css.join('\n')}</style>`,
      this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '',
      `<rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="10" fill="${c.bg}" stroke="${c.border}" stroke-width="1.5"/>`,
      ...this.parts,
      '</svg>',
      '',
    ].join('\n');
  }
}

// ---------- cards ----------

let PHOTO;

function headerCard(c) {
  const k = new Card(1280, 420, c, 12);
  const pop = k.anim('pop', POP);

  // Portrait: 40x40 grid of rounded squares (pixel-art avatar or the redrawn photo).
  const N = 40, cell = 8.5, s = 7.2, px = 40, py = 40;
  const sqr = (p, fill) => `<rect x="${r(px + p.j * cell)}" y="${r(py + p.i * cell)}" width="${s}" height="${s}" rx="1.6" fill="${fill}" class="${pop} ${k.delay((p.i + p.j) * 0.022)}"/>`;
  const eyes = [];
  const style = config.photo.style;
  const bgRand = rng(`photo-bg:${config.username}`);
  for (const p of PHOTO) {
    if (style === 'contribution') {
      // Contribution graph: GitHub's 5 levels only. The face is levels 1-4 (ink follows the mode),
      // the background is a faint random graph.
      const ink = c.name === 'light' ? 1 - p.rank : p.rank;
      const level = p.bg ? (bgRand() < 0.22 ? 1 : 0) : 1 + Math.min(3, Math.floor(ink * 4));
      k.add(sqr(p, c.sq[level]));
      continue;
    }
    if (p.part === 'W' || p.part === 'P') {
      k.add(sqr(p, c.avatar.S)); // skin under the eye shows while it blinks
      eyes.push(sqr(p, c.avatar[p.part]));
    } else k.add(sqr(p, p.bg ? c.sq[0] : p.part ? c.avatar[p.part] : c.face[p.shade]));
  }
  if (eyes.length) {
    const blink = k.anim('blink', `0%,38%{transform:scaleY(1)}39.5%{transform:scaleY(.1)}41%,66%{transform:scaleY(1)}67.5%{transform:scaleY(.1)}69%,100%{transform:scaleY(1)}`, { ease: 'ease-in-out' });
    k.add(`<g class="${blink}">${eyes.join('')}</g>`);
  }

  // Name: 5x7 pixel letters on a contribution-graph grid.
  const bits = pixelText(config.name);
  const nameW = bits[0].length;
  const cols = nameW + 6, rows = 11;
  const area = 1240 - (px + N * cell + 40);
  const cs = Math.min(20, area / cols), sq = r(cs * 0.8);
  const gw = cols * cs, gh = rows * cs;
  const gx = 1240 - gw, gy = 44;
  const rand = rng(`header:${config.username}`);
  const rnd = k.anim('rnd', `0%{transform:scale(0);opacity:0}2.5%{transform:scale(1.2);opacity:1}4%{transform:scale(1)}18%{transform:scale(1);opacity:1}23%,100%{transform:scale(1);opacity:0}`);
  const lit = k.anim('lit', `0%,20%{transform:scale(.5);opacity:0}22.5%{transform:scale(1.2);opacity:1}24%{transform:scale(1)}${HOLD}%{transform:scale(1);opacity:1}${HOLD + 3}%,100%{transform:scale(.5);opacity:0}`);
  const empty = [], random = [], name = [], clip = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const X = r(gx + x * cs), Y = r(gy + y * cs);
      const d = x * 0.025 + y * 0.012;
      empty.push(`<rect x="${X}" y="${Y}" width="${sq}" height="${sq}" rx="3" fill="${c.sq[0]}" class="${pop} ${k.delay(d)}"/>`);
      const roll = rand();
      const level = roll < 0.45 ? 0 : roll < 0.7 ? 1 : roll < 0.85 ? 2 : roll < 0.95 ? 3 : 4;
      if (level) random.push(`<rect x="${X}" y="${Y}" width="${sq}" height="${sq}" rx="3" fill="${c.sq[level]}" opacity="0" class="${rnd} ${k.delay(d)}"/>`);
      const ny = y - 2, nx = x - 3;
      if (ny >= 0 && ny < 7 && nx >= 0 && nx < nameW && bits[ny][nx]) {
        name.push(`<rect x="${X}" y="${Y}" width="${sq}" height="${sq}" rx="3" fill="${c.sq[4]}" class="${lit} ${k.delay(x * 0.035)}"/>`);
        clip.push(`<rect x="${X}" y="${Y}" width="${sq}" height="${sq}" rx="3"/>`);
      }
    }
  }
  k.add(...empty, ...random, ...name);

  // Soft light sweeping across the lit name squares.
  const sweepW = 220;
  k.defs.push(`<linearGradient id="sweep" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="${c.name === 'dark' ? 0.55 : 0.45}"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>`);
  k.defs.push(`<clipPath id="name">${clip.join('')}</clipPath>`);
  const sweep = k.anim('sweep', `0%,30%{transform:translateX(-${r(gw + sweepW)}px)}50%,100%{transform:translateX(0)}`, { ease: 'ease-in-out' });
  k.add(`<g clip-path="url(#name)"><rect x="${r(gx + gw)}" y="${gy}" width="${sweepW}" height="${r(gh)}" fill="url(#sweep)" class="${sweep}"/></g>`);

  // Role and location.
  const ty = gy + gh + 62;
  const up = k.anim('up', FADE_UP(22));
  const up2 = k.anim('up2', FADE_UP(26));
  k.add(`<g class="${up}">${k.text(gx, ty, config.role, { size: 30, weight: 700 })}</g>`);
  k.add(`<g class="${up2}"><rect x="${r(gx)}" y="${ty + 30}" width="12" height="12" rx="2" fill="${c.accent}"/>${k.text(gx + 24, ty + 41, config.location, { size: 20, fill: c.muted })}</g>`);
  return k;
}

function aboutCard(c) {
  const items = config.about;
  const sum = config.summary;
  const k = new Card(1280, 0, c, 13);
  k.title('About');
  const pop = k.anim('pop', POP);
  const slide = k.anim('slide', `0%{transform:translateX(-14px);opacity:0}3%{transform:translateX(0);opacity:1}${HOLD}%{transform:translateX(0);opacity:1}${HOLD + 3}%,100%{transform:translateX(0);opacity:0}`);
  let y = 96;

  // Intro for people who skim: a typed headline, numbers that prove it, and what I work with.
  let logStart = 0;
  if (sum) {
    k.add(k.spans(40, y, [{ s: '$ ', weight: 700, fill: c.accent }, { s: 'whoami', fill: c.muted }], { size: 16 }));
    y += 52;

    // Headline types itself out; a cover slides off it one letter at a time, cursor on its edge.
    const hs = 34, hw = textWidth(sum.headline, hs);
    k.add(k.text(40, y, sum.headline, { size: hs, weight: 700 }));
    const type = k.anim('type', `0%{transform:translateX(-${r(hw)}px)}12%{transform:translateX(0)}${HOLD}%{transform:translateX(0)}${HOLD + 3}%,100%{transform:translateX(-${r(hw)}px)}`, { ease: `steps(${sum.headline.length})` });
    const blink = k.anim('blink', '0%,49%{opacity:1}50%,100%{opacity:0}', { ease: 'steps(1)', dur: 1 });
    k.defs.push(`<clipPath id="inside"><rect x="2" y="2" width="${k.w - 4}" height="4000"/></clipPath>`);
    k.add(`<g clip-path="url(#inside)"><g class="${type}"><rect x="${r(40 + hw)}" y="${y - 36}" width="${r(hw + 40)}" height="48" fill="${c.bg}"/><rect x="${r(40 + hw + 6)}" y="${y - 28}" width="16" height="32" fill="${c.accent}" class="${blink}"/></g></g>`);
    y += 38;
    const up = k.anim('upTag', FADE_UP(12));
    if (sum.text) {
      // A short summary paragraph under the headline.
      const lines = wrap(sum.text, Math.floor(1200 / (19 * CW)));
      k.add(`<g class="${up}">`, ...lines.map((l, i) => k.text(40, y + i * 28, l, { size: 19, fill: c.muted })), '</g>');
      y += (lines.length - 1) * 28 + 34;
    } else {
      k.add(`<g class="${up}">`, k.spans(40, y, sum.tagline.flatMap((t, i) => [...(i ? [{ s: '  ·  ', fill: c.border }] : []), { s: t, fill: c.muted }]), { size: 18 }), '</g>');
      y += 34;
    }

    let t = 1.4; // when the next block starts animating, in seconds

    // Capability rows: a bold label and one line about it, sliding in one by one.
    if (sum.skills) {
      y += 14;
      const labelW = Math.max(...sum.skills.map((s) => s.label.length)) * 18 * CW + 30;
      sum.skills.forEach((sk, i) => {
        k.add(`<g class="${slide} ${k.delay(t + i * 0.15)}">`,
          `<rect x="40" y="${y - 13}" width="13" height="13" rx="2.5" fill="${c.sq[4 - (i % 3)]}"/>`,
          k.text(64, y, sk.label, { size: 18, weight: 700, fill: c.accent }),
          k.spans(64 + labelW, y, sk.text.split(/\*\*/).map((x, n) => (n % 2 ? { s: x, weight: 700, fill: c.accent } : { s: x })).filter((x) => x.s), { size: 18 }),
          '</g>');
        y += 38;
      });
      y += 12;
      t += sum.skills.length * 0.15 + 0.2;
    }

    // Number tiles, each with a meter of squares that fills up.
    if (sum.stats) {
      const n = sum.stats.length, gap = 20, tw = (1200 - gap * (n - 1)) / n, th = 142;
      sum.stats.forEach((st, i) => {
        const x = 40 + i * (tw + gap), d0 = t + i * 0.25;
        k.add(`<g class="${pop} ${k.delay(d0)}">`,
          `<rect x="${r(x)}" y="${y}" width="${r(tw)}" height="${th}" rx="8" fill="${c.sq[0]}"/>`,
          k.text(x + 24, y + 54, st.value, { size: 42, weight: 700, fill: c.accent }),
          k.text(x + 24, y + 84, st.label, { size: 18, weight: 700 }),
          k.text(x + 24, y + 106, st.note, { size: 14, fill: c.muted }),
          '</g>');
        const m = st.meter, ms = Math.min(14, (tw - 48 - (m.total - 1) * 4) / m.total);
        for (let j = 0; j < m.total; j++) {
          const mx = x + 24 + j * (ms + 4), on = j < m.filled;
          k.add(`<rect x="${r(mx)}" y="${y + th - 26}" width="${r(ms)}" height="${r(ms)}" rx="2" fill="${on ? c.sq[3 + (j % 2)] : c.bg}"${on ? ` class="${pop} ${k.delay(d0 + 0.3 + j * 0.05)}"` : ''}/>`);
        }
      });
      y += th + 40;
      t += 1.2;
    }

    // What I work with, as chips that pop in one by one.
    if (sum.chips) {
      k.add(k.spans(40, y, [{ s: '$ ', weight: 700, fill: c.accent }, { s: 'ls ~/skills', fill: c.muted }], { size: 16 }));
      y += 20;
      let cx = 40, cy = y;
      sum.chips.forEach((chip, i) => {
        const w = textWidth(chip, 17) + 50;
        if (cx + w > 1240) { cx = 40; cy += 48; }
        k.add(`<g class="${pop} ${k.delay(t + i * 0.1)}">`,
          `<rect x="${r(cx)}" y="${cy}" width="${r(w)}" height="38" rx="6" fill="none" stroke="${c.border}" stroke-width="1.5"/>`,
          `<rect x="${r(cx + 14)}" y="${cy + 13}" width="12" height="12" rx="2.5" fill="${c.sq[2 + (i % 3)]}"/>`,
          k.text(cx + 36, cy + 25, chip, { size: 17 }),
          '</g>');
        cx += w + 12;
      });
      y = cy + 38 + 40;
      t += sum.chips.length * 0.1;
    }
    k.add(`<rect x="40" y="${y - 20}" width="1200" height="1.5" fill="${c.border}"/>`);
    y += 22;
    logStart = t;
  }

  // git log --graph: the branch line draws down as the commits appear.
  k.add(k.spans(40, y, [{ s: '$ ', weight: 700, fill: c.accent }, { s: 'git log --graph', fill: c.muted }], { size: 16 }));
  const top = y + 48, step = 70, gx = 56, base = logStart;
  const draw = k.anim('draw', `0%{transform:scaleY(0)}20%{transform:scaleY(1)}${HOLD}%{transform:scaleY(1);opacity:1}${HOLD + 3}%,100%{transform:scaleY(1);opacity:0}`, { ease: 'linear', origin: '50% 0' });
  const nodeY = (i) => top + i * step - 7;
  if (items.length > 1) {
    k.add(`<rect x="${gx - 2}" y="${nodeY(0)}" width="4" height="${nodeY(items.length - 1) - nodeY(0)}" fill="${c.sq[2]}" class="${draw} ${k.delay(base)}"/>`);
  }
  const span = (0.2 * k.T) / Math.max(1, items.length - 1);
  items.forEach((it, i) => {
    const y = top + i * step;
    const d = base + i * span;
    const hash = shortHash(`${it.type}: ${it.message} ${it.date}`);
    k.add(`<rect x="${gx - 8}" y="${nodeY(i) - 8}" width="16" height="16" rx="3" fill="${i === 0 ? c.accent : c.sq[3]}" class="${pop} ${k.delay(d)}"/>`);
    const head = i === 0 ? [{ s: '  (', fill: c.muted }, { s: 'HEAD -> ', weight: 700, fill: c.accent }, { s: 'main', weight: 700, fill: c.text }, { s: ')', fill: c.muted }] : [];
    k.add(`<g class="${slide} ${k.delay(d + 0.1)}">`,
      k.spans(90, y, [{ s: hash, weight: 700, fill: c.accent }, ...head], { size: 18 }),
      k.text(1240, y, it.date, { size: 16, fill: c.muted, anchor: 'end' }),
      k.spans(90, y + 30, [{ s: `${it.type}:`, weight: 700, fill: c.accent }, { s: ` ${it.message}` }], { size: 20 }),
      '</g>');
  });
  k.h = top + items.length * step + 4;
  return k;
}

function stackCard(c) {
  const items = config.stack;
  const per = 8, gap = 16, tile = (1280 - 80 - (per - 1) * gap) / per, top = 84;
  const rowsN = Math.ceil(items.length / per);
  const k = new Card(1280, top + rowsN * tile + (rowsN - 1) * gap + 40, c, 12);
  k.title('Stack', `${items.length} tools`);
  const flip = k.anim('flip', `0%{transform:scaleX(0);opacity:0}3%{transform:scaleX(1.08);opacity:1}4.5%{transform:scaleX(1)}${HOLD}%{transform:scaleX(1);opacity:1}${HOLD + 3}%,100%{transform:scaleX(0);opacity:0}`);
  items.forEach((it, i) => {
    const x = 40 + (i % per) * (tile + gap), y = top + Math.floor(i / per) * (tile + gap);
    const size = textWidth(it.name, 16) > tile - 16 ? 14 : 16;
    k.add(`<g class="${flip} ${k.delay(i * 0.12)}">`,
      `<rect x="${r(x)}" y="${r(y)}" width="${r(tile)}" height="${r(tile)}" rx="8" fill="${c.sq[0]}"/>`,
      icon(it.icon, x + tile / 2 - 24, y + 26, 48, c.accent),
      k.text(x + tile / 2, y + tile - 24, it.name, { size, anchor: 'middle' }),
      '</g>');
  });
  return k;
}

function statsCard(c) {
  const k = new Card(630, 400, c, 12);
  k.title('Stats', 'public');
  k.sampleBadge();
  const s = data.stats;
  const items = [['Commits', s.commits], ['PRs', s.pullRequests], ['Issues', s.issues], ['Stars', s.stars], ['Repos', s.repos]];
  const colW = (630 - 80) / items.length;
  const base = 336, bs = 22, gap = 4, unit = bs + gap, MAX = 9;
  const drop = k.anim('drop', `0%{transform:translateY(-70px);opacity:0}3%{transform:translateY(0);opacity:1}3.8%{transform:translateY(-3px)}4.6%{transform:translateY(0)}${HOLD}%{transform:translateY(0);opacity:1}${HOLD + 3}%,100%{transform:translateY(0);opacity:0}`, { ease: 'ease-in' });
  const pop = k.anim('pop', POP);
  // Log scale: 1 -> 1 block, 10 -> 3, 100 -> 5, 1,000 -> 7, 10,000 -> 9.
  const blocks = (v) => (v > 0 ? Math.min(MAX, Math.max(1, Math.round(1 + 2 * Math.log10(v)))) : 0);
  items.forEach(([label, v], t) => {
    const cx = 40 + colW * t + colW / 2;
    const n = blocks(v);
    for (let i = 0; i < n; i++) {
      const fill = c.sq[Math.min(4, 1 + Math.floor((i * 4) / MAX))];
      const y = base - (i + 1) * unit + gap;
      k.add(`<g class="${drop} ${k.delay(t * 0.22 + i * 0.12)}"><rect x="${r(cx - bs - gap / 2)}" y="${y}" width="${bs}" height="${bs}" rx="3" fill="${fill}"/><rect x="${r(cx + gap / 2)}" y="${y}" width="${bs}" height="${bs}" rx="3" fill="${fill}"/></g>`);
    }
    if (!n) k.add(`<rect x="${r(cx - bs - gap / 2)}" y="${base - 4}" width="${bs * 2 + gap}" height="4" rx="2" fill="${c.sq[0]}"/>`);
    const done = t * 0.22 + n * 0.12 + 0.1;
    k.add(`<g class="${pop} ${k.delay(done)}">${k.text(cx, base - n * unit - 10, fmt(v), { size: 22, weight: 700, anchor: 'middle' })}</g>`);
    k.add(k.text(cx, base + 34, label, { size: 16, fill: c.muted, anchor: 'middle' }));
  });
  return k;
}

function languagesCard(c) {
  const k = new Card(630, 400, c, 12);
  k.title('Languages', 'by size');
  k.sampleBadge();
  const langs = data.languages.filter((l) => l.size > 0);
  const total = langs.reduce((s, l) => s + l.size, 0);
  const TOP = 4;
  let cats = langs.slice(0, TOP).map((l) => ({ name: l.name, size: l.size }));
  const rest = langs.slice(TOP).reduce((s, l) => s + l.size, 0);
  if (rest) cats.push({ name: 'Other', size: rest });
  const colors = [c.sq[4], c.sq[3], c.sq[2], c.sq[1]];
  cats.forEach((cat, i) => (cat.fill = cat.name === 'Other' ? c.muted : colors[i]));
  // Largest remainder so the squares add up to exactly 100.
  cats.forEach((cat) => { cat.exact = (cat.size / total) * 100; cat.n = Math.floor(cat.exact); });
  let left = total ? 100 - cats.reduce((s, cat) => s + cat.n, 0) : 0;
  [...cats].sort((a, b) => (b.exact - b.n) - (a.exact - a.n)).forEach((cat) => { if (left > 0) { cat.n++; left--; } });

  const cs = 24, gap = 4, gx = 40, gy = 88;
  const pop = k.anim('pop', POP);
  const fills = cats.flatMap((cat) => Array(cat.n).fill(cat.fill));
  for (let i = 0; i < 100; i++) {
    const x = gx + (i % 10) * (cs + gap), y = gy + Math.floor(i / 10) * (cs + gap);
    k.add(`<rect x="${x}" y="${y}" width="${cs}" height="${cs}" rx="3" fill="${c.sq[0]}"/>`);
    if (fills[i]) k.add(`<rect x="${x}" y="${y}" width="${cs}" height="${cs}" rx="3" fill="${fills[i]}" class="${pop} ${k.delay(i * 0.025)}"/>`);
  }
  const lx = gx + 10 * (cs + gap) + 30;
  const up = k.anim('up', FADE_UP(22));
  if (!cats.length) k.add(k.text(lx, 120, 'No language data yet', { size: 16, fill: c.muted }));
  cats.forEach((cat, i) => {
    const y = 104 + i * 46;
    const maxChars = Math.floor((590 - lx - 26 - 70) / (18 * CW));
    const label = cat.name.length > maxChars ? `${cat.name.slice(0, maxChars - 1)}.` : cat.name;
    k.add(`<g class="${up}"><rect x="${lx}" y="${y - 14}" width="16" height="16" rx="3" fill="${cat.fill}"/>`,
      k.text(lx + 26, y, label, { size: 18 }),
      k.text(590, y, `${cat.exact.toFixed(1)}%`, { size: 16, fill: c.muted, anchor: 'end' }),
      '</g>');
  });
  return k;
}

function streaks(days) {
  let longest = { len: 0 }, run = null;
  days.forEach((d, i) => {
    if (d.count > 0) {
      run = run ? { ...run, end: i, len: run.len + 1 } : { start: i, end: i, len: 1 };
      if (run.len >= longest.len) longest = run;
    } else run = null;
  });
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // today can still get contributions
  let cur = { len: 0 };
  for (let j = i; j >= 0 && days[j].count > 0; j--) cur = { start: j, end: i, len: i - j + 1 };
  return { longest, current: cur };
}

function streakCard(c) {
  const k = new Card(1280, 350, c, 13);
  k.title('Contributions', 'last 12 months');
  k.sampleBadge();
  const days = data.calendar.days;
  const dow0 = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const step = 17, cs = 14, gx = 40, gy = 122;
  const pop = k.anim('pop', POP);
  let lastMonth = -1;
  const monthLabels = [];
  days.forEach((d, idx) => {
    const p = idx + dow0, col = Math.floor(p / 7), row = p % 7;
    const x = gx + col * step, y = gy + row * step;
    k.add(`<rect x="${x}" y="${y}" width="${cs}" height="${cs}" rx="2.5" fill="${c.sq[d.level]}" class="${pop} ${k.delay(col * 0.03 + row * 0.01)}"/>`);
    if (row === 0 || idx === 0) {
      // Label a month above the first week column that starts in it.
      const m = new Date(`${d.date}T00:00:00Z`).getUTCMonth();
      if (m !== lastMonth) {
        if (idx + 7 <= days.length) monthLabels.push({ col, x, m });
        lastMonth = m;
      }
    }
  });
  // When two labels would collide, keep the later one (the first column is usually a partial month).
  monthLabels.forEach((l, i) => {
    const next = monthLabels[i + 1];
    if (!next || next.col - l.col >= 3) k.add(k.text(l.x, gy - 12, MONTHS[l.m], { size: 13, fill: c.muted }));
  });
  const cols = Math.ceil((days.length + dow0) / 7);
  const gw = cols * step - (step - cs);

  // Longest streak lighting up one day at a time.
  const { longest, current } = streaks(days);
  if (longest.len) {
    const dim = k.anim('dim', `0%,19%{opacity:0}22%{opacity:.55}${HOLD}%{opacity:.55}${HOLD + 3}%,100%{opacity:0}`);
    k.add(`<rect x="${gx - 3}" y="${gy - 3}" width="${gw + 6}" height="${7 * step + 3}" fill="${c.bg}" opacity=".55" class="${dim}"/>`);
    const glow = k.anim('glow', `0%,22%{transform:scale(.4);opacity:0}23.5%{transform:scale(1.35);opacity:1}25%{transform:scale(1)}${HOLD}%{transform:scale(1);opacity:1}${HOLD + 3}%,100%{transform:scale(.4);opacity:0}`);
    const per = Math.min(0.12, 3 / longest.len);
    for (let idx = longest.start; idx <= longest.end; idx++) {
      const p = idx + dow0, col = Math.floor(p / 7), row = p % 7;
      k.add(`<rect x="${gx + col * step}" y="${gy + row * step}" width="${cs}" height="${cs}" rx="2.5" fill="${c.accent}" class="${glow} ${k.delay((idx - longest.start) * per)}"/>`);
    }
  }

  // Legend.
  const ly = gy + 7 * step + 16;
  const lx = gx + gw - (5 * step - 3) - 44; // leaves room for the word 'More'
  k.add(k.text(lx - 10, ly + 12, 'Less', { size: 13, fill: c.muted, anchor: 'end' }));
  for (let i = 0; i < 5; i++) k.add(`<rect x="${lx + i * step}" y="${ly}" width="${cs}" height="${cs}" rx="2.5" fill="${c.sq[i]}"/>`);
  k.add(k.text(lx + 5 * step + 7, ly + 12, 'More', { size: 13, fill: c.muted }));
  if (longest.len) {
    k.add(`<rect x="${gx}" y="${ly}" width="${cs}" height="${cs}" rx="2.5" fill="${c.accent}"/>`);
    k.add(k.text(gx + 22, ly + 12, 'longest streak', { size: 13, fill: c.muted }));
  }

  // Numbers beside the graph.
  const range = (s) => (s.len ? (s.start === s.end ? fmtDate(days[s.start].date) : `${fmtDate(days[s.start].date)} - ${fmtDate(days[s.end].date)}`) : 'No streak yet');
  const plural = (n) => `${fmt(n)} day${n === 1 ? '' : 's'}`;
  const stats = [
    [fmt(data.calendar.total), 'Total contributions', `${fmtDate(days[0].date)} - ${fmtDate(days.at(-1).date)}`],
    [plural(current.len), 'Current streak', range(current)],
    [plural(longest.len), 'Longest streak', range(longest)],
  ];
  const sx = gx + gw + 44;
  k.add(`<rect x="${sx - 22}" y="${gy - 30}" width="1.5" height="${7 * step + 76}" fill="${c.border}"/>`);
  stats.forEach(([v, label, sub], i) => {
    const y = gy - 2 + i * 80;
    const up = k.anim(`up${i}`, FADE_UP(4 + i * 6));
    k.add(`<g class="${up}">`,
      k.text(sx, y, v, { size: 26, weight: 700, fill: i === 2 ? c.accent : c.text }),
      k.text(sx, y + 25, label, { size: 15 }),
      k.text(sx, y + 45, sub, { size: 13, fill: c.muted }),
      '</g>');
  });
  return k;
}

function projectsHeadingCard(c) {
  const k = new Card(1280, 84, c, 12);
  k.title('Projects', 'ls ~/projects');
  const n = config.projects.length;
  const pop = k.anim('pop', POP);
  for (let i = 0; i < 12; i++) k.add(`<rect x="${1240 - (12 - i) * 18 + 4}" y="35" width="13" height="13" rx="2.5" fill="${c.sq[1 + (i % 4)]}" class="${pop} ${k.delay(i * 0.08)}"/>`);
  k.add(k.text(1240 - 12 * 18 - 10, 47, `${n} repo${n === 1 ? '' : 's'}`, { size: 16, fill: c.muted, anchor: 'end' }));
  return k;
}

// Layout of a project card. A half-width card puts the live link on its own line, as it won't fit beside the tags.
function projectLayout(p, width) {
  const full = width === 1280;
  const ident = full ? 5 * 26 : 0;
  const lines = wrap(p.description, Math.floor((width - 80 - (full ? ident + 40 : 0)) / (18 * CW)));
  const liveLine = !full && !!p.live;
  return { full, ident, lines, liveLine, h: Math.max(full ? 200 : 0, 140 + lines.length * 28 + 58 + (liveLine ? 34 : 0)) };
}

function projectCard(c, p, width, minH = 0) {
  const { full, ident, lines, liveLine } = projectLayout(p, width);
  const repo = p.url.replace(/^https?:\/\/github\.com\//, '');
  const h = Math.max(minH, projectLayout(p, width).h);
  const k = new Card(width, h, c, 12);
  const pop = k.anim('pop', POP);
  const up = (i) => k.anim(`up${i}`, FADE_UP(2 + i * 3));

  // Repo icon (a book made of squares) and name.
  k.add(`<g class="${up(0)}"><rect x="40" y="38" width="22" height="26" rx="3" fill="none" stroke="${c.accent}" stroke-width="2.5"/><rect x="45" y="44" width="12" height="3" fill="${c.accent}"/>`,
    k.text(76, 60, p.name, { size: 30, weight: 700, fill: c.accent }),
    k.text(40, 94, repo, { size: 16, fill: c.muted }), '</g>');
  k.add(`<g class="${up(1)}">`, ...lines.map((l, i) => k.text(40, 136 + i * 28, l, { size: 18 })), '</g>');

  // Bottom row: language, tags, live link.
  const by = h - 34;
  let x = 40;
  const row = [`<rect x="${x}" y="${by - 13}" width="14" height="14" rx="3" fill="${c.accent}"/>`, k.text(x + 22, by, p.language, { size: 16 })];
  x += 22 + textWidth(p.language, 16) + 22;
  for (const tag of p.tags ?? []) {
    const tw = textWidth(tag, 14) + 20;
    row.push(`<rect x="${r(x)}" y="${by - 19}" width="${r(tw)}" height="26" rx="4" fill="${c.sq[0]}"/>`, k.text(x + 10, by - 1, tag, { size: 14 }));
    x += tw + 10;
  }
  if (p.live && liveLine) {
    const host = p.live.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const ly = 136 + lines.length * 28 + 8;
    row.push(`<path d="M42 ${ly - 2}l10-10M45 ${ly - 12}h7v7" fill="none" stroke="${c.accent}" stroke-width="2" stroke-linecap="square"/>`);
    row.push(k.text(64, ly, host, { size: 16, fill: c.accent }));
  } else if (p.live) {
    const host = p.live.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const lx = width - 40;
    const tx = lx - textWidth(host, 16);
    if (tx > x + 30) {
      row.push(k.text(lx, by, host, { size: 16, fill: c.accent, anchor: 'end' }));
      row.push(`<path d="M${r(tx - 22)} ${by - 2}l10-10M${r(tx - 19)} ${by - 12}h7v7" fill="none" stroke="${c.accent}" stroke-width="2" stroke-linecap="square"/>`);
    }
  }
  k.add(`<g class="${up(2)}">`, ...row, '</g>');

  // Identicon from the repo name, made of contribution squares.
  if (full) {
    const hash = createHash('sha1').update(p.url).digest();
    const ix = width - 40 - ident + 4, iy = 30;
    for (let y = 0; y < 5; y++) {
      for (let xx = 0; xx < 5; xx++) {
        const b = hash[y * 3 + Math.min(xx, 4 - xx)];
        const level = b % 3 === 0 ? 0 : 1 + (b % 4);
        k.add(`<rect x="${ix + xx * 26}" y="${iy + y * 26}" width="22" height="22" rx="3" fill="${c.sq[Math.min(4, level)]}" class="${pop} ${k.delay((xx + y) * 0.07)}"/>`);
      }
    }
  }
  return k;
}

function linkCard(c, l) {
  const k = new Card(440, 120, c, 12);
  const pop = k.anim('pop', POP);
  const up = k.anim('up', FADE_UP(4));
  k.add(`<g class="${pop}"><rect x="24" y="24" width="72" height="72" rx="8" fill="${c.sq[0]}"/>${icon(l.icon, 40, 40, 40, c.accent)}</g>`);
  k.add(`<g class="${up}">`, k.text(116, 58, l.label, { size: 26, weight: 700 }), k.text(116, 88, l.handle, { size: 16, fill: c.muted }), '</g>');
  for (let i = 0; i < 3; i++) k.add(`<rect x="${404 - i * 12}" y="24" width="8" height="8" rx="1.5" fill="${c.sq[3 - i]}" class="${pop} ${k.delay(0.3 + i * 0.1)}"/>`);
  return k;
}

function footerCard(c) {
  const k = new Card(1280, 200, c, 12);
  const cmd = 'git push origin main';
  const size = 22;
  const tx = 40 + textWidth('$ ', size);
  const cw = textWidth(cmd, size);
  k.add(k.spans(40, 64, [{ s: '$ ', weight: 700, fill: c.accent }, { s: cmd }], { size }));
  // A cover sliding right reveals the command one letter at a time, with the cursor on its edge.
  const type = k.anim('type', `0%{transform:translateX(-${r(cw)}px)}13%{transform:translateX(0)}${HOLD}%{transform:translateX(0)}${HOLD + 3}%,100%{transform:translateX(-${r(cw)}px)}`, { ease: `steps(${cmd.length})` });
  const blink = k.anim('blink', '0%,49%{opacity:1}50%,100%{opacity:0}', { ease: 'steps(1)', dur: 1 });
  k.add(`<g class="${type}"><rect x="${r(tx + cw)}" y="38" width="${r(cw + 30)}" height="36" fill="${c.bg}"/><rect x="${r(tx + cw + 3)}" y="44" width="12" height="24" fill="${c.accent}" class="${blink}"/></g>`);

  const n = 50, gap = 4, cs = (1200 - (n - 1) * gap) / n;
  const pop = k.anim('pop', POP);
  for (let i = 0; i < n; i++) {
    const x = 40 + i * (cs + gap);
    k.add(`<rect x="${r(x)}" y="94" width="${r(cs)}" height="${r(cs)}" rx="3" fill="${c.sq[0]}"/>`);
    k.add(`<rect x="${r(x)}" y="94" width="${r(cs)}" height="${r(cs)}" rx="3" fill="${c.sq[Math.min(4, 2 + Math.floor((i * 3) / n))]}" class="${pop} ${k.delay(1.7 + i * 0.04)}"/>`);
  }
  const up = k.anim('up', FADE_UP(32));
  k.add(`<g class="${up}">${k.text(40, 164, 'Everything up-to-date', { size: 20, fill: c.muted })}</g>`);
  return k;
}

// ---------- build ----------

PHOTO = config.photo.style === 'avatar' ? avatarGrid() : await photoGrid();

const cardsDir = path.join(here, 'cards');
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

const sampleNote = SAMPLE ? ' (sample data)' : '';
const projects = config.projects;
const projectWidth = (i) => (projects.length === 1 || (projects.length % 2 === 1 && i === projects.length - 1) ? 1280 : 630);

const CARDS = [
  { id: 'header', make: headerCard, alt: `${config.name}: ${config.role}, ${config.location}` },
  { id: 'about', make: aboutCard, alt: `About: ${config.summary ? `${config.summary.headline.replace(/[.!?]?$/, '.')} ${config.summary.text ?? config.summary.tagline.join(', ')} ${(config.summary.skills ?? []).map((x) => `${x.label}: ${x.text.replace(/\*\*/g, '')}. `).join('')}${(config.summary.stats ?? []).map((x) => `${x.value} ${x.label} (${x.note}). `).join('')}${config.summary.chips ? `Skills: ${config.summary.chips.join(', ')}. ` : ''}` : ''}${config.about.map((a) => `${a.type}: ${a.message} (${a.date})`).join('; ')}` },
  { id: 'stack', make: stackCard, alt: `Stack: ${config.stack.map((s) => s.name).join(', ')}` },
  { id: 'stats', make: statsCard, alt: `GitHub stats${sampleNote}: ${data.stats.commits} commits, ${data.stats.pullRequests} pull requests, ${data.stats.issues} issues, ${data.stats.stars} stars, ${data.stats.repos} repos` },
  { id: 'languages', make: languagesCard, alt: `Top languages${sampleNote}: ${data.languages.slice(0, 4).map((l) => l.name).join(', ')}` },
  { id: 'streak', make: streakCard, alt: `Contributions in the last year${sampleNote}: ${data.calendar.total} total` },
  { id: 'projects', make: projectsHeadingCard, alt: 'Projects' },
  ...projects.map((p, i) => {
    // Cards in a pair share the taller one's height, so they line up side by side.
    const mate = projectWidth(i) === 630 ? projects[i % 2 ? i - 1 : i + 1] : null;
    const minH = mate ? projectLayout(mate, 630).h : 0;
    return { id: `project-${slugify(p.name)}`, make: (c) => projectCard(c, p, projectWidth(i), minH), alt: `${p.name}: ${p.description}`, href: p.url };
  }),
  ...config.links.map((l) => ({ id: `link-${slugify(l.label)}`, make: (c) => linkCard(c, l), alt: `${l.label}: ${l.handle}`, href: l.url })),
  { id: 'footer', make: footerCard, alt: 'git push origin main: Everything up-to-date' },
];

for (const card of CARDS) {
  for (const theme of Object.values(THEMES)) {
    const k = card.make(theme);
    await writeFile(path.join(cardsDir, `${card.id}-${theme.name}.svg`), await k.svg(card.alt));
  }
}

// ---------- README and preview ----------

const byId = Object.fromEntries(CARDS.map((c) => [c.id, c]));
const item = (id, width) => ({ ...byId[id], width });
const rows = [
  [item('header', 100)],
  [item('about', 100)],
  [item('stack', 100)],
  [item('stats', 49), item('languages', 49)],
  [item('streak', 100)],
  [item('projects', 100)],
];
for (let i = 0; i < projects.length; ) {
  const id = `project-${slugify(projects[i].name)}`;
  if (projectWidth(i) === 1280) { rows.push([item(id, 100)]); i++; }
  else { rows.push([item(id, 49), item(`project-${slugify(projects[i + 1].name)}`, 49)]); i += 2; }
}
rows.push(config.links.map((l) => item(`link-${slugify(l.label)}`, 32)));
rows.push([item('footer', 100)]);

const picture = (it, prefix) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="${prefix}${it.id}-dark.svg"><img alt="${esc(it.alt)}" src="${prefix}${it.id}-light.svg" width="${it.width}%"></picture>`;
  return it.href ? `<a href="${esc(it.href)}">${img}</a>` : img;
};
const readme = [
  '<!-- Generated by profile/render.mjs from profile/config.json. Edit the config, not this file. -->',
  '',
  ...rows.flatMap((row) => [`<p align="center">\n${row.map((it) => picture(it, 'profile/cards/')).join('\n')}\n</p>`, '']),
];
await writeFile(path.join(root, 'README.md'), readme.join('\n'));

const column = (theme, bg, fg) => `<section style="background:${bg};color:${fg}">
<h2>${theme}</h2>
${rows.map((row) => `<p>\n${row.map((it) => {
    const img = `<img alt="${esc(it.alt)}" src="cards/${it.id}-${theme}.svg" style="width:${it.width}%">`;
    return it.href ? `<a href="${esc(it.href)}">${img}</a>` : img;
  }).join('\n')}\n</p>`).join('\n')}
</section>`;
await writeFile(path.join(here, 'preview.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Profile cards preview</title>
<style>
  body { margin: 0; padding: 24px; background: #e9e4e0; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; }
  section { width: 830px; box-sizing: content-box; padding: 24px; border-radius: 6px; }
  h2 { margin: 0 0 16px; font-size: 14px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; opacity: .6; }
  p { text-align: center; margin: 0 0 16px; }
  img { max-width: 100%; vertical-align: middle; }
</style>
</head>
<body>
<main>
${column('light', '#ffffff', '#1f2328')}
${column('dark', '#0d1117', '#e6edf3')}
</main>
</body>
</html>
`);

console.log(`render: wrote ${CARDS.length * 2} cards to profile/cards/ and README.md${SAMPLE ? ' using SAMPLE data (no profile/data/github.json)' : ''}.`);

// ---------- sample data (only when nothing was fetched) ----------

function sampleData() {
  const rand = rng(`sample:${config.username}`);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const days = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const weekday = d.getUTCDay() % 6 !== 0;
    const count = rand() < (weekday ? 0.72 : 0.3) ? 1 + Math.floor(rand() ** 2 * 14) : 0;
    days.push({ date: d.toISOString().slice(0, 10), count, level: count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 9 ? 3 : 4 });
  }
  return {
    sample: true,
    stats: { commits: 640, pullRequests: 42, issues: 9, stars: 18, repos: 12, followers: 30 },
    languages: [
      { name: 'Python', size: 620000 },
      { name: 'Jupyter Notebook', size: 210000 },
      { name: 'TypeScript', size: 90000 },
      { name: 'HTML', size: 40000 },
      { name: 'Dockerfile', size: 22000 },
      { name: 'Shell', size: 18000 },
    ],
    calendar: { total: days.reduce((s, d) => s + d.count, 0), days },
  };
}
