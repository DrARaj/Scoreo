'use strict';
// Small pure helpers for the desktop app (tested in test/lib.test.cjs).
const path = require('node:path');

// Where the app keeps its working files: next to the portable exe, else the user's local app-data folder.
function homeDir(env) {
  if (env.PP_HOME) return env.PP_HOME; // tests
  if (env.PORTABLE_EXECUTABLE_DIR) return path.join(env.PORTABLE_EXECUTABLE_DIR, 'Pitch Poll data');
  return path.join(env.LOCALAPPDATA || path.join(env.USERPROFILE || '.', 'AppData', 'Local'), 'Pitch Poll');
}

// The database version this app carries: the number in public.get_version() in its copy of supabase/schema.sql.
function schemaVersion(schemaText) {
  const m = /'schema',\s*(\d+)/.exec(schemaText || '');
  return m ? +m[1] : null;
}

// 'same' | 'online-newer' (install the latest app) | 'online-older' (update the online database) | 'unknown'
function compareVersions(app, online) {
  if (online == null || app == null) return 'unknown';
  if (online === app) return 'same';
  return online > app ? 'online-newer' : 'online-older';
}

// The projector: the display chosen earlier if it is still connected, else any display that is not the main one,
// else the main one (the big screen then opens as an ordinary window).
function pickProjector(displays, primaryId, preferredId) {
  return displays.find((d) => d.id === preferredId) || displays.find((d) => d.id !== primaryId)
    || displays.find((d) => d.id === primaryId) || displays[0];
}

const trimUrl = (u) => String(u || '').trim().replace(/\/+$/, '');
const isWebUrl = (u) => /^https?:\/\/[^\s/]+/.test(String(u || ''));

// The host page's address for the host's phone ("Control from your phone"):
// online event → the website; on this laptop → its internet address when there is one (the laptop server sends any
// other device asking for the host page there, so the password never crosses the wifi unencrypted), else the wifi address.
function phoneHostLink(event, siteUrl, server) {
  if (!event) return null;
  if (event.kind === 'online' && !event.onLaptop) return siteUrl ? { url: siteUrl + '/host.html', where: 'online' } : null;
  if (!server || server.starting) return null;
  if (server.publicUrl) return { url: server.publicUrl + '/host.html', where: 'internet' };
  if (server.lanIp) return { url: 'http://' + server.lanIp + ':' + server.port + '/host.html', where: 'wifi' };
  return null;
}

module.exports = { homeDir, schemaVersion, compareVersions, pickProjector, trimUrl, isWebUrl, phoneHostLink };
