// Local stand-in for Supabase: serves the built site (dist/) and answers POST /rest/v1/rpc/<fn> from an
// in-memory Postgres (PGlite) running supabase/schema.sql. For testing and rehearsal only.
//   npm run dev [-- port]      → http://localhost:8787   (host password: change-me)
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const port = +(process.argv[2] || 8787);
// The laptop's wifi address: phones must use this, 'localhost' on a phone means the phone itself.
const lanIp = (() => {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')).map((a) => ({ name, ip: a.address })));
  return (all.find((a) => /wi-?fi|wlan/i.test(a.name)) || all[0] || {}).ip;
})();
const webDir = fileURLToPath(new URL('../dist/', import.meta.url)); // run `npm run build` first
const db = new PGlite();
await db.exec('create role anon nologin; create role authenticated nologin;');
await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.hdr': 'application/octet-stream' };
let queue = Promise.resolve(); // PGlite is single-connection: run calls one at a time

function rpc(fn, args) {
  if (!/^[a-z_]+$/.test(fn)) return Promise.reject(new Error('bad function'));
  const keys = Object.keys(args).filter((k) => /^_[a-z_]+$/.test(k));
  const sql = `select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as v`;
  const vals = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const run = async () => {
    await db.exec('set role anon');
    try { return (await db.query(sql, vals)).rows[0].v; } finally { await db.exec('reset role'); }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m && req.method === 'POST') {
    let body = '';
    for await (const c of req) body += c;
    try {
      const v = await rpc(m[1], body ? JSON.parse(body) : {});
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: e.message }));
    }
    return;
  }
  // pages opened as localhost are sent to the wifi address so the projector QR works on phones
  if (lanIp && req.method === 'GET' && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '') && /(\/|\.html)$/.test(url.pathname)) {
    res.writeHead(302, { Location: `http://${lanIp}:${port}${url.pathname}${url.search}` });
    return res.end();
  }
  if (url.pathname === '/config.js') {
    return res.writeHead(200, { 'Content-Type': 'text/javascript' })
      .end(`window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local-dev'};`);
  }
  const file = normalize(join(webDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(normalize(webDir)) || !existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
}).listen(port, '0.0.0.0', () => {
  console.log(`Pitch Poll dev server (host password: change-me)`);
  console.log(lanIp ? `  phones on the same wifi: http://${lanIp}:${port}/   projector: http://${lanIp}:${port}/screen.html`
                    : `  no network found: only http://localhost:${port} works`);
});
