// Fills desktop/bundle with what the app carries, all from this repository: the built website (npm run build),
// the laptop server (local/server.mjs) and the database schema (supabase/schema.sql). Run by npm start / dist / e2e.
import { cpSync, rmSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const desk = fileURLToPath(new URL('..', import.meta.url));
const root = join(desk, '..');
const bundle = join(desk, 'bundle');
execSync('npm run build', { cwd: root, stdio: 'inherit' });
rmSync(bundle, { recursive: true, force: true });
mkdirSync(join(bundle, 'local'), { recursive: true });
mkdirSync(join(bundle, 'supabase'), { recursive: true });
cpSync(join(root, 'dist'), join(bundle, 'dist'), { recursive: true });
copyFileSync(join(root, 'local', 'server.mjs'), join(bundle, 'local', 'server.mjs'));
copyFileSync(join(root, 'supabase', 'schema.sql'), join(bundle, 'supabase', 'schema.sql'));
let commit = '';
try { commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch {}
const { version } = JSON.parse(readFileSync(join(desk, 'package.json'), 'utf8'));
writeFileSync(join(bundle, 'version.json'), JSON.stringify({ version, commit, staged: new Date().toISOString() }, null, 2));
console.log('bundle ready: website, laptop server and schema (commit ' + commit + ')');
