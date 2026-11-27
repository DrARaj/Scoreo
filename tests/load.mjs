// Simulates N phones (default 400) polling and voting at once, then checks every vote was counted.
// Creates a team called "Load test" and opens voting for it. Afterwards, in the host panel:
// "Start new event" (type RESET to archive and clear votes), then delete the "Load test" team.
// Prerequisite: jury_weight < 100 (at default 100, cast_vote rejects audience votes as jury-only).
//   node tests/load.mjs <SUPABASE_URL> <KEY> <HOST_PASSWORD> [phones=400] [seconds=60]
const [url, key, pass, phonesArg, secsArg] = process.argv.slice(2);
if (!url || !key || !pass) { console.log('usage: node tests/load.mjs <url> <key> <host-password> [phones] [seconds]'); process.exit(1); }
const PHONES = +(phonesArg || 400), SECS = +(secsArg || 60);

const headers = { apikey: key, 'Content-Type': 'application/json' };
if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
const lat = { get_state: [], cast_vote: [] };
const errors = {};
async function rpc(fn, args) {
  const t0 = performance.now();
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const body = await res.json().catch(() => null);
  if (lat[fn]) lat[fn].push(performance.now() - t0);
  if (!res.ok) { const m = `${fn}: ${res.status} ${(body && body.message) || ''}`; errors[m] = (errors[m] || 0) + 1; throw new Error(m); }
  return body;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : 0; };

const team = await rpc('admin_save_team', { _pass: pass, _id: null, _name: 'Load test', _pitch: 'delete me after the test', _position: 999 });
await rpc('admin_open_voting', { _pass: pass, _team: team, _seconds: SECS + 30 });
console.log(`voting open for team ${team}; starting ${PHONES} phones for ${SECS}s…`);

let voted = 0;
const end = Date.now() + SECS * 1000;
async function phone(i) {
  const device = crypto.randomUUID();
  await sleep(Math.random() * 3000); // people scan the QR at slightly different times
  let mine = false;
  const voteAt = Date.now() + Math.random() * 10000; // everyone votes within ~10 s of the host saying "vote now"
  while (Date.now() < end) {
    try {
      const s = await rpc('get_state', { _device: device });
      if (!mine && s.team && s.team.open && Date.now() >= voteAt) {
        const r = await rpc('cast_vote', { _team: s.team.id, _device: device, _score: i % 11 });
        mine = true; if (r === 'ok') voted++;
      }
    } catch (e) { /* counted in errors */ }
    await sleep(2500 + Math.random() * 1500); // same cadence as the real page
  }
}
const t0 = Date.now();
await Promise.all(Array.from({ length: PHONES }, (_, i) => phone(i)));
const secs = (Date.now() - t0) / 1000;
const reqs = lat.get_state.length + lat.cast_vote.length;
await rpc('admin_close_now', { _pass: pass });
const final = await rpc('get_state', {});

console.log(`\nrequests: ${reqs} in ${Math.round(secs)}s (~${Math.round(reqs / secs)}/s)`);
for (const [fn, a] of Object.entries(lat)) console.log(`${fn.padEnd(10)} n=${a.length}  p50=${pct(a, .5)}ms  p95=${pct(a, .95)}ms  max=${pct(a, 1)}ms`);
console.log(`votes accepted: ${voted}/${PHONES}; server counted: ${final.team && final.team.votes}`);
console.log('errors:', Object.keys(errors).length ? errors : 'none');
const ok = voted === PHONES && final.team && final.team.votes === PHONES && !Object.keys(errors).length;
console.log(ok ? 'LOAD TEST PASSED' : 'LOAD TEST FAILED');
process.exit(ok ? 0 : 1);
