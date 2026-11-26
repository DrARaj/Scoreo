'use strict';
// The app's settings file (<home>/settings.json). The online host password is stored only encrypted by Windows
// for this Windows user (Electron safeStorage), never in plain text; `box` = { encrypt, decrypt }.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const DEFAULTS = {
  siteUrl: '', supabaseUrl: '', supabaseKey: '', // the online site (college Netlify) and its database (Supabase)
  passEnc: '', passOk: true,                     // encrypted host password; false once the online site refused it
  sendToDeveloper: true,                         // usage reports and archive copies to the developer (see Setup)
  projectorDisplay: null,                        // display id chosen for the big screen
  installId: '',                                 // random, tells the developer's reports apart per laptop
  sentArchives: [],                              // archive copies already queued for the developer
};

function load(dir) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')); } catch {}
  s = { ...DEFAULTS, ...s };
  if (!s.installId) s.installId = crypto.randomUUID();
  return s;
}

function save(dir, s) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'settings.json'), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, f); // complete or not at all
}

const setPassword = (s, pass, box) => ({ ...s, passEnc: pass ? box.encrypt(pass) : '', passOk: true });
function getPassword(s, box) { try { return s.passEnc ? box.decrypt(s.passEnc) : ''; } catch { return ''; } }
// What the start screen may see: never the password, encrypted or not.
const publicView = (s) => { const { passEnc, sentArchives, ...rest } = s; return { ...rest, hasPassword: !!passEnc }; };

module.exports = { DEFAULTS, load, save, setPassword, getPassword, publicView };
