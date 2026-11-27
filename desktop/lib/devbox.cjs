'use strict';
// The developer's drop box: a Supabase project of the developer's own (desktop/devbox.sql, docs/desktop-app.md).
// The app may only ADD rows there; it cannot read, change or delete anything.
const configured = (box) => !!(box && /^https:\/\//.test(box.url || '') && box.key);

async function send(box, item, fetchImpl = fetch) {
  const headers = { apikey: box.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' };
  if (String(box.key).startsWith('eyJ')) headers.Authorization = 'Bearer ' + box.key;
  const r = await fetchImpl(`${box.url}/rest/v1/${item.table}`,
    { method: 'POST', headers, body: JSON.stringify(item.row), signal: AbortSignal.timeout(60000) });
  if (r.ok || r.status === 409) return true; // 409: this archive copy is already in the drop box
  // refused for good (too big, not allowed): set aside so it can't hold up the rest; busy or down: try again later
  return r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429 ? 'rejected' : false;
}

module.exports = { configured, send };
