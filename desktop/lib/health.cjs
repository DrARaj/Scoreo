'use strict';
// Health check (start screen): each line { name, ok: true | false | null (not checked), detail }.
const { rpc, checkPassword, onlineSchemaVersion } = require('./online.cjs');
const { compareVersions } = require('./util.cjs');

async function runHealth(cfg, pass, appSchema, fetchImpl = fetch) {
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok, detail });
  if (!cfg.siteUrl || !cfg.supabaseUrl || !cfg.supabaseKey) {
    add('Online settings filled in', false, 'Fill in the website address, the database address and its key under Setup.');
    return out;
  }
  try {
    const r = await fetchImpl(cfg.siteUrl + '/host.html', { signal: AbortSignal.timeout(8000) });
    add('Website is live', r.ok, r.ok ? cfg.siteUrl : `answered ${r.status}`);
  } catch (e) { add('Website is live', false, `not reachable (${e.message})`); }

  try { await rpc(cfg, 'get_state', {}, fetchImpl); add('Database is reachable', true, cfg.supabaseUrl); }
  catch (e) { add('Database is reachable', false, e.message); return out; }

  try {
    const v = await onlineSchemaVersion(cfg, fetchImpl), c = compareVersions(appSchema, v);
    add('App and online database are the same version', c === 'same', c === 'same' ? `version ${v}`
      : c === 'online-newer' ? `online database ${v}, this app ${appSchema}: install the latest app before the event`
        : `online database ${v}, this app ${appSchema}: update the online database (re-run supabase/schema.sql) before the event`);
  } catch (e) { add('App and online database are the same version', false, e.message); }

  const d = await checkPassword(cfg, 'change-me', fetchImpl);
  add('Host password changed from change-me', d.result === 'unreachable' ? false : d.result === 'wrong',
    d.result === 'ok' ? 'still change-me: change it on the host page, "New event and archives"' : d.result === 'wrong' ? 'yes' : d.reason);

  if (!pass) add('Laptop backup can connect', null, 'no saved password yet (asked when you start an online event)');
  else {
    const p = await checkPassword(cfg, pass, fetchImpl);
    add('Laptop backup can connect', p.result === 'ok', p.result === 'ok' ? 'the saved host password works'
      : p.result === 'wrong' ? 'the saved password was refused: save the current one under Setup' : p.reason);
  }
  return out;
}

module.exports = { runHealth };
