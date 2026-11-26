'use strict';
// Calls to the online database (Supabase), made the same way as the website's pages (app/src/lib/api.js).
async function rpc(cfg, fn, args = {}, fetchImpl = fetch, ms = 8000) {
  const headers = { apikey: cfg.supabaseKey, 'Content-Type': 'application/json' };
  if (String(cfg.supabaseKey).startsWith('eyJ')) headers.Authorization = 'Bearer ' + cfg.supabaseKey; // legacy anon keys
  const res = await fetchImpl(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`,
    { method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(ms) });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error((body && body.message) || `Server error ${res.status}`);
    e.status = res.status; e.code = body && body.code;
    throw e;
  }
  return body;
}

// { result: 'ok' | 'wrong' | 'unreachable', reason }
async function checkPassword(cfg, pass, fetchImpl) {
  try { await rpc(cfg, 'admin_get', { _pass: pass }, fetchImpl); return { result: 'ok' }; }
  catch (e) { return /wrong host password/.test(e.message) ? { result: 'wrong' } : { result: 'unreachable', reason: e.message }; }
}

// The online database's version. A database set up before versions existed has no get_version: it counts as 1.
async function onlineSchemaVersion(cfg, fetchImpl) {
  try { return (await rpc(cfg, 'get_version', {}, fetchImpl)).schema; }
  catch (e) { if (e.status === 404 || e.code === 'PGRST202') return 1; throw e; }
}

module.exports = { rpc, checkPassword, onlineSchemaVersion };
