// Serves the local preview page: node profile/serve.mjs  ->  http://localhost:4173/
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4173;
const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const rel = url.pathname === '/' ? 'preview.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(here, rel);
  if (!file.startsWith(here + path.sep) || !types[path.extname(file)]) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)], 'Cache-Control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
})
  .on('error', (e) => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.log(`Port ${port} is already in use: the preview is probably already running at http://localhost:${port}/`);
    console.log(`To use another port: PORT=4174 npm run preview`);
  })
  .listen(port, '127.0.0.1', () => console.log(`Preview: http://localhost:${port}/`));
