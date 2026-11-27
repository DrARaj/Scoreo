'use strict';
// Start screen of the desktop app. Talks to the app only through window.pp (preload.cjs).
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); for (const k of [].concat(kids)) e.append(k); return e; };
let st = null;

// ---------- tabs ----------
for (const b of document.querySelectorAll('nav button')) b.onclick = () => {
  for (const x of document.querySelectorAll('nav button')) x.classList.toggle('on', x === b);
  for (const t of ['event', 'health', 'setup']) $('#tab-' + t).hidden = t !== b.dataset.tab;
};

function note(text, kind = 'warn') { $('#notes').append(el('div', { className: 'status ' + kind, textContent: text })); }
const clearNotes = () => { $('#notes').textContent = ''; };
async function call(name, ...args) {
  const r = await window.pp.call(name, ...args);
  if (r && r.error) { note(r.error, 'bad'); }
  return r;
}

// ---------- state ----------
async function refresh() {
  st = await window.pp.call('state');
  $('#ver').textContent = 'version ' + st.version + (st.portable ? ' (portable)' : '');
  const s = st.settings;
  for (const k of ['siteUrl', 'supabaseUrl', 'supabaseKey']) $('#online [name=' + k + ']').value = s[k] || '';
  const sel = $('#display'); sel.textContent = '';
  sel.append(el('option', { value: '', textContent: 'Automatic (the projector if one is connected)' }));
  for (const d of st.displays) sel.append(el('option', { value: d.id, textContent: d.label }));
  sel.value = s.projectorDisplay == null ? '' : String(s.projectorDisplay);
  $('#archive-dir').textContent = st.archiveDir;
  $('#to-dev').checked = s.sendToDeveloper;
  $('#dev-state').textContent = !s.sendToDeveloper ? 'Switched off: nothing is sent.'
    : (st.devboxConfigured ? '' : 'The developer has not set up the drop box in this version yet: reports wait on this laptop. ')
      + (st.pending ? st.pending + ' item(s) waiting to be sent.' : 'Nothing waiting.');
  $('#log').textContent = (st.log || []).join('\n');
  showEvent(st.event, null);
}

// ---------- event ----------
function showEvent(ev, server) {
  $('#idle').hidden = !!ev;
  $('#running').hidden = !ev;
  if (!ev) return;
  const online = ev.kind === 'online';
  $('#run-title').textContent = online ? (ev.onLaptop ? 'Online event, now running on this laptop' : 'Online event running') : 'Offline event running';
  $('#run-sub').textContent = online && !ev.onLaptop ? st.settings.siteUrl : 'On this laptop' + (server && server.lanIp ? ': http://' + server.lanIp + ':' + server.port + '/' : '');
  $('#switch').hidden = !online || ev.onLaptop;
  const box = $('#status');
  if (!server) { box.className = 'status'; box.textContent = 'Starting…'; return; }
  if (server.starting) { box.className = 'status warn'; box.textContent = 'The laptop server is starting…'; return; }
  const parts = [];
  let kind = 'ok';
  if (online) {
    const ago = server.copiedAt ? Math.round((Date.now() - server.copiedAt) / 1000) : null;
    if (server.tookOverAt) { parts.push('This laptop has taken over: it no longer copies the online site, so nothing done here is overwritten.'); kind = 'warn'; }
    else if (server.downSince) { parts.push('The online site is not answering. This laptop holds its copy as of ' + new Date(server.copiedAt).toLocaleTimeString() + '. If it stays down, press "Switch to this laptop".'); kind = 'bad'; }
    else if (server.mirroring) parts.push('Backup: copied ' + (ago == null ? '…' : ago + ' s ago') + '.');
    else { parts.push('Backup: connecting to the online site…'); kind = 'warn'; }
  } else parts.push('Running on this laptop.');
  if (server.publicUrl) parts.push('Internet address: ' + server.publicUrl);
  if (server.sessionFolder) parts.push('Saved to: ' + server.sessionFolder);
  box.className = 'status ' + kind;
  box.textContent = parts.join('  ·  ');
}
window.pp.on('status', (v) => { if (st) { st.event = v.event; showEvent(v.event, v.server); updatePhone(v.event, v.server); } });

// "Control from your phone": asked again only when the address could have changed
let phoneKey = null;
async function updatePhone(ev, server) {
  const key = JSON.stringify([ev && ev.kind, ev && ev.onLaptop, server && server.publicUrl, server && server.lanIp, !!(server && server.starting)]);
  if (key === phoneKey) return;
  phoneKey = key;
  const link = ev ? await window.pp.call('phone-link') : null;
  $('#phone').hidden = !link;
  if (!link) return;
  $('#phone-qr').innerHTML = link.svg; // drawn by the app (qrcode-generator), not page content
  $('#phone-url').textContent = link.url;
  $('#phone-note').textContent = link.where === 'online' ? 'The online website: works from any network.'
    : link.where === 'internet' ? "This laptop's internet address: works from any network. It changes if the laptop restarts."
      : "This laptop's wifi address: your phone must be on the same wifi. An internet address appears here when there is one.";
}
window.pp.on('log', (lines) => { const p = $('#log'); p.textContent = lines.join('\n'); p.scrollTop = p.scrollHeight; });
window.pp.on('notice', (t) => note(t, 'bad'));
window.pp.on('ask-password', async (t) => { const p = await askPassword(t); if (p) startOnline(p); });

function askPassword(text) {
  return new Promise((done) => {
    const d = $('#ask');
    $('#ask-text').textContent = text; $('#ask-pass').value = '';
    d.onclose = () => done(d.returnValue === 'ok' ? $('#ask-pass').value : null);
    d.showModal();
  });
}
async function startOnline(pass) {
  clearNotes();
  $('#go-online').disabled = true;
  let r = await call('start-online', pass);
  while (r && r.needPassword) {
    const p = await askPassword(r.needPassword);
    if (!p) break;
    r = await call('start-online', p);
  }
  $('#go-online').disabled = false;
  for (const n of (r && r.notes) || []) note(n, 'warn');
  refresh();
}
async function startOffline(mode) {
  clearNotes();
  for (const b of ['#go-fresh', '#go-resume']) $(b).disabled = true;
  note('Starting the laptop server (the first start on a laptop can take a minute)…', 'warn');
  const r = await call('start-offline', mode);
  clearNotes();
  if (r && r.error) note(r.error, 'bad');
  for (const b of ['#go-fresh', '#go-resume']) $(b).disabled = false;
  refresh();
}
$('#go-online').onclick = () => startOnline();
$('#go-fresh').onclick = () => startOffline('fresh');
$('#go-resume').onclick = () => startOffline('resume');
$('#show').onclick = () => call('show-windows');
$('#switch').onclick = async () => {
  if (!confirm('Switch the Host and Big Screen windows to this laptop?\n\nDo this only if the online site is down. Phones and judges then need this laptop\'s address: the big screen shows its QR code.')) return;
  await call('switch-to-laptop'); refresh();
};
$('#stop').onclick = async () => {
  if (!confirm('Stop the event? Every vote is saved; the session goes to the archive folder.')) return;
  clearNotes(); await call('stop-event'); refresh();
};

// ---------- health ----------
const mark = (ok) => el('b', { className: ok === true ? 'y' : ok === false ? 'n' : 'q', textContent: ok === true ? '✓' : ok === false ? '✗' : '–' });
$('#run-health').onclick = async () => {
  const ul = $('#health'); ul.textContent = ''; ul.append(el('li', { textContent: 'Checking…' }));
  const list = await window.pp.call('health');
  ul.textContent = '';
  for (const r of list) ul.append(el('li', {}, [mark(r.ok), el('strong', { textContent: r.name }), el('span', { className: 'muted', textContent: '  ' + (r.detail || '') })]));
};

// ---------- setup ----------
$('#online').onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const r = await call('save-settings', { siteUrl: f.get('siteUrl'), supabaseUrl: f.get('supabaseUrl'), supabaseKey: f.get('supabaseKey') });
  if (r && r.ok) { clearNotes(); note('Online settings saved.', 'ok'); refresh(); }
};
// ---------- updates ----------
function showUpdate(u) {
  const has = !!(u && u.newer);
  $('#update-bar').hidden = !has;
  $('#upd-install').hidden = !has;
  if (has) $('#update-text').textContent = 'Pitch Poll ' + u.version + ' is available (you have ' + st.version + ').';
  $('#upd-state').textContent = has ? 'Version ' + u.version + ' is available.' : 'You have the newest version (' + st.version + ').';
}
async function installUpdate() {
  if (!confirm('Download and install the new version?\n\nPitch Poll closes and the installer opens. Your settings and archives stay.')) return;
  clearNotes(); note('Downloading the update (about 130 MB)…', 'warn');
  const r = await call('install-update');
  if (r && r.opened) { clearNotes(); note('The download page opened in your browser: download the new version there.', 'ok'); }
}
window.pp.on('update', showUpdate);
$('#upd-check').onclick = async () => {
  $('#upd-state').textContent = 'Checking…';
  const u = await window.pp.call('check-update').catch(() => null);
  if (u && !u.error) showUpdate(u); else $('#upd-state').textContent = 'Could not check for updates (no internet?).';
};
$('#upd-install').onclick = installUpdate;
$('#update-go').onclick = installUpdate;
$('#display').onchange = (e) => call('save-settings', { projectorDisplay: e.target.value === '' ? null : e.target.value });
$('#open-archive').onclick = () => call('open-archive-folder');
$('#to-dev').onchange = async (e) => { await call('save-settings', { sendToDeveloper: e.target.checked }); refresh(); };
$('#send-now').onclick = async () => { const r = await call('send-now'); refresh(); if (r && !r.error) { clearNotes(); note(r.sent + ' sent, ' + r.pending + ' waiting.', r.pending ? 'warn' : 'ok'); } };

// ---------- handover guide (docs/desktop-app.md has the same steps) ----------
const STEPS = [
  { t: 'College accounts', p: ['Create a Supabase account and a Netlify account with the college\'s official email (best: a shared departmental address that does not belong to one person). Turn on two-factor login on both.'],
    links: [['Supabase sign-up', 'https://supabase.com/dashboard/sign-up'], ['Netlify sign-up', 'https://app.netlify.com/signup']] },
  { t: 'Supabase: move the database', p: [
      'College account: create an organisation (free plan) and invite the developer\'s Supabase account to it (Organisation → Team).',
      'Developer: open the project → Project settings → General → Transfer project, and choose the college organisation. You must own the current organisation and be a member of the college one. The address and keys stay the same, so the website, this app and the GitHub schema update keep working.'],
    links: [['Supabase organisations', 'https://supabase.com/dashboard/organizations'], ['How project transfer works', 'https://supabase.com/docs/guides/platform/project-transfer']], check: 'db' },
  { t: 'Netlify: move the website', p: [
      'College account: create a team and invite the developer\'s Netlify account to it.',
      'Developer: open the site → Project configuration → General → Transfer project, and choose the college team.',
      'Then on the site\'s Deploys page, push a small change to GitHub and confirm it deploys. If it does not, relink the repository (Project configuration → Build & deploy → Link repository); the developer authorises GitHub, as the code stays on the developer\'s GitHub.'],
    links: [['Netlify', 'https://app.netlify.com'], ['How site transfer works', 'https://docs.netlify.com/manage/projects/transfer-project/']], check: 'site' },
  { t: 'GitHub schema update', p: ['The GitHub Action "Supabase schema" uses the repository secret SUPABASE_DB_URL. The transfer does not change it. If the college ever resets the database password, update that secret (GitHub → Settings → Secrets and variables → Actions).'], check: 'version' },
  { t: 'Developer access', p: ['Keep the developer\'s accounts as members of the college Supabase organisation and Netlify team (Developer role is enough), for support. This app also sends reports and archive copies to the developer (see "Reports to the developer" above).'] },
  { t: 'Host password and final check', p: ['Change the host password on the host page ("New event and archives"), then run the Health check. The app never saves the password: it asks for it each time an online event starts.'], check: 'password' },
];
const ol = $('#steps');
for (const s of STEPS) {
  const li = el('li', {}, [el('strong', { textContent: s.t })]);
  for (const p of s.p) li.append(el('p', { textContent: p }));
  const row = el('div', { className: 'row' });
  for (const [label, url] of s.links || []) { const a = el('a', { href: '#', textContent: label }); a.onclick = (e) => { e.preventDefault(); call('open-link', url); }; row.append(a); }
  if (s.check) {
    const out = el('span', { className: 'check muted' });
    const b = el('button', { className: 'btn ghost', type: 'button', textContent: 'Check' });
    b.onclick = async () => { out.textContent = 'Checking…'; const r = await window.pp.call('check-step', s.check); out.textContent = ''; out.append(mark(r.ok), r.name + ': ' + (r.detail || '')); };
    row.append(b, out);
  }
  li.append(row); ol.append(li);
}

refresh().then(() => $('#upd-check').onclick());
