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

module.exports = { homeDir, schemaVersion, compareVersions, pickProjector, trimUrl, isWebUrl };
