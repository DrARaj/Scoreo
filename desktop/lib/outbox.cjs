'use strict';
// Reports and archive copies for the developer wait here as files until they are delivered, so nothing is lost while
// the internet is down. At most MAX files are kept (the oldest go first), so a drop box that is never set up can't
// fill the disk.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const MAX = 1000;
const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []);

function enqueue(dir, item) {
  fs.mkdirSync(dir, { recursive: true });
  const name = `${String(Date.now()).padStart(15, '0')}-${crypto.randomBytes(4).toString('hex')}.json`;
  fs.writeFileSync(path.join(dir, name + '.tmp'), JSON.stringify(item));
  fs.renameSync(path.join(dir, name + '.tmp'), path.join(dir, name));
  const all = list(dir);
  for (const old of all.slice(0, Math.max(0, all.length - MAX))) fs.rmSync(path.join(dir, old), { force: true });
}

// send(item) resolves true when delivered (or already there). Stops at the first failure; tried again later.
async function flush(dir, send) {
  let sent = 0;
  for (const f of list(dir)) {
    const p = path.join(dir, f);
    let item;
    try { item = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { fs.rmSync(p, { force: true }); continue; } // unreadable
    if (!(await send(item).catch(() => false))) break;
    fs.rmSync(p, { force: true });
    sent++;
  }
  return sent;
}

module.exports = { enqueue, flush, list };
