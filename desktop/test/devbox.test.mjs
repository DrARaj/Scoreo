// The developer's drop box rules (desktop/devbox.sql) in an in-memory Postgres: the app's key may only add rows.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec('create role anon nologin; create role authenticated nologin;');
const sql = readFileSync(new URL('../devbox.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // safe to re-run
async function asAnon(q, params) {
  await db.exec('set role anon');
  try { return await db.query(q, params); } finally { await db.exec('reset role'); }
}
const id = '6f1c2a40-0d3e-4b8e-9a77-1f2e3d4c5b6a';
const report = (kind, detail = '{}') => asAnon('insert into public.pp_reports (install_id, app_version, kind, at, detail) values ($1, $2, $3, now(), $4)', [id, '1.0.0', kind, detail]);
const archive = (key, payload = '{"standings":[]}') => asAnon('insert into public.pp_archives (install_id, app_version, source, archive_key, payload) values ($1, $2, $3, $4, $5)', [id, '1.0.0', 'https://d.supabase.co', key, payload]);

test('the app key can add reports and archive copies', async () => {
  await report('app_start');
  await archive('online/1/t');
  assert.equal((await db.query('select count(*)::int n from public.pp_reports')).rows[0].n, 1);
  assert.equal((await db.query('select count(*)::int n from public.pp_archives')).rows[0].n, 1);
});

test('but cannot read, change or delete anything', async () => {
  await assert.rejects(asAnon('select * from public.pp_reports'), /permission denied/);
  await assert.rejects(asAnon('select * from public.pp_archives'), /permission denied/);
  await assert.rejects(asAnon("update public.pp_reports set kind = 'error'"), /permission denied/);
  await assert.rejects(asAnon('delete from public.pp_archives'), /permission denied/);
  await db.exec('set role authenticated');
  try { await assert.rejects(db.query('insert into public.pp_reports (install_id, app_version, kind, at) values ($1, $2, $3, now())', [id, '1', 'app_start']), /permission denied/); }
  finally { await db.exec('reset role'); }
});

test('bad or oversized rows are refused; the same archive is stored once', async () => {
  await assert.rejects(report('anything'), /violates check constraint/);
  await assert.rejects(report('error', JSON.stringify({ x: 'y'.repeat(20001) })), /violates check constraint/);
  await assert.rejects(archive('online/1/t'), /duplicate key/);
});
