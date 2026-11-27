'use strict';
// App updates (Setup → App updates, and a check at start): the newest release on the public download page.
// The installer is downloaded, checked against the SHA-256 that GitHub lists for it, and only then run.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');

const REPO = 'DrARaj/pitch-poll-app';
const PAGE = 'https://github.com/' + REPO + '/releases/latest';

// is version a newer than b? ("1.0.10" > "1.0.9")
function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// { version, newer, page, asset: { name, url, sha256 } | null }; the portable copy gets the portable file
async function latest(current, portable, fetchImpl = fetch) {
  const r = await fetchImpl('https://api.github.com/repos/' + REPO + '/releases/latest',
    { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'pitch-poll-app' }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('the download page answered ' + r.status);
  const j = await r.json();
  const version = String(j.tag_name || '').replace(/^v/, '');
  const want = portable ? /^PitchPoll-portable-[\d.]+\.exe$/ : /^PitchPoll-Setup-[\d.]+\.exe$/;
  const a = (j.assets || []).find((x) => want.test(x.name));
  const sha256 = a && /^sha256:[0-9a-f]{64}$/.test(a.digest || '') ? a.digest.slice(7) : '';
  return { version, newer: newer(version, current), page: j.html_url || PAGE,
    asset: a && sha256 ? { name: a.name, url: a.browser_download_url, sha256 } : null };
}

// downloads the file into dir; refuses it unless its SHA-256 matches the release
async function download(asset, dir, fetchImpl = fetch) {
  const r = await fetchImpl(asset.url, { signal: AbortSignal.timeout(15 * 60 * 1000) });
  if (!r.ok) throw new Error('the download failed (' + r.status + ')');
  const buf = Buffer.from(await r.arrayBuffer());
  if (crypto.createHash('sha256').update(buf).digest('hex') !== asset.sha256)
    throw new Error('the downloaded file does not match the release (checksum differs). Nothing was installed.');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, path.basename(asset.name));
  fs.writeFileSync(f, buf);
  return f;
}

module.exports = { newer, latest, download, PAGE };
