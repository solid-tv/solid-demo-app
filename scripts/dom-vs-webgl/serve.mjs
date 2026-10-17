// Serves a built app directory and a caching proxy for TMDB, all from one
// origin, for the DOM vs WebGL A/B.
//   /tmdb/<path>  -> https://api.themoviedb.org/3/<path>  (Authorization forwarded)
//   /img/<path>   -> http://image.tmdb.org/t/p/<path>
//   anything else -> a file from <dir>
// Proxied responses are cached on disk in <cache dir>, keyed by URL, and
// replayed from there afterwards: every run sees the same rows and posters,
// one LAN hop away. Everything is sent `Cache-Control: no-store`, so each run
// fetches the app and its images again instead of reading the TV's cache.
// Usage: node serve.mjs <dir> <cache dir> [port=8100]
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [dirArg, cacheArg, portArg] = process.argv.slice(2);
if (cacheArg === undefined) throw new Error('usage: node serve.mjs <dir> <cache dir> [port]');
const DIR = path.resolve(dirArg);
const CACHE = path.resolve(cacheArg);
const PORT = Number(portArg || 8100);
fs.mkdirSync(CACHE, { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ktx': 'application/octet-stream',
  '.pvr': 'application/octet-stream',
};
const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

function fetchUpstream(url, headers) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https:') ? https : http;
    const req = mod.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(fetchUpstream(new URL(res.headers.location, url).toString(), headers));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode, type: res.headers['content-type'] || 'application/octet-stream', body: Buffer.concat(chunks) }),
      );
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('upstream timeout')));
  });
}

const inflight = new Map();
async function cached(upstream, headers) {
  const key = crypto.createHash('sha1').update(upstream).digest('hex');
  const bodyFile = path.join(CACHE, key + '.bin');
  const metaFile = path.join(CACHE, key + '.json');
  if (fs.existsSync(metaFile)) {
    return { ...JSON.parse(fs.readFileSync(metaFile, 'utf8')), body: fs.readFileSync(bodyFile), hit: true };
  }
  if (!inflight.has(key)) {
    inflight.set(
      key,
      fetchUpstream(upstream, headers)
        .then((r) => {
          if (r.status === 200) {
            fs.writeFileSync(bodyFile, r.body);
            fs.writeFileSync(metaFile, JSON.stringify({ url: upstream, status: r.status, type: r.type }));
          }
          return r;
        })
        .finally(() => inflight.delete(key)),
    );
  }
  return { ...(await inflight.get(key)), hit: false };
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...BASE_HEADERS,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      });
      res.end();
      return;
    }
    let upstream = null;
    let headers = {};
    if (u.pathname.startsWith('/tmdb/')) {
      upstream = 'https://api.themoviedb.org/3/' + u.pathname.slice(6) + u.search;
      if (req.headers.authorization) headers = { Authorization: req.headers.authorization, Accept: 'application/json' };
    } else if (u.pathname.startsWith('/img/')) {
      upstream = 'http://image.tmdb.org/t/p/' + u.pathname.slice(5);
    }
    if (upstream !== null) {
      const r = await cached(upstream, headers);
      res.writeHead(r.status, { ...BASE_HEADERS, 'Content-Type': r.type, 'X-Cache': r.hit ? 'hit' : 'miss' });
      res.end(r.body);
      return;
    }
    let file = path.join(DIR, decodeURIComponent(u.pathname));
    if (!file.startsWith(DIR)) throw new Error('outside root');
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404, BASE_HEADERS);
      res.end('not found');
      return;
    }
    res.writeHead(200, { ...BASE_HEADERS, 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(502, BASE_HEADERS);
    res.end(String(e));
  }
});

server.listen(PORT, '0.0.0.0', () => console.log(`serving ${DIR} on 0.0.0.0:${PORT}, proxy cache ${CACHE}`));
