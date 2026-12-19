// Loopback-only preview. The exchange state here lasts until the process stops.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import worker from './exchange-worker.mjs';

const origin = 'http://127.0.0.1:58461';
const mime = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.png':'image/png', '.woff2':'font/woff2', '.svg':'image/svg+xml', '.txt':'text/plain'};
const objects = new Map();
const BUCKET = {
  async get(key) {
    const saved = objects.get(key);
    if (saved) return { etag: saved.etag, json: async () => JSON.parse(saved.text) };
    return null;
  },
  async put(key, text, { onlyIf }) {
    const old = objects.get(key);
    if (onlyIf.etagMatches && onlyIf.etagMatches !== old?.etag) return null;
    if (onlyIf.etagDoesNotMatch === '*' && old) return null;
    const saved = { text, etag: randomUUID() };
    objects.set(key, saved);
    return saved;
  }
};

createServer(async (req, res) => {
  const reply = (code, type, content) => res.writeHead(code, {
    'content-type': type, 'cache-control':'no-store', 'x-content-type-options':'nosniff'
  }).end(content);
  try {
    if (req.headers.host !== '127.0.0.1:58461') return reply(403, 'text/plain', 'Use ' + origin);
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return reply(400, 'text/plain', 'Invalid URL');
    if (url.pathname === '/api/exchange' && req.method === 'POST') {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 155000) return reply(413, 'application/json', '{"error":"Listing too large."}');
        chunks.push(chunk);
      }
      const response = await worker.fetch(new Request(url, {
        method: 'POST', headers: req.headers, body: Buffer.concat(chunks)
      }), { BUCKET });
      return reply(response.status, 'application/json', await response.text());
    }
    if (url.pathname === '/api/status') {
      return reply(200, 'application/json', JSON.stringify({
        live:false, remaining:0, reason:'Live scanning is not configured for this local preview.'
      }));
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const type = mime[extname(file)];
    if (!['GET','HEAD'].includes(req.method) || !type ||
        !/^(index\.html|style\.css|app\.js|assets\/(fonts\/)?[a-zA-Z0-9_-]+\.\w+)$/.test(file)) {
      return reply(404, 'text/plain', 'Not found');
    }
    return reply(200, type, await readFile(new URL('./web/' + file, import.meta.url)));
  } catch {
    return reply(404, 'text/plain', 'Not found');
  }
}).listen(58461, '127.0.0.1', () => console.log('ReWear is ready at ' + origin));
