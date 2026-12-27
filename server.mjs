#!/usr/bin/env node
// Local Fanqie chapter-content API for Legado book sources.
//
// Legado calls:
//   GET http://<host>:5000/fanqie/api/content?item_id=<itemId>&book_id=<bookId>
// and reads $.data.content, matching the response shape of the old
// wanhoo.duckdns.org API so the book source's ruleContent needs no change.
//
// Data comes from openfanqie, which talks to the official Fanqie App API with
// an anonymous device and decrypts chapter content locally.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FanqieClient } from 'openfanqie';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = 'true';
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const HOST = args.host || process.env.FQ_HOST || '0.0.0.0';
const PORT = Number(args.port || process.env.FQ_PORT || 5000);
const TOKEN = args.token || process.env.FQ_TOKEN || '';
const PROFILE_PATH = path.resolve(
  __dirname,
  args.profile || process.env.FQ_PROFILE || 'data/device.json',
);

fs.mkdirSync(path.dirname(PROFILE_PATH), { recursive: true });

const client = new FanqieClient({ profilePath: PROFILE_PATH });

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 300;
const cache = new Map();
const inflight = new Map();

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function checkToken(req, url) {
  if (!TOKEN) return true;
  const queryToken = url.searchParams.get('token') || '';
  const auth = req.headers['authorization'] || '';
  return queryToken === TOKEN || auth === `Bearer ${TOKEN}`;
}

async function getChapter(bookId, itemId) {
  const key = `${bookId}:${itemId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.payload;
  if (inflight.has(key)) return inflight.get(key);

  const task = (async () => {
    const chapter = await client.chapter(bookId, itemId);
    const paragraphs = String(chapter.text || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('\n');
    const payload = {
      content: paragraphs,
      title: chapter.title || '',
      item_id: itemId,
      book_id: bookId,
    };
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, { at: Date.now(), payload });
    return payload;
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

async function readJsonBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      });
      res.end();
      return;
    }

    if (url.pathname === '/health') {
      sendJson(res, 200, { code: 0, status: 'ok', time: new Date().toISOString() });
      return;
    }

    if (url.pathname === '/fanqie/api/content' || url.pathname === '/api/content') {
      if (req.method !== 'GET' && req.method !== 'POST') {
        sendJson(res, 405, { code: 405, msg: 'method not allowed' });
        return;
      }
      if (!checkToken(req, url)) {
        sendJson(res, 401, { code: 401, msg: 'token required' });
        return;
      }

      let params = Object.fromEntries(url.searchParams);
      if (req.method === 'POST') {
        params = { ...(await readJsonBody(req)), ...params };
      }

      const bookId = String(params.book_id || params.bookId || '').trim();
      const itemId = String(params.item_id || params.itemId || '').trim();
      if (!/^\d{1,24}$/.test(bookId) || !/^\d{1,24}$/.test(itemId)) {
        sendJson(res, 400, {
          code: 400,
          msg: 'book_id / item_id must be numeric',
          data: { content: '', title: '', book_id: bookId, item_id: itemId },
        });
        return;
      }

      try {
        const data = await getChapter(bookId, itemId);
        sendJson(res, 200, { code: 0, msg: 'success', data });
      } catch (err) {
        console.error(`[fanqie] chapter failed item_id=${itemId}: ${err && err.message ? err.message : err}`);
        sendJson(res, 502, {
          code: -1,
          msg: String((err && err.message) || err),
          data: { content: '', title: '', book_id: bookId, item_id: itemId },
        });
      }
      return;
    }

    sendJson(res, 404, {
      code: 404,
      msg: 'not found',
      hint: 'GET /fanqie/api/content?item_id=<itemId>&book_id=<bookId>',
    });
  } catch (err) {
    console.error(`[fanqie] server error: ${err && err.stack ? err.stack : err}`);
    try {
      sendJson(res, 500, { code: -1, msg: String((err && err.message) || err) });
    } catch {
      // response already started or closed
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[fanqie] listening on http://${HOST}:${PORT}`);
  console.log(`[fanqie] content API: http://127.0.0.1:${PORT}/fanqie/api/content?item_id=<itemId>&book_id=<bookId>`);
  console.log(`[fanqie] health: http://127.0.0.1:${PORT}/health`);
  console.log(`[fanqie] device profile: ${PROFILE_PATH}`);
  if (TOKEN) console.log('[fanqie] token required via ?token=... or Authorization: Bearer <token>');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
