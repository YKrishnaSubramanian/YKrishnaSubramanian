// Checks every card in profile/cards/ against GitHub's rules for README images.
// Usage: node profile/check.mjs [--png <dir>]   (--png also writes a PNG of each card's resting state)
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const pngDir = process.argv.includes('--png') ? process.argv[process.argv.indexOf('--png') + 1] : null;
if (pngDir) await mkdir(pngDir, { recursive: true });

const problems = [];
const files = (await readdir(path.join(here, 'cards'))).filter((f) => f.endsWith('.svg')).sort();

for (const f of files) {
  const svg = await readFile(path.join(here, 'cards', f), 'utf8');
  const fail = (msg) => problems.push(`${f}: ${msg}`);
  if (!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')) fail('does not start with an <svg> root');
  if (!/<title[^>]*>[^<]+<\/title>/.test(svg)) fail('has no <title>');
  if (/<script/i.test(svg)) fail('contains <script>');
  if (/\son[a-z]+\s*=/i.test(svg)) fail('contains an event handler attribute');
  if (/<foreignObject|<image\b|<a\b/i.test(svg)) fail('contains foreignObject, image or a link');
  if (/(?:href|src)\s*=\s*"(?!#)/i.test(svg)) fail('references an outside file');
  if (/url\((?!#|data:)/i.test(svg)) fail('loads an outside url()');
  if (/:hover/.test(svg)) fail('uses :hover');
  if (!/@font-face\{font-family:'JBM'/.test(svg)) fail('has no embedded font');
  if (!/prefers-reduced-motion/.test(svg)) fail('has no reduced-motion rule');
  if (svg.length > 1_000_000) fail(`is large (${svg.length} bytes)`);
  try {
    // librsvg parses with libxml2, so malformed XML throws here.
    const img = sharp(Buffer.from(svg));
    const meta = await img.metadata();
    const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/);
    if (meta.width !== +w || meta.height !== +h) fail(`renders at ${meta.width}x${meta.height}, expected ${w}x${h}`);
    if (pngDir) await writeFile(path.join(pngDir, f.replace(/\.svg$/, '.png')), await img.png().toBuffer());
  } catch (e) {
    fail(`is not valid SVG: ${e.message}`);
  }
}

// README: every card exists and every image has alt text.
const readme = await readFile(path.join(root, 'README.md'), 'utf8');
for (const m of readme.matchAll(/(?:src|srcset)="([^"]+)"/g)) {
  if (!files.includes(path.basename(m[1]))) problems.push(`README.md: missing card ${m[1]}`);
}
for (const m of readme.matchAll(/<img\b[^>]*>/g)) if (!/alt="[^"]+"/.test(m[0])) problems.push(`README.md: image without alt text: ${m[0]}`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`check: ${files.length} SVG cards are valid and follow the README rules.`);
