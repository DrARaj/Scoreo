'use strict';
// Archive copies for the developer. Each archive is queued once; `sent` holds the keys already queued.
const fs = require('node:fs'), path = require('node:path');
const { rpc } = require('./online.cjs');

// Laptop events: the session folders in Documents\\Pitch Poll Archive (snapshot.json, written by local/server.mjs).
// The key carries the file's time, so a session that was resumed later is sent again with its new votes.
// `busy`: the folder of the session that is running now (still changing: sent after the event).
function laptopArchives(archiveDir, sent, busy) {
  if (!fs.existsSync(archiveDir)) return [];
  const out = [];
  for (const d of fs.readdirSync(archiveDir)) {
    const file = path.join(archiveDir, d, 'snapshot.json');
    if (!fs.existsSync(file) || (busy && path.resolve(archiveDir, d) === path.resolve(busy))) continue;
    const key = `laptop/${d}@${Math.round(fs.statSync(file).mtimeMs)}`;
    if (sent.includes(key)) continue;
    try { out.push({ key, payload: JSON.parse(fs.readFileSync(file, 'utf8')) }); } catch {}
  }
  return out;
}

// Online events: the archives in the online database (host password needed). Archives can never change there.
async function onlineArchives(cfg, pass, sent, fetchImpl) {
  const out = [];
  for (const a of await rpc(cfg, 'admin_list_archives', { _pass: pass }, fetchImpl)) {
    const key = `online/${a.id}/${a.at}`;
    if (sent.includes(key)) continue;
    out.push({ key, payload: await rpc(cfg, 'admin_get_archive', { _pass: pass, _id: a.id }, fetchImpl, 30000) });
  }
  return out;
}

module.exports = { laptopArchives, onlineArchives };
