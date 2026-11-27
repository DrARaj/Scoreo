'use strict';
// The app's settings file (<home>/settings.json). The host password is never saved: the app asks for it each time
// an online event starts and keeps it in memory only (main.cjs).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const DEFAULTS = {
  siteUrl: '', supabaseUrl: '', supabaseKey: '', // the online site and its database; empty = the built-in ones
  sendToDeveloper: true,                         // usage reports and archive copies to the developer (see Setup)
  projectorDisplay: null,                        // display id chosen for the big screen
  installId: '',                                 // random, tells the developer's reports apart per laptop
  sentArchives: [],                              // archive copies already queued for the developer
};

// builtIn: the addresses this app was built with (main.cjs), used for any online setting left empty
function load(dir, builtIn = {}) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')); } catch {}
  s = { ...DEFAULTS, ...s };
  for (const k of ['siteUrl', 'supabaseUrl', 'supabaseKey']) if (!s[k] && builtIn[k]) s[k] = builtIn[k];
  delete s.passEnc; delete s.passOk; // versions before 1.0.2 saved the host password: dropped on the next save
  if (!s.installId) s.installId = crypto.randomUUID();
  return s;
}

function save(dir, s) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'settings.json'), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, f); // complete or not at all
}

// What the start screen may see.
const publicView = (s) => { const { sentArchives, ...rest } = s; return rest; };

module.exports = { DEFAULTS, load, save, publicView };
