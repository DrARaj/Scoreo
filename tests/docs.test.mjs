// Automated 4-tier E2E documentation & codebase-contract verification suite.
// Uses ONLY Node.js built-in modules. Supports PP_DOCS_ROOT override and --test-name-pattern "Tier N".
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { execFileSync, execSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';

const CODE_ROOT = resolve(import.meta.dirname, '..');

function getDocsRoot() {
  return process.env.PP_DOCS_ROOT ? resolve(process.env.PP_DOCS_ROOT) : CODE_ROOT;
}

function resolveCodePath(relPath) {
  if (process.env.PP_DOCS_ROOT) {
    const candidate = join(getDocsRoot(), relPath);
    if (existsSync(candidate)) return candidate;
  }
  return join(CODE_ROOT, relPath);
}

function readCodeFile(relPath) {
  const full = resolveCodePath(relPath);
  assert.ok(existsSync(full), `Missing codebase source file: ${relPath} (looked at ${full})`);
  return readFileSync(full, 'utf8');
}

function readDocFile(relPath) {
  const full = join(getDocsRoot(), relPath);
  assert.ok(existsSync(full), `Missing required documentation file: ${relPath} (looked at ${full})`);
  const text = readFileSync(full, 'utf8').replace(/\r\n/g, '\n'); // Windows checkouts (core.autocrlf) give CRLF
  assert.ok(text.trim().length > 0, `Documentation file is empty: ${relPath}`);
  return text;
}

function listMarkdownFiles(dirRel = '') {
  const root = getDocsRoot();
  const startDir = dirRel ? join(root, dirRel) : root;
  if (!existsSync(startDir)) return [];
  const skipDirs = new Set(['node_modules', '.git', 'dist', '.agents', 'local-data', 'pitch-poll-round2-site']);
  const results = [];
  function walk(absDir) {
    for (const entry of readdirSync(absDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name) || entry.name.startsWith('target')) continue;
        walk(join(absDir, entry.name));
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        results.push(relative(root, join(absDir, entry.name)).replace(/\\/g, '/'));
      }
    }
  }
  walk(startDir);
  return results.sort();
}

// ---------- Dynamic Ground-Truth Extractors ----------

function extractPublicRpcs(schemaSql) {
  const fnRe = /create\s+or\s+replace\s+function\s+public\.([a-z0-9_]+)\s*\(([\s\S]*?)\)\s*returns\s+([^\s\n]+)/gi;
  const rpcs = [];
  let m;
  while ((m = fnRe.exec(schemaSql)) !== null) {
    rpcs.push({ name: m[1], params: m[2].replace(/\s+/g, ' ').trim(), returns: m[3] });
  }
  const grantMatch = /grant\s+execute\s+on\s+function\s+([\s\S]*?)\s+to\s+anon\s*;/i.exec(schemaSql);
  const granted = [];
  if (grantMatch) {
    const gRe = /public\.([a-z0-9_]+)\s*\(/gi;
    let gm;
    while ((gm = gRe.exec(grantMatch[1])) !== null) granted.push(gm[1]);
  }
  return { rpcs, granted };
}

function extractServerSpec(serverJs) {
  const flags = new Set();
  for (const m of serverJs.matchAll(/\b(?:opt|flag)\(\s*'([^']+)'/g)) flags.add(m[1]);
  for (const m of serverJs.matchAll(/args\.includes\(\s*'--([^']+)'/g)) flags.add(m[1]);
  if (/mode\s*=[\s\S]{0,80}'fresh'/.test(serverJs)) flags.add('fresh');

  const envVars = new Set();
  for (const m of serverJs.matchAll(/process\.env\.([A-Z0-9_]+)/g)) envVars.add(m[1]);

  const routes = [];
  if (/\/\\\/\^\\\/rest\\\/v1\\\/rpc/.test(serverJs) || /\/rest\/v1\/rpc\//.test(serverJs)) routes.push('/rest/v1/rpc/');
  if (/url\.pathname\s*===\s*'\/host\.html'/.test(serverJs)) routes.push('/host.html');
  if (/url\.pathname\s*===\s*'\/public-url'/.test(serverJs)) routes.push('/public-url');
  if (/url\.pathname\s*===\s*'\/config\.js'/.test(serverJs)) routes.push('/config.js');
  if (/url\.pathname\s*===\s*'\/'\s*\?\s*'index\.html'/.test(serverJs)) routes.push('/');

  const exportsFiles = ['snapshot.json', 'standings.csv', 'audience-votes.csv', 'jury-scores.csv', 'host-log.csv']
    .filter((f) => serverJs.includes(`'${f}'`));

  return {
    flags: [...flags],
    envVars: [...envVars],
    routes,
    hasDatabaseTarGz: serverJs.includes('database.tar.gz'),
    exportsFiles,
  };
}

function extractVitePages(viteConfigJs) {
  const pages = [];
  for (const m of viteConfigJs.matchAll(/page\(\s*'([^']+\.html)'\s*\)/g)) {
    pages.push(m[1]);
  }
  const outMatch = /outDir:\s*'([^']+)'/.exec(viteConfigJs);
  const outDir = outMatch ? outMatch[1].replace(/^\.\.\//, '') : 'dist';
  return { pages, outDir };
}

function extractSoundMoments(showSoundJs) {
  const blockMatch = /export\s+const\s+MOMENTS\s*=\s*\[([\s\S]*?)\];/.exec(showSoundJs);
  assert.ok(blockMatch, 'Could not find MOMENTS array in app/src/lib/showSound.js');
  const moments = [];
  for (const m of blockMatch[1].matchAll(/\[\s*'([a-zA-Z0-9_]+)'\s*,/g)) {
    moments.push(m[1]);
  }
  const picksMatch = /export\s+const\s+DEFAULT_PICKS\s*=\s*\{([\s\S]*?)\};/.exec(showSoundJs);
  const pickKeys = picksMatch ? [...picksMatch[1].matchAll(/\b([a-zA-Z0-9_]+)\s*:/g)].map((m) => m[1]) : [];
  return { moments, pickKeys };
}

function checkLibJsDoc(libDir) {
  assert.ok(existsSync(libDir), `Missing lib directory: ${libDir}`);
  const files = readdirSync(libDir).filter((f) => f.endsWith('.js')).sort();
  assert.ok(files.length > 0, `No .js files found in ${libDir}`);
  const missing = [];
  const checked = [];

  for (const file of files) {
    const src = readFileSync(join(libDir, file), 'utf8');
    const lines = src.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/);
      if (!m) continue;
      const fnName = m[1];
      checked.push(`${file}:${fnName}`);

      let j = i - 1;
      while (j >= 0 && lines[j].trim() === '') j--;
      if (j < 0 || !lines[j].trim().endsWith('*/')) {
        missing.push(`${file}:${i + 1} (${fnName}) — missing JSDoc block ending with */`);
        continue;
      }
      // Single-line JSDoc: /** ... */
      const endTrim = lines[j].trim();
      if (endTrim.startsWith('/**')) {
        const inner = endTrim.slice(3, -2).trim();
        if (!inner) missing.push(`${file}:${i + 1} (${fnName}) — empty JSDoc block`);
        continue;
      }
      if (endTrim.startsWith('/*')) {
        missing.push(`${file}:${i + 1} (${fnName}) — uses /* instead of /** JSDoc`);
        continue;
      }
      // Multi-line: walk backwards to /**
      let k = j - 1;
      let foundStart = false;
      const bodyLines = [endTrim.slice(0, -2)];
      while (k >= 0) {
        const t = lines[k].trim();
        if (t.startsWith('/**')) {
          foundStart = true;
          bodyLines.push(t.slice(3));
          break;
        }
        if (t.startsWith('/*') || t.includes('*/')) break;
        bodyLines.push(t.replace(/^\*\s?/, ''));
        k--;
      }
      if (!foundStart) {
        missing.push(`${file}:${i + 1} (${fnName}) — comment block does not start with /**`);
      } else if (bodyLines.join('').replace(/[\s*]/g, '').length === 0) {
        missing.push(`${file}:${i + 1} (${fnName}) — empty JSDoc block`);
      }
    }
  }
  return { checked, missing };
}

function extractEnvAndSecretsFromCodebase() {
  const found = new Set();
  const dirs = ['local', 'app/src', '.github/workflows'];
  const scanFile = (absPath) => {
    const txt = readFileSync(absPath, 'utf8');
    for (const m of txt.matchAll(/process\.env\.([A-Z0-9_]+)/g)) found.add(m[1]);
    for (const m of txt.matchAll(/\$\{\{\s*secrets\.([A-Z0-9_]+)\s*\}\}/g)) found.add(m[1]);
  };
  for (const rel of dirs) {
    const abs = resolveCodePath(rel);
    if (!existsSync(abs)) continue;
    const walk = (d) => {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (/\.(mjs|js|jsx|yml|yaml)$/.test(entry.name)) scanFile(p);
      }
    };
    walk(abs);
  }
  return [...found].sort();
}

// ---------- Markdown Parsing & Context-Aware Helpers ----------

function stripInlineCode(line) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let ticks = 0;
      while (i + ticks < line.length && line[i + ticks] === '`') ticks++;
      const closeIdx = line.indexOf('`'.repeat(ticks), i + ticks);
      if (closeIdx !== -1) {
        out += ' ';
        i = closeIdx + ticks;
        continue;
      }
    }
    out += line[i++];
  }
  return out;
}

function stripMarkdownCode(md, { keepInline = false } = {}) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!fenceChar) {
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        out.push('');
        continue;
      }
      out.push(keepInline ? line : stripInlineCode(line));
    } else {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(trimmed)) {
        fenceChar = null;
        fenceLen = 0;
      }
      out.push('');
    }
  }
  return out.join('\n');
}

function extractMarkdownLinks(md) {
  const clean = stripMarkdownCode(md);
  const lines = clean.split(/\r?\n/);
  const links = [];
  const re = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (let i = 0; i < lines.length; i++) {
    let m;
    while ((m = re.exec(lines[i])) !== null) {
      links.push({ target: m[1], line: i + 1 });
    }
  }
  return links;
}

function extractHeadingSlugs(md) {
  const clean = stripMarkdownCode(md, { keepInline: true });
  const counts = new Map();
  const slugs = new Set();
  for (const rawLine of clean.split(/\r?\n/)) {
    const m = rawLine.match(/^#{1,6}\s+(.+?)(?:\s+#+\s*)?$/);
    if (!m) continue;
    let text = m[1]
      .replace(/<[^>]+>/g, '')
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/(\*\*|__|\*)(.*?)\1/g, '$2')
      .trim()
      .toLowerCase();
    // Remove punctuation not in Unicode letters/numbers, underscore, space, hyphen; keep space->hyphen without collapsing
    text = text.replace(/[^\p{L}\p{N}_ -]/gu, '').replace(/ /g, '-');
    if (!text) continue;
    const prev = counts.get(text) ?? 0;
    const slug = prev === 0 ? text : `${text}-${prev}`;
    counts.set(text, prev + 1);
    slugs.add(slug);
  }
  return slugs;
}

function splitTargetAndAnchor(rawTarget) {
  if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(rawTarget)) return null;
  const hashIdx = rawTarget.indexOf('#');
  const beforeHash = hashIdx === -1 ? rawTarget : rawTarget.slice(0, hashIdx);
  const anchor = hashIdx === -1 ? '' : rawTarget.slice(hashIdx + 1);
  const filePart = beforeHash.split('?')[0];
  return { filePart, anchor };
}

function verifyLinksInFiles(relFiles) {
  const root = getDocsRoot();
  const broken = [];
  for (const rel of relFiles) {
    const abs = join(root, rel);
    assert.ok(existsSync(abs), `Missing markdown file: ${rel}`);
    const content = readFileSync(abs, 'utf8');
    const dir = dirname(abs);
    for (const { target, line } of extractMarkdownLinks(content)) {
      const parsed = splitTargetAndAnchor(target);
      if (!parsed) continue;
      if (!parsed.filePart) continue; // same-file #anchor checked in anchor test
      const resolved = normalize(resolve(dir, decodeURIComponent(parsed.filePart)));
      const relToRoot = relative(root, resolved);
      if (relToRoot.startsWith('..') && !existsSync(resolved)) {
        broken.push(`${rel}:${line} -> ${target} (escapes root)`);
      } else if (!existsSync(resolved)) {
        // If PP_DOCS_ROOT is a doc-only synthetic fixture referencing code/asset paths like app/ or tests/, check CODE_ROOT fallback
        const codeFallback = normalize(resolve(join(CODE_ROOT, dirname(rel)), decodeURIComponent(parsed.filePart)));
        if (!(process.env.PP_DOCS_ROOT && existsSync(codeFallback))) {
          broken.push(`${rel}:${line} -> ${target}`);
        }
      }
    }
  }
  return broken;
}

function scanStubMarkers(md, { isTodos = false } = {}) {
  const clean = stripMarkdownCode(md);
  const lines = clean.split(/\r?\n/);
  const hits = [];
  const alwaysForbidden = [
    /\bTBD\b/,
    /\bFIXME\b/,
    /\bXXX\b/,
    /\[placeholder\]/i,
    /<placeholder>/i,
    /\bto be written\b/i,
    /\bcoming soon\b/i,
  ];
  const nonTodoOnly = [
    /\bTODO:/i,
    /^\s*-\s*\[\s*\]\s*TODO\b/i,
    /<!--\s*TODO\b/i,
  ];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const re of alwaysForbidden) {
      if (re.test(line)) hits.push({ line: i + 1, match: line.trim(), rule: re.source });
    }
    if (!isTodos) {
      for (const re of nonTodoOnly) {
        if (re.test(line)) hits.push({ line: i + 1, match: line.trim(), rule: re.source });
      }
    }
  }
  return hits;
}

function isHistoricalRound1Context(line, prevLine = '', nextLine = '') {
  const windowText = `${prevLine} ${line} ${nextLine}`;
  return /\b(?:round\s*1|master|previously|was\s+75|used\s+to|historical|replaced|changed\s+from|before\s+round\s*2|override|example)\b/i.test(windowText);
}

function hasNegationContext(line) {
  return /\b(?:no|not|never|instead\s+of|without|replaced|removed|hidden|does\s+not|doesn't|do\s+not|don't|decoy)\b/i.test(line);
}

function bfsDocsFromReadme(maxDepth = 2) {
  const root = getDocsRoot();
  const start = 'README.md';
  assert.ok(existsSync(join(root, start)), 'Missing README.md for BFS traversal');
  const dist = new Map([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const curr = queue.shift();
    const d = dist.get(curr);
    if (d >= maxDepth || !curr.endsWith('.md')) continue;
    const abs = join(root, curr);
    if (!existsSync(abs)) continue;
    const content = readFileSync(abs, 'utf8');
    const dir = dirname(abs);
    for (const { target } of extractMarkdownLinks(content)) {
      const parsed = splitTargetAndAnchor(target);
      if (!parsed || !parsed.filePart) continue;
      const resolved = normalize(resolve(dir, decodeURIComponent(parsed.filePart)));
      if (!existsSync(resolved)) continue;
      const nextRel = relative(root, resolved).replace(/\\/g, '/');
      if (!dist.has(nextRel)) {
        dist.set(nextRel, d + 1);
        queue.push(nextRel);
      }
    }
  }
  return dist;
}

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

async function withLiveServer(fn) {
  const port = await getFreePort();
  const child = spawn(process.execPath, ['local/server.mjs', '--memory', '--no-browser', '--no-tunnel', '--port', String(port)], {
    cwd: CODE_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += d.toString(); });
  child.stderr.on('data', (d) => { logs += d.toString(); });

  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`local/server.mjs exited early (${child.exitCode}):\n${logs}`);
      }
      try {
        const res = await fetch(`${baseUrl}/config.js`, { signal: AbortSignal.timeout(1000) });
        if (res.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(ready, `local/server.mjs did not respond on ${baseUrl}/config.js within 20s.\nLogs:\n${logs}`);
    return await fn(baseUrl, port, logs);
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await new Promise((resolveExit) => {
        const t = setTimeout(() => {
          try { child.kill('SIGKILL'); } catch {}
          resolveExit();
        }, 3000);
        child.once('exit', () => { clearTimeout(t); resolveExit(); });
      });
    }
  }
}

const ADR_FILES = [
  'docs/decisions/ADR-001-dual-mode-postgres-rpc-architecture.md',
  'docs/decisions/ADR-002-adaptive-http-polling-over-realtime-websockets.md',
  'docs/decisions/ADR-003-in-memory-pglite-snapshots-and-wal-journal.md',
  'docs/decisions/ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md',
  'docs/decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md',
  'docs/decisions/ADR-006-split-bundle-webgl-projector-and-decoy-voting-bar.md',
  'docs/decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md',
];

// =====================================================================
// TIER 1: FEATURE COVERAGE (41 tests)
// =====================================================================
describe('Tier 1: Feature Coverage', () => {
  // --- F1 Canonical Inventory (6 tests) ---
  test('Tier 1 [F1]: all 9 root governance & config files exist and are non-empty', () => {
    const files = ['README.md', 'ARCHITECTURE.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'TODOS.md', 'CLAUDE.md', 'NOTICE.md', 'LICENSE', '.env.example'];
    for (const f of files) readDocFile(f);
  });

  test('Tier 1 [F1]: all 7 existing docs/*.md files exist and are non-empty', () => {
    const files = ['docs/online-setup.md', 'docs/event-day.md', 'docs/round-2.md', 'docs/reference.md', 'docs/how-it-works.md', 'docs/design.md', 'docs/deferred-design-items.md'];
    for (const f of files) readDocFile(f);
  });

  test('Tier 1 [F1]: all 4 new Diataxis/API docs exist and are non-empty', () => {
    const files = [
      'docs/reference-api.md',
      'docs/tutorials/first-local-event.md',
      'docs/tutorials/local-dev-walkthrough.md',
      'docs/howto-customize-sound-and-branding.md',
    ];
    for (const f of files) readDocFile(f);
  });

  test('Tier 1 [F1]: docs/decisions/README.md and ADR-001..ADR-007 exist and are non-empty', () => {
    readDocFile('docs/decisions/README.md');
    for (const f of ADR_FILES) readDocFile(f);
  });

  test('Tier 1 [F1]: exported functions in app/src/lib/*.js have JSDoc blocks', () => {
    const libDir = resolveCodePath('app/src/lib');
    const { checked, missing } = checkLibJsDoc(libDir);
    assert.ok(checked.length >= 29, `Expected >= 29 exported functions in app/src/lib/*.js, found ${checked.length}`);
    assert.deepEqual(missing, [], `Functions missing JSDoc:\n${missing.join('\n')}`);
  });

  test('Tier 1 [F1]: app/src/lib/sounds.js documents the BELLS gotcha inline', () => {
    const soundsJs = readCodeFile('app/src/lib/sounds.js');
    const lines = soundsJs.split(/\r?\n/);
    const bellsIdx = lines.findIndex((l) => /BELLS\s*\[/.test(l));
    assert.ok(bellsIdx !== -1, 'Could not locate BELLS reference in app/src/lib/sounds.js');
    const windowLines = lines.slice(Math.max(0, bellsIdx - 12), Math.min(lines.length, bellsIdx + 5)).join('\n');
    assert.match(windowLines, /(?:\/\/|\/\*|\*).*?(?:BELLS|undefined|ReferenceError|gotcha|known\s+(?:bug|defect)|fallback)/i,
      'app/src/lib/sounds.js must include an inline/JSDoc gotcha comment explaining the undefined BELLS reference');
  });

  // --- F2 PostgreSQL RPC Surface (5 tests) ---
  test('Tier 1 [F2]: supabase/schema.sql defines exactly 31 public.* RPCs', () => {
    const sql = readCodeFile('supabase/schema.sql');
    const { rpcs, granted } = extractPublicRpcs(sql);
    // 25 until 2026-11-26; + get_branding, admin_set_branding, admin_save_logo, admin_delete_logo, admin_order_logos, get_version
    assert.equal(rpcs.length, 31, `Expected 31 public.* RPCs, found ${rpcs.length}`);
    assert.deepEqual([...new Set(rpcs.map((r) => r.name))].sort(), [...new Set(granted)].sort(),
      'public.* RPC definitions must match GRANT EXECUTE ... TO anon 1:1');
  });

  test('Tier 1 [F2]: docs/reference-api.md documents all 31 public.* RPCs parsed live from schema.sql', () => {
    const sql = readCodeFile('supabase/schema.sql');
    const { rpcs } = extractPublicRpcs(sql);
    const refApi = readDocFile('docs/reference-api.md');
    const missing = rpcs.map((r) => r.name).filter((name) => !new RegExp(`\\b${name}\\b`).test(refApi));
    assert.deepEqual(missing, [], `docs/reference-api.md is missing RPCs: ${missing.join(', ')}`);
  });

  test('Tier 1 [F2]: docs/reference-api.md documents schema isolation (app vs public, anon vs authenticated) and append-only triggers', () => {
    const refApi = readDocFile('docs/reference-api.md');
    assert.match(refApi, /\bapp\b/i);
    assert.match(refApi, /\bpublic\b/i);
    assert.match(refApi, /\banon\b/i);
    assert.match(refApi, /\bauthenticated\b/i);
    assert.match(refApi, /SECURITY DEFINER/i);
    assert.match(refApi, /append-only|forbid_change|forbid_archive_change/i);
  });

  test('Tier 1 [F2]: CONTRIBUTING.md and CLAUDE.md document pg_safeupdate WHERE-clause requirement and idempotent DDL rules', () => {
    const contrib = readDocFile('CONTRIBUTING.md');
    const claude = readDocFile('CLAUDE.md');
    for (const [name, txt] of [['CONTRIBUTING.md', contrib], ['CLAUDE.md', claude]]) {
      assert.match(txt, /pg_safeupdate|WHERE\s+clause|where\s+true/i, `${name} must document pg_safeupdate / explicit WHERE rule`);
      assert.match(txt, /idempoten|if not exists|create or replace/i, `${name} must document idempotent DDL rules`);
    }
  });

  test('Tier 1 [F2]: docs/design.md and docs/how-it-works.md accurately describe admin_reset_all / new_session archive-then-wipe', () => {
    const design = readDocFile('docs/design.md');
    const how = readDocFile('docs/how-it-works.md');
    assert.match(design, /admin_reset_all|new_session/i);
    assert.match(design, /archiv/i, 'docs/design.md must explain archiving happens before clearing votes/scores');
    assert.match(how, /archiv/i, 'docs/how-it-works.md must explain archiving happens before clearing votes/scores');
  });

  // --- F3 Local Server CLI, Routes, Env & Launchers (5 tests) ---
  test('Tier 1 [F3]: docs/reference-api.md documents all 13 CLI flags parsed from local/server.mjs', () => {
    const serverJs = readCodeFile('local/server.mjs');
    const spec = extractServerSpec(serverJs);
    // 12 until 2026-11-26; + --home (the desktop app's writable working folder)
    assert.equal(spec.flags.length, 13, `Expected 13 CLI flags in local/server.mjs, found ${spec.flags.length}: ${spec.flags.join(', ')}`);
    const refApi = readDocFile('docs/reference-api.md');
    const missing = spec.flags.filter((f) => !refApi.includes(`--${f}`));
    assert.deepEqual(missing, [], `docs/reference-api.md missing CLI flags: ${missing.map((f) => '--' + f).join(', ')}`);
  });

  test('Tier 1 [F3]: docs/reference.md documents all CLI options including --data and --archive defaults', () => {
    const serverJs = readCodeFile('local/server.mjs');
    const spec = extractServerSpec(serverJs);
    const ref = readDocFile('docs/reference.md');
    const missing = spec.flags.filter((f) => !ref.includes(`--${f}`));
    assert.deepEqual(missing, [], `docs/reference.md missing CLI flags: ${missing.map((f) => '--' + f).join(', ')}`);
    assert.match(ref, /local-data[\/\\]snapshots/, 'docs/reference.md must document --data default (local-data/snapshots)');
    assert.match(ref, /Pitch Poll Archive/, 'docs/reference.md must document --archive default (Documents/Pitch Poll Archive)');
  });

  test('Tier 1 [F3]: docs/reference-api.md documents all local/server.mjs HTTP routes (/rest/v1/rpc/, /host.html, /public-url, /config.js, static dist/)', () => {
    const serverJs = readCodeFile('local/server.mjs');
    const spec = extractServerSpec(serverJs);
    const refApi = readDocFile('docs/reference-api.md');
    for (const route of spec.routes) {
      assert.ok(refApi.includes(route), `docs/reference-api.md must document HTTP route ${route}`);
    }
    assert.match(refApi, /dist\//i);
    assert.match(refApi, /8787/);
  });

  test('Tier 1 [F3]: .env.example documents PP_HOST_PASS and SUPABASE_DB_URL', () => {
    const envEx = readDocFile('.env.example');
    assert.match(envEx, /\bPP_HOST_PASS\b/);
    assert.match(envEx, /\bSUPABASE_DB_URL\b/);
  });

  test('Tier 1 [F3]: docs/reference.md documents all 4 .bat launchers and database.tar.gz archive backup', () => {
    const ref = readDocFile('docs/reference.md');
    const bats = ['Start Pitch Poll.bat', 'Resume Last Session.bat', 'Start Backup Laptop.bat', 'Open Projector Screen.bat'];
    for (const b of bats) {
      assert.ok(ref.includes(b), `docs/reference.md must document ${b}`);
    }
    assert.ok(ref.includes('database.tar.gz'), 'docs/reference.md must document database.tar.gz');
  });

  // --- F4 Frontend Pages, Sound Moments & Polling (5 tests) ---
  test('Tier 1 [F4]: docs/reference.md and docs/reference-api.md document all 6 HTML pages from vite.config.js', () => {
    const viteJs = readCodeFile('vite.config.js');
    const { pages } = extractVitePages(viteJs);
    assert.equal(pages.length, 6, `Expected 6 Vite HTML pages, found ${pages.length}`);
    const ref = readDocFile('docs/reference.md');
    const refApi = readDocFile('docs/reference-api.md');
    for (const p of pages) {
      assert.ok(ref.includes(p), `docs/reference.md missing HTML page ${p}`);
      assert.ok(refApi.includes(p), `docs/reference-api.md missing HTML page ${p}`);
    }
  });

  test('Tier 1 [F4]: docs/reference.md and docs/reference-api.md document all 14 sound moments from showSound.js', () => {
    const showSoundJs = readCodeFile('app/src/lib/showSound.js');
    const { moments, pickKeys } = extractSoundMoments(showSoundJs);
    assert.equal(moments.length, 14, `Expected 14 sound moments in showSound.js, found ${moments.length}`);
    assert.deepEqual([...moments].sort(), [...pickKeys].sort(), 'MOMENTS and DEFAULT_PICKS keys should match');
    const ref = readDocFile('docs/reference.md');
    const refApi = readDocFile('docs/reference-api.md');
    for (const m of moments) {
      assert.ok(new RegExp(`\\b${m}\\b`).test(ref), `docs/reference.md missing sound moment key: ${m}`);
      assert.ok(new RegExp(`\\b${m}\\b`).test(refApi), `docs/reference-api.md missing sound moment key: ${m}`);
    }
  });

  test('Tier 1 [F4]: docs/design.md and docs/how-it-works.md document decoy voting bar (walk.js) and hidden pre-close averages', () => {
    const design = readDocFile('docs/design.md');
    const how = readDocFile('docs/how-it-works.md');
    for (const [name, txt] of [['docs/design.md', design], ['docs/how-it-works.md', how]]) {
      assert.match(txt, /decoy|random\s+walk|walk\.js/i, `${name} must document the decoy voting bar`);
      assert.match(txt, /no\s+live|hidden|until\s+(?:voting\s+)?close|closes_at|never\s+(?:shows|exposes)/i,
        `${name} must explain live average/scores stay hidden before close`);
    }
  });

  test('Tier 1 [F4]: docs/design.md and NOTICE.md document the 4-logo credit rail and favicon-only alpha.svg', () => {
    const design = readDocFile('docs/design.md');
    const notice = readDocFile('NOTICE.md');
    for (const [name, txt] of [['docs/design.md', design], ['NOTICE.md', notice]]) {
      assert.match(txt, /alpha\.svg|favicon/i, `${name} must clarify alpha.svg is favicon-only`);
      assert.match(txt, /IIPH/i, `${name} must list IIPH`);
      assert.match(txt, /PHG-?TBI/i, `${name} must list PHG-TBI`);
      assert.match(txt, /SGHI/i, `${name} must list SGHI`);
      assert.match(txt, /NSPHI/i, `${name} must list NSPHI`);
    }
  });

  test('Tier 1 [F4]: docs/design.md and docs/how-it-works.md state accurate polling rates (1-1.5 s voting, 2.5-4 s idle)', () => {
    const design = readDocFile('docs/design.md');
    const how = readDocFile('docs/how-it-works.md');
    for (const [name, txt] of [['docs/design.md', design], ['docs/how-it-works.md', how]]) {
      assert.match(txt, /1[–-]1\.5\s*s|1000\s*ms/i, `${name} must state accurate voting poll rate (1-1.5 s / 1000 ms)`);
      assert.match(txt, /2\.5[–-]4\s*s|2500\s*ms/i, `${name} must state accurate idle poll rate (2.5-4 s / 2500 ms)`);
    }
  });

  // --- F5 ADR & Diataxis Structure (11 tests) ---
  for (let idx = 0; idx < ADR_FILES.length; idx++) {
    const rel = ADR_FILES[idx];
    const num = String(idx + 1).padStart(3, '0');
    test(`Tier 1 [F5]: ADR-${num} satisfies ADR structure and lifecycle requirements`, () => {
      const txt = readDocFile(rel);
      assert.match(txt, new RegExp(`^#\\s+ADR-${num}:`, 'm'), `${rel} missing H1 "# ADR-${num}: ..."`);
      assert.match(txt, /^##\s+Status\b/m, `${rel} missing "## Status"`);
      const statusSec = txt.split(/^##\s+Status\b/m)[1]?.split(/^##\s+/m)[0] || '';
      assert.match(statusSec, /\b(?:Accepted|Proposed|Deprecated|Superseded(?:\s+by\s+ADR-\d{3})?)\b/,
        `${rel} has invalid Status value`);
      assert.match(txt, /^##\s+Date\b/m, `${rel} missing "## Date"`);
      const dateSec = txt.split(/^##\s+Date\b/m)[1]?.split(/^##\s+/m)[0] || '';
      assert.match(dateSec, /\b\d{4}-\d{2}-\d{2}\b/, `${rel} missing YYYY-MM-DD date`);
      assert.match(txt, /^##\s+Context\b/m, `${rel} missing "## Context"`);
      assert.match(txt, /^##\s+Decision\b/m, `${rel} missing "## Decision"`);
      assert.match(txt, /^##\s+Alternatives Considered\b/m, `${rel} missing "## Alternatives Considered"`);
      const altSec = txt.split(/^##\s+Alternatives Considered\b/m)[1]?.split(/^##\s+/m)[0] || '';
      assert.match(altSec, /^###\s+\S+/m, `${rel} Alternatives Considered must have at least one "### <Option>" subsection`);
      assert.match(txt, /^##\s+Consequences\b/m, `${rel} missing "## Consequences"`);
    });
  }

  test('Tier 1 [F5]: docs/decisions/README.md lists and links all 7 ADRs', () => {
    const idxDoc = readDocFile('docs/decisions/README.md');
    for (const rel of ADR_FILES) {
      const base = rel.replace('docs/decisions/', '');
      assert.ok(idxDoc.includes(base), `docs/decisions/README.md missing link to ${base}`);
    }
  });

  test('Tier 1 [F5]: docs/tutorials/first-local-event.md satisfies Diataxis tutorial structure', () => {
    const tut = readDocFile('docs/tutorials/first-local-event.md');
    assert.match(tut, /^#\s+\S+/m);
    assert.match(tut, /^##\s+What you'll need\b/mi);
    const steps = [...tut.matchAll(/^##\s+Step\s+(\d+)\b/gmi)].map((m) => Number(m[1]));
    assert.ok(steps.length >= 2 && steps.length <= 3, `Expected 2-3 steps for quick first result, found ${steps.length}`);
    assert.ok(steps.includes(1), 'Missing "## Step 1: ..."');
    assert.match(tut, /```[\s\S]+?```/, 'Tutorial must include runnable code blocks');
    assert.match(tut, /^##\s+What you built\b/mi);
  });

  test('Tier 1 [F5]: docs/tutorials/local-dev-walkthrough.md satisfies Diataxis tutorial structure', () => {
    const tut = readDocFile('docs/tutorials/local-dev-walkthrough.md');
    assert.match(tut, /^#\s+\S+/m);
    assert.match(tut, /^##\s+What you'll need\b/mi);
    const steps = [...tut.matchAll(/^##\s+Step\s+(\d+)\b/gmi)].map((m) => Number(m[1]));
    assert.ok(steps.length >= 2 && steps.length <= 3, `Expected 2-3 steps for quick first result, found ${steps.length}`);
    assert.ok(steps.includes(1), 'Missing "## Step 1: ..."');
    assert.match(tut, /```[\s\S]+?```/, 'Tutorial must include runnable code blocks');
    assert.match(tut, /^##\s+What you built\b/mi);
  });

  test('Tier 1 [F5]: docs/howto-customize-sound-and-branding.md satisfies Diataxis How-To structure', () => {
    const howto = readDocFile('docs/howto-customize-sound-and-branding.md');
    assert.match(howto, /^#\s+How to\s+\S+/m, 'How-To title MUST start with "# How to "');
    assert.match(howto, /^##\s+Prerequisites\b/mi);
    assert.match(howto, /^##\s+Steps\b/mi);
    assert.match(howto, /^##\s+Verification\b/mi);
    assert.match(howto, /^##\s+Troubleshooting\b/mi);
  });

  // --- F6 Root Governance & Release Docs (9 tests) ---
  test('Tier 1 [F6]: README.md has Quick start, Development commands, Architecture & Contributing summaries, Documentation index, Licence', () => {
    const readme = readDocFile('README.md');
    assert.match(readme, /^##\s+Quick start\b/mi);
    assert.match(readme, /^##\s+Development\b/mi);
    assert.match(readme, /^##\s+Architecture\b/mi);
    assert.match(readme, /^##\s+Contributing\b/mi);
    assert.match(readme, /^##\s+Documentation\b/mi);
    assert.match(readme, /^##\s+Licen[cs]e\b/mi);
    assert.match(readme, /docs\/round-2\.md/);
    assert.match(readme, /docs\/reference-api\.md/);
  });

  test('Tier 1 [F6]: ARCHITECTURE.md has ASCII/Mermaid system diagram, module boundaries, PGlite/tunnel/mirror flows', () => {
    const arch = readDocFile('ARCHITECTURE.md');
    assert.match(arch, /```(?:text|ascii|mermaid)?\n[\s\S]*?(?:-->|->|──|┌|└|│|\+--)/, 'ARCHITECTURE.md must include an ASCII or Mermaid diagram');
    assert.match(arch, /PGlite/i);
    assert.match(arch, /cloudflared|tunnel/i);
    assert.match(arch, /mirror|takeover/i);
    assert.match(arch, /app\b[\s\S]*public/i);
  });

  test('Tier 1 [F6]: CONTRIBUTING.md has setup, branch workflow (master vs next), test suite guide, and schema rules', () => {
    const contrib = readDocFile('CONTRIBUTING.md');
    assert.match(contrib, /\bnpm test\b/);
    assert.match(contrib, /\bmaster\b/);
    assert.match(contrib, /\bnext\b/); // two branches since 2026-11-26 (ADR-012)
    assert.match(contrib, /pg_safeupdate|WHERE/i);
    assert.match(contrib, /Playwright|stress_event\.py|mirror_test\.mjs/i);
  });

  test('Tier 1 [F6]: CHANGELOG.md has structured entries covering master and 2nd-round releases', () => {
    const cl = readDocFile('CHANGELOG.md');
    assert.match(cl, /^#\s+Changelog\b/mi);
    assert.match(cl, /###\s+(?:Added|Changed|Fixed)/m);
    assert.match(cl, /1\.0\.0|2nd-round/i);
    assert.match(cl, /master|Round\s*1/i);
  });

  test('Tier 1 [F6]: TODOS.md tracks verified debt (BELLS, Host.jsx CC BY 4.0, outdated Python/mirror tests, server.mjs MIME types)', () => {
    const todos = readDocFile('TODOS.md');
    assert.match(todos, /BELLS/);
    assert.match(todos, /CC BY 4\.0/i);
    assert.match(todos, /mirror_test\.mjs|stress_event\.py|Python/i);
    assert.match(todos, /\.ogg|\.wav|\.webp|MIME/i);
  });

  test('Tier 1 [F6]: CLAUDE.md documents repo layout, npm scripts, and project guardrails', () => {
    const claude = readDocFile('CLAUDE.md');
    assert.match(claude, /\bnpm test\b/);
    assert.match(claude, /\bnpm run build\b/);
    assert.match(claude, /supabase\/schema\.sql/);
    assert.match(claude, /local\/server\.mjs/);
    assert.match(claude, /pg_safeupdate|WHERE/i);
  });

  test('Tier 1 [F6]: NOTICE.md lists npm libs, react-bits license, Google Fonts OFL, sound credits (noting sound-lab/ gitignored), brand logos, hosted services', () => {
    const notice = readDocFile('NOTICE.md');
    assert.match(notice, /react-bits/i);
    assert.match(notice, /Open Font License|OFL/i);
    assert.match(notice, /CC BY 4\.0/i);
    assert.match(notice, /sound-lab\/[\s\S]{0,120}(?:gitignored|not\s+tracked|excluded\s+from\s+git|\.gitignore)/i,
      'NOTICE.md must note that app/public/sound-lab/ is gitignored');
    assert.match(notice, /Supabase/i);
    assert.match(notice, /Netlify/i);
  });

  test('Tier 1 [F6]: docs/online-setup.md, docs/event-day.md, and docs/round-2.md document Round 1 vs Round 2 deploys and load.mjs jury_weight < 100 prerequisite', () => {
    const online = readDocFile('docs/online-setup.md');
    const eventDay = readDocFile('docs/event-day.md');
    const round2 = readDocFile('docs/round-2.md');
    assert.match(online, /amuumfbvjrjoptonmgja\.supabase\.co/);
    assert.match(online, /jury_weight\s*<\s*100|below\s+100/i);
    assert.match(eventDay, /2nd-round|amuumfbvjrjoptonmgja|pitch-poll-round2-site/i);
    assert.match(round2, /pitch-poll-round2-site/);
    assert.match(round2, /amuumfbvjrjoptonmgja\.supabase\.co/);
  });

  test('Tier 1 [F6]: docs/deferred-design-items.md reflects #11 t.pitch implemented and current #9/#13/#14/#20 status', () => {
    const ddi = readDocFile('docs/deferred-design-items.md');
    assert.match(ddi, /t\.pitch[\s\S]{0,160}(?:implemented|done|Screen\.jsx)/i,
      'docs/deferred-design-items.md item #11 must mark t.pitch as implemented in Screen.jsx');
    assert.match(ddi, /#?9\b[\s\S]{0,200}(?:done|implemented|removed|replaced|updated)/i);
    assert.match(ddi, /#?20\b/);
  });
});

// =====================================================================
// TIER 2: BOUNDARY & CORNER CASES (41 tests)
// =====================================================================
describe('Tier 2: Boundary & Corner Cases', () => {
  // --- F7 Link & Anchor Integrity (8 tests) ---
  test('Tier 2 [F7]: root *.md relative links resolve to existing files', () => {
    const rootMds = ['README.md', 'ARCHITECTURE.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'TODOS.md', 'CLAUDE.md', 'NOTICE.md'];
    const broken = verifyLinksInFiles(rootMds);
    assert.deepEqual(broken, [], `Broken relative links in root *.md:\n${broken.join('\n')}`);
  });

  test('Tier 2 [F7]: docs/*.md relative links resolve to existing files', () => {
    const docsMds = [
      'docs/online-setup.md', 'docs/event-day.md', 'docs/round-2.md', 'docs/reference.md',
      'docs/how-it-works.md', 'docs/design.md', 'docs/deferred-design-items.md',
      'docs/reference-api.md', 'docs/howto-customize-sound-and-branding.md',
    ];
    const broken = verifyLinksInFiles(docsMds);
    assert.deepEqual(broken, [], `Broken relative links in docs/*.md:\n${broken.join('\n')}`);
  });

  test('Tier 2 [F7]: docs/decisions/*.md and docs/tutorials/*.md relative links resolve to existing files', () => {
    const files = ['docs/decisions/README.md', ...ADR_FILES, 'docs/tutorials/first-local-event.md', 'docs/tutorials/local-dev-walkthrough.md'];
    const broken = verifyLinksInFiles(files);
    assert.deepEqual(broken, [], `Broken relative links in ADRs/tutorials:\n${broken.join('\n')}`);
  });

  test('Tier 2 [F7]: all #anchor fragments across all *.md files match target GFM heading slugs', () => {
    const root = getDocsRoot();
    const allMds = listMarkdownFiles();
    assert.ok(allMds.length > 0, 'No markdown files found');
    const broken = [];
    for (const rel of allMds) {
      const abs = join(root, rel);
      const content = readFileSync(abs, 'utf8');
      const dir = dirname(abs);
      for (const { target, line } of extractMarkdownLinks(content)) {
        const parsed = splitTargetAndAnchor(target);
        if (!parsed || !parsed.anchor) continue;
        const targetAbs = parsed.filePart ? normalize(resolve(dir, decodeURIComponent(parsed.filePart))) : abs;
        if (!existsSync(targetAbs) || !targetAbs.endsWith('.md')) continue;
        const slugs = extractHeadingSlugs(readFileSync(targetAbs, 'utf8'));
        const anchorLower = parsed.anchor.toLowerCase();
        if (!slugs.has(anchorLower)) {
          broken.push(`${rel}:${line} -> #${parsed.anchor} (not found in ${relative(root, targetAbs).replace(/\\/g, '/')})`);
        }
      }
    }
    assert.deepEqual(broken, [], `Broken #anchor fragments:\n${broken.join('\n')}`);
  });

  test('Tier 2 [F7]: NOTICE.md and app/public/sounds/CREDITS.md relative paths resolve', () => {
    const files = ['NOTICE.md', 'app/public/sounds/CREDITS.md'];
    const broken = verifyLinksInFiles(files);
    assert.deepEqual(broken, [], `Broken links in NOTICE/CREDITS:\n${broken.join('\n')}`);
  });

  test('Tier 2 [F7]: markdown link extractor ignores links inside fenced code blocks', () => {
    const sample = [
      'Real [link](README.md)',
      '```markdown',
      'Fake [inside backticks](nonexistent-file.md)',
      '```',
      '~~~md',
      'Fake [inside tildes](also-missing.md#bad)',
      '~~~',
    ].join('\n');
    const links = extractMarkdownLinks(sample);
    assert.deepEqual(links.map((l) => l.target), ['README.md']);
  });

  test('Tier 2 [F7]: markdown link extractor ignores links inside inline code spans', () => {
    const sample = 'Use `[template](missing.md)` or ``[double](nope.md)``, see [real](NOTICE.md).';
    const links = extractMarkdownLinks(sample);
    assert.deepEqual(links.map((l) => l.target), ['NOTICE.md']);
  });

  test('Tier 2 [F7]: heading slugger handles punctuation, numbers, and duplicate headings', () => {
    const sample = [
      '## 4. Prove it holds 500 phones',
      '## Start & stop (local)',
      '## Overview',
      '## Overview',
      '## `get_state`',
    ].join('\n');
    const slugs = extractHeadingSlugs(sample);
    assert.ok(slugs.has('4-prove-it-holds-500-phones'));
    assert.ok(slugs.has('start--stop-local'));
    assert.ok(slugs.has('overview'));
    assert.ok(slugs.has('overview-1'));
    assert.ok(slugs.has('get_state'));
  });

  // --- F7 Stale-Claim Negative Checks (14 tests) ---
  test('Tier 2 [F7]: no doc claims archive writes a database\\ or database/ folder instead of database.tar.gz', () => {
    const root = getDocsRoot();
    const hits = [];
    for (const rel of listMarkdownFiles()) {
      if (rel === 'CHANGELOG.md') continue;
      const lines = stripMarkdownCode(readFileSync(join(root, rel), 'utf8'), { keepInline: true }).split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (/\bdatabase[\/\\](?!tar\.gz)/i.test(lines[i]) && !hasNegationContext(lines[i])) {
          hits.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
        }
      }
    }
    assert.deepEqual(hits, [], `Stale database/ folder claim found:\n${hits.join('\n')}`);
  });

  test('Tier 2 [F7]: no doc claims projector displays a 0-10 histogram or live audience average while voting', () => {
    const root = getDocsRoot();
    const hits = [];
    for (const rel of listMarkdownFiles()) {
      // CHANGELOG and accepted ADRs are history: they may describe the old histogram, and ADRs are never rewritten
      if (rel === 'CHANGELOG.md' || rel.replace(/\\/g, '/').startsWith('docs/decisions/')) continue;
      const lines = stripMarkdownCode(readFileSync(join(root, rel), 'utf8'), { keepInline: true }).split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        const stale = /(?:0[–-]10\s+histogram|score\s+histogram|live\s+audience\s+average|get_state\s+includes\s+the\s+live\s+average|per-score\s+counts)/i.test(l);
        if (stale && !hasNegationContext(l)) {
          hits.push(`${rel}:${i + 1}: ${l.trim()}`);
        }
      }
    }
    assert.deepEqual(hits, [], `Stale live-average/histogram claim found:\n${hits.join('\n')}`);
  });

  test('Tier 2 [F7]: no doc or vite.config.js comment claims "Five pages" or "5 pages" as current page count', () => {
    const viteJs = readCodeFile('vite.config.js');
    assert.doesNotMatch(viteJs, /\b(?:five|5)\s+pages\b/i, 'vite.config.js still contains stale "Five pages" comment');
    const root = getDocsRoot();
    const hits = [];
    for (const rel of listMarkdownFiles()) {
      if (rel === 'CHANGELOG.md') continue;
      const lines = stripMarkdownCode(readFileSync(join(root, rel), 'utf8'), { keepInline: true }).split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (/\b(?:five|5)\s+pages\b/i.test(lines[i]) && !hasNegationContext(lines[i])) {
          hits.push(`${rel}:${i + 1}: ${lines[i].trim()}`);
        }
      }
    }
    assert.deepEqual(hits, [], `Stale "5 pages" claim found:\n${hits.join('\n')}`);
  });

  test('Tier 2 [F7]: no doc or tests/load.mjs comment references non-existent "Delete all votes" button', () => {
    const loadJs = readCodeFile('tests/load.mjs');
    assert.doesNotMatch(loadJs, /Delete all votes/i, 'tests/load.mjs still references non-existent "Delete all votes" button');
    const root = getDocsRoot();
    const hits = [];
    for (const rel of listMarkdownFiles()) {
      if (rel === 'CHANGELOG.md' || rel === 'TODOS.md') continue;
      const txt = readFileSync(join(root, rel), 'utf8');
      if (/Delete all votes/i.test(txt)) hits.push(rel);
    }
    assert.deepEqual(hits, [], `Stale "Delete all votes" reference in: ${hits.join(', ')}`);
  });

  test('Tier 2 [F7]: docs/design.md does not claim w = 70, 6 jurors, or ~3 s polling', () => {
    const design = readDocFile('docs/design.md');
    assert.doesNotMatch(design, /\bw\s*=\s*70\b/i);
    assert.doesNotMatch(design, /\b6\s+jurors\b|\b6\s+personal\s+secret\s+links\b/i);
    assert.doesNotMatch(design, /~3\s*s\b/i);
  });

  test('Tier 2 [F7]: Host.jsx stale comments fixed (no "Downloads as CSV" or unqualified "CC0 or public domain")', () => {
    const hostJsx = readCodeFile('app/src/pages/Host.jsx');
    assert.doesNotMatch(hostJsx, /Downloads as CSV/i, 'Host.jsx still contains stale "Downloads as CSV" comment');
    assert.doesNotMatch(hostJsx, /Every recorded sound is CC0 or public domain/i,
      'Host.jsx still contains inaccurate "Every recorded sound is CC0 or public domain" UI/comment claim');
  });

  test('Tier 2 [F7]: screen.css:66 stale "score histogram" comment fixed', () => {
    const css = readCodeFile('app/src/pages/screen.css');
    assert.doesNotMatch(css, /score histogram/i, 'app/src/pages/screen.css still contains stale "score histogram" comment');
  });

  test('Tier 2 [F7]: docs/deferred-design-items.md #11 does not claim t.pitch is unimplemented', () => {
    const ddi = readDocFile('docs/deferred-design-items.md');
    assert.doesNotMatch(ddi, /t\.pitch[\s\S]{0,120}(?:not\s+shown|unimplemented|missing|ignored|never\s+rendered)/i,
      'docs/deferred-design-items.md #11 must not claim t.pitch is unimplemented');
  });

  test('Tier 2 [F7]: Round 2 jury_weight = 100 default is consistently stated (no doc claims Round 1 75% is current default)', () => {
    const checkDocs = ['README.md', 'ARCHITECTURE.md', 'CLAUDE.md', 'docs/design.md', 'docs/how-it-works.md', 'docs/round-2.md', 'docs/reference-api.md'];
    for (const rel of checkDocs) {
      const txt = readDocFile(rel);
      const lines = txt.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (/\b(?:default|currently)\b[\s\S]{0,40}\b(?:75|70)\b/i.test(l) && /jury_weight|weight/i.test(l)) {
          if (!isHistoricalRound1Context(l, lines[i - 1] || '', lines[i + 1] || '')) {
            assert.fail(`${rel}:${i + 1} appears to claim 75/70 is current default: ${l.trim()}`);
          }
        }
      }
      assert.match(txt, /100/, `${rel} must reference Round 2 jury_weight = 100 default`);
    }
  });

  test('Tier 2 [F7]: historical Round 1 (75 / master) mentions in CHANGELOG.md and ADR-007 are permitted without false positive', () => {
    const cl = readDocFile('CHANGELOG.md');
    const adr7 = readDocFile('docs/decisions/ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md');
    assert.match(cl, /\bmaster\b|Round\s*1/i);
    assert.match(adr7, /\b75\b/);
    assert.match(adr7, /\b100\b/);
    // Verify context detector recognizes Round 1 lines in ADR-007
    const r1Lines = adr7.split(/\r?\n/).filter((l) => /\b75\b/.test(l));
    assert.ok(r1Lines.length > 0, 'ADR-007 Context should mention Round 1 weight 75');
    for (const l of r1Lines) {
      assert.ok(isHistoricalRound1Context(l, adr7, ''), `Historical Round 1 detector flagged ADR-007 line: ${l}`);
    }
  });

  test('Tier 2 [F7]: NOTICE.md does not claim alpha.svg is in the 4-logo credit rail or that sound-lab/ is git-tracked', () => {
    const notice = readDocFile('NOTICE.md');
    const lines = notice.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (/ACIES\s*2026/i.test(lines[i]) && /credit\s*rail|shown/i.test(lines[i]) && !/favicon/i.test(lines[i])) {
        assert.fail(`NOTICE.md:${i + 1} must clarify alpha.svg / ACIES is favicon-only, not in credit rail`);
      }
    }
    assert.match(notice, /sound-lab\/[\s\S]{0,120}(?:gitignored|not\s+tracked|excluded\s+from\s+git|\.gitignore)/i);
  });

  test('Tier 2 [F7]: docs/reference.md does not omit votingStart or voteDrip or claim Windows-only without noting it', () => {
    const ref = readDocFile('docs/reference.md');
    assert.match(ref, /\bvotingStart\b/);
    assert.match(ref, /\bvoteDrip\b/);
    assert.match(ref, /Windows/i);
  });

  test('Tier 2 [F7]: tests/load.mjs usage in docs warns about jury_weight < 100 prerequisite', () => {
    const ref = readDocFile('docs/reference.md');
    const online = readDocFile('docs/online-setup.md');
    assert.match(ref, /load\.mjs[\s\S]{0,220}(?:jury_weight\s*<\s*100|below\s+100|audience\s+voting\s+enabled)/i,
      'docs/reference.md must note jury_weight < 100 prerequisite for tests/load.mjs');
    assert.match(online, /load\.mjs[\s\S]{0,220}(?:jury_weight\s*<\s*100|below\s+100|audience\s+voting\s+enabled)/i,
      'docs/online-setup.md must note jury_weight < 100 prerequisite for tests/load.mjs');
  });

  test('Tier 2 [F7]: docs/round-2.md clarifies manual Netlify deploy (pitch-poll-round2-site) vs master auto-deploy', () => {
    const r2 = readDocFile('docs/round-2.md');
    assert.match(r2, /pitch-poll-round2-site/);
    assert.match(r2, /master/i);
    assert.match(r2, /manual|drag/i);
  });

  // --- F7 Secret Redaction & Stubs (10 tests) ---
  test('Tier 2 [F7]: zero sb_secret_ keys in docs, .env.example, or app/public/config.js', () => {
    const root = getDocsRoot();
    const targets = [...listMarkdownFiles(), '.env.example'];
    for (const rel of targets) {
      const p = join(root, rel);
      if (!existsSync(p)) continue;
      assert.doesNotMatch(readFileSync(p, 'utf8'), /sb_secret_[A-Za-z0-9_-]{8,}/, `sb_secret_ found in ${rel}`);
    }
    assert.doesNotMatch(readCodeFile('app/public/config.js'), /sb_secret_/);
  });

  test('Tier 2 [F7]: zero service_role JWTs or live private keys in docs or .env.example', () => {
    const root = getDocsRoot();
    const targets = [...listMarkdownFiles(), '.env.example'];
    const jwtRe = /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/;
    const privRe = /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/;
    for (const rel of targets) {
      const p = join(root, rel);
      if (!existsSync(p)) continue;
      const txt = readFileSync(p, 'utf8');
      assert.doesNotMatch(txt, jwtRe, `Potential live JWT found in ${rel}`);
      assert.doesNotMatch(txt, privRe, `Private key header found in ${rel}`);
    }
  });

  test('Tier 2 [F7]: zero non-placeholder Postgres connection strings with real passwords in docs or .env.example', () => {
    const root = getDocsRoot();
    const targets = [...listMarkdownFiles(), '.env.example'];
    const pgRe = /postgres(?:ql)?:\/\/([^:\s]+):([^@\s]+)@([^\s/]+)/gi;
    const placeholderRe = /^(?:<[^>]+>|\[[^\]]+\]|YOUR[_-]?PASSWORD|your[-_]?password|password|changeme|change-me|secret|example|\*{3,}|\.\.\.)$/i;
    for (const rel of targets) {
      const p = join(root, rel);
      if (!existsSync(p)) continue;
      const txt = readFileSync(p, 'utf8');
      for (const m of txt.matchAll(pgRe)) {
        const pass = m[2];
        assert.ok(placeholderRe.test(pass), `Potential real Postgres password in ${rel}: ${m[0]}`);
      }
    }
  });

  test('Tier 2 [F7]: zero GitHub PATs or AWS access keys (excluding AKIAIOSFODNN7EXAMPLE) in docs', () => {
    const root = getDocsRoot();
    for (const rel of listMarkdownFiles()) {
      const txt = readFileSync(join(root, rel), 'utf8');
      assert.doesNotMatch(txt, /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/, `GitHub token found in ${rel}`);
      assert.doesNotMatch(txt, /\bgithub_pat_[A-Za-z0-9_]{20,}\b/, `GitHub fine-grained PAT found in ${rel}`);
      for (const m of txt.matchAll(/\bAKIA[0-9A-Z]{16}\b/g)) {
        assert.equal(m[0], 'AKIAIOSFODNN7EXAMPLE', `Potential AWS access key in ${rel}: ${m[0]}`);
      }
    }
  });

  test('Tier 2 [F7]: .env.example contains placeholder values only', () => {
    const envEx = readDocFile('.env.example');
    const hostMatch = /^\s*PP_HOST_PASS\s*=\s*(.*)$/m.exec(envEx);
    assert.ok(hostMatch, '.env.example must define PP_HOST_PASS=');
    const val = hostMatch[1].trim().replace(/^['"]|['"]$/g, '');
    assert.ok(val === '' || /^(?:change-me|changeme|<[^>]+>|\[[^\]]+\]|your[-_].*)$/i.test(val),
      `.env.example PP_HOST_PASS must be empty or a placeholder, got: ${val}`);
  });

  test('Tier 2 [F7]: app/public/config.js contains publishable key only (no eyJ legacy secret/service_role)', () => {
    const cfg = readCodeFile('app/public/config.js');
    assert.match(cfg, /sb_publishable_/);
    assert.doesNotMatch(cfg, /eyJ[A-Za-z0-9_-]{20,}\./);
    assert.doesNotMatch(cfg, /sb_secret_/);
  });

  test('Tier 2 [F7]: root docs (excluding TODOS.md) contain zero unresolved stub markers (TBD, FIXME, XXX, [placeholder], TODO:)', () => {
    const rootDocs = ['README.md', 'ARCHITECTURE.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'CLAUDE.md', 'NOTICE.md'];
    for (const rel of rootDocs) {
      const txt = readDocFile(rel);
      const hits = scanStubMarkers(txt, { isTodos: false });
      assert.deepEqual(hits, [], `Unresolved stub markers in ${rel}: ${JSON.stringify(hits)}`);
    }
  });

  test('Tier 2 [F7]: docs/*.md contain zero unresolved stub markers', () => {
    const docsMds = [
      'docs/online-setup.md', 'docs/event-day.md', 'docs/round-2.md', 'docs/reference.md',
      'docs/how-it-works.md', 'docs/design.md', 'docs/deferred-design-items.md',
      'docs/reference-api.md', 'docs/howto-customize-sound-and-branding.md',
    ];
    for (const rel of docsMds) {
      const txt = readDocFile(rel);
      const hits = scanStubMarkers(txt, { isTodos: false });
      assert.deepEqual(hits, [], `Unresolved stub markers in ${rel}: ${JSON.stringify(hits)}`);
    }
  });

  test('Tier 2 [F7]: docs/decisions/* and docs/tutorials/* contain zero unresolved stub markers', () => {
    const files = ['docs/decisions/README.md', ...ADR_FILES, 'docs/tutorials/first-local-event.md', 'docs/tutorials/local-dev-walkthrough.md'];
    for (const rel of files) {
      const txt = readDocFile(rel);
      const hits = scanStubMarkers(txt, { isTodos: false });
      assert.deepEqual(hits, [], `Unresolved stub markers in ${rel}: ${JSON.stringify(hits)}`);
    }
  });

  test('Tier 2 [F7]: TODOS.md tracked items are accepted without false positive, while empty/placeholder markers are rejected', () => {
    const todos = readDocFile('TODOS.md');
    const hits = scanStubMarkers(todos, { isTodos: true });
    assert.deepEqual(hits, [], `Forbidden stub markers in TODOS.md: ${JSON.stringify(hits)}`);
    // Verify scanner behavior on synthetic inputs
    assert.equal(scanStubMarkers('- [ ] TODO: add MIME types for .ogg', { isTodos: true }).length, 0);
    assert.ok(scanStubMarkers('- [ ] TBD', { isTodos: true }).length > 0);
    assert.ok(scanStubMarkers('- [ ] TODO: finish later', { isTodos: false }).length > 0);
  });

  // --- F1–F6, F8 Code-to-Doc Boundary & Drift Guards (9 tests) ---
  test('Tier 2 [F1]: PP_DOCS_ROOT override handles missing directory/files with clear assertion failures (no uncaught crashes)', () => {
    const missingRoot = join(CODE_ROOT, '__nonexistent_pp_docs_root__');
    const res = spawnSync(process.execPath, ['--test', '--test-name-pattern', 'Tier 1 \\[F1\\]: all 9 root', 'tests/docs.test.mjs'], {
      cwd: CODE_ROOT,
      // without clearing NODE_TEST_CONTEXT the nested run reports to this runner and always exits 0
      env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')), PP_DOCS_ROOT: missingRoot },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0, 'Expected non-zero exit code when PP_DOCS_ROOT points to missing dir');
    const combined = `${res.stdout}\n${res.stderr}`;
    assert.match(combined, /Missing required documentation file: README\.md/);
    assert.doesNotMatch(combined, /SyntaxError|TypeError: Cannot read/);
  });

  test('Tier 2 [F2]: zero undocumented public.* functions in supabase/schema.sql', () => {
    const { rpcs } = extractPublicRpcs(readCodeFile('supabase/schema.sql'));
    const refApi = readDocFile('docs/reference-api.md');
    const undoc = rpcs.map((r) => r.name).filter((n) => !new RegExp(`\\b${n}\\b`).test(refApi));
    assert.deepEqual(undoc, [], `Undocumented public.* RPCs: ${undoc.join(', ')}`);
  });

  test('Tier 2 [F3]: zero undocumented CLI --flags in local/server.mjs', () => {
    const { flags } = extractServerSpec(readCodeFile('local/server.mjs'));
    const refApi = readDocFile('docs/reference-api.md');
    const ref = readDocFile('docs/reference.md');
    const undocApi = flags.filter((f) => !refApi.includes(`--${f}`));
    const undocRef = flags.filter((f) => !ref.includes(`--${f}`));
    assert.deepEqual(undocApi, [], `CLI flags missing from docs/reference-api.md: ${undocApi.join(', ')}`);
    assert.deepEqual(undocRef, [], `CLI flags missing from docs/reference.md: ${undocRef.join(', ')}`);
  });

  test('Tier 2 [F3]: zero undocumented process.env / GitHub secrets references across codebase', () => {
    const envVars = extractEnvAndSecretsFromCodebase();
    assert.ok(envVars.length >= 2, `Expected >= 2 env/secret vars, found: ${envVars.join(', ')}`);
    const envEx = readDocFile('.env.example');
    const refApi = readDocFile('docs/reference-api.md');
    for (const v of envVars) {
      assert.ok(new RegExp(`\\b${v}\\b`).test(envEx), `Env/secret var ${v} missing from .env.example`);
      assert.ok(new RegExp(`\\b${v}\\b`).test(refApi), `Env/secret var ${v} missing from docs/reference-api.md`);
    }
  });

  test('Tier 2 [F4]: zero undocumented HTML entrypoints in vite.config.js', () => {
    const { pages } = extractVitePages(readCodeFile('vite.config.js'));
    const ref = readDocFile('docs/reference.md');
    const refApi = readDocFile('docs/reference-api.md');
    const arch = readDocFile('ARCHITECTURE.md');
    for (const p of pages) {
      assert.ok(ref.includes(p), `${p} missing from docs/reference.md`);
      assert.ok(refApi.includes(p), `${p} missing from docs/reference-api.md`);
      assert.ok(arch.includes(p), `${p} missing from ARCHITECTURE.md`);
    }
  });

  test('Tier 2 [F4]: zero undocumented sound moments in app/src/lib/showSound.js', () => {
    const { moments } = extractSoundMoments(readCodeFile('app/src/lib/showSound.js'));
    const ref = readDocFile('docs/reference.md');
    const refApi = readDocFile('docs/reference-api.md');
    const howto = readDocFile('docs/howto-customize-sound-and-branding.md');
    for (const m of moments) {
      assert.ok(new RegExp(`\\b${m}\\b`).test(ref), `Moment ${m} missing from docs/reference.md`);
      assert.ok(new RegExp(`\\b${m}\\b`).test(refApi), `Moment ${m} missing from docs/reference-api.md`);
      assert.ok(new RegExp(`\\b${m}\\b`).test(howto), `Moment ${m} missing from docs/howto-customize-sound-and-branding.md`);
    }
  });

  test('Tier 2 [F4]: zero un-JSDoc\'d exported functions in app/src/lib/*.js', () => {
    const { missing } = checkLibJsDoc(resolveCodePath('app/src/lib'));
    assert.deepEqual(missing, [], `Exported functions lacking valid JSDoc:\n${missing.join('\n')}`);
  });

  test('Tier 2 [F5]: no ADR uses duplicate ADR-00N number or invalid Status outside lifecycle', () => {
    const root = getDocsRoot();
    const decDir = join(root, 'docs/decisions');
    assert.ok(existsSync(decDir), 'Missing docs/decisions directory');
    const adrFiles = readdirSync(decDir).filter((f) => /^ADR-\d{3}.*\.md$/.test(f)).sort();
    assert.ok(adrFiles.length >= 7, `Expected >= 7 ADR files, found ${adrFiles.length}`);
    const seenNums = new Set();
    for (const f of adrFiles) {
      const num = f.slice(0, 7);
      assert.ok(!seenNums.has(num), `Duplicate ADR number: ${num}`);
      seenNums.add(num);
      const txt = readFileSync(join(decDir, f), 'utf8');
      const statusSec = txt.split(/^##\s+Status\b/m)[1]?.split(/^##\s+/m)[0] || '';
      assert.match(statusSec, /\b(?:Accepted|Proposed|Deprecated|Superseded(?:\s+by\s+ADR-\d{3})?)\b/,
        `${f} has invalid Status lifecycle`);
    }
  });

  test('Tier 2 [F6]: no stray VERSION file exists at repo root', () => {
    assert.equal(existsSync(join(getDocsRoot(), 'VERSION')), false, 'Stray VERSION file must not exist at repo root');
  });
});

// =====================================================================
// TIER 3: CROSS-FEATURE COMBINATIONS (13 tests)
// =====================================================================
describe('Tier 3: Cross-Feature Combinations', () => {
  test('Tier 3 [F6/F7]: BFS from README.md reaches all root governance docs (ARCHITECTURE, CONTRIBUTING, CHANGELOG, TODOS, CLAUDE, NOTICE, LICENSE) within <=2 hops', () => {
    const dist = bfsDocsFromReadme(2);
    const targets = ['ARCHITECTURE.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'TODOS.md', 'CLAUDE.md', 'NOTICE.md', 'LICENSE'];
    const unreachable = targets.filter((t) => !dist.has(t));
    assert.deepEqual(unreachable, [], `Root governance docs unreachable in <=2 hops from README.md: ${unreachable.join(', ')}`);
  });

  test('Tier 3 [F6/F7]: BFS from README.md reaches all 7 existing + 2 new top-level docs/*.md files within <=2 hops', () => {
    const dist = bfsDocsFromReadme(2);
    const targets = [
      'docs/online-setup.md', 'docs/event-day.md', 'docs/round-2.md', 'docs/reference.md',
      'docs/how-it-works.md', 'docs/design.md', 'docs/deferred-design-items.md',
      'docs/reference-api.md', 'docs/howto-customize-sound-and-branding.md',
    ];
    const unreachable = targets.filter((t) => !dist.has(t));
    assert.deepEqual(unreachable, [], `docs/*.md unreachable in <=2 hops from README.md: ${unreachable.join(', ')}`);
  });

  test('Tier 3 [F5/F7]: BFS from README.md reaches docs/decisions/README.md and all 7 ADRs within <=2 hops', () => {
    const dist = bfsDocsFromReadme(2);
    const targets = ['docs/decisions/README.md', ...ADR_FILES];
    const unreachable = targets.filter((t) => !dist.has(t));
    assert.deepEqual(unreachable, [], `ADR docs unreachable in <=2 hops from README.md: ${unreachable.join(', ')}`);
  });

  test('Tier 3 [F5/F7]: BFS from README.md reaches all docs/tutorials/*.md within <=2 hops', () => {
    const dist = bfsDocsFromReadme(2);
    const targets = ['docs/tutorials/first-local-event.md', 'docs/tutorials/local-dev-walkthrough.md'];
    const unreachable = targets.filter((t) => !dist.has(t));
    assert.deepEqual(unreachable, [], `Tutorials unreachable in <=2 hops from README.md: ${unreachable.join(', ')}`);
  });

  test('Tier 3 [F5]: Reference docs (reference.md, reference-api.md) cross-link to How-To or Tutorials', () => {
    const ref = readDocFile('docs/reference.md');
    const refApi = readDocFile('docs/reference-api.md');
    for (const [name, txt] of [['docs/reference.md', ref], ['docs/reference-api.md', refApi]]) {
      const links = extractMarkdownLinks(txt).map((l) => l.target);
      assert.ok(links.some((t) => /howto-|tutorials\//.test(t)),
        `${name} must cross-link to a How-To or Tutorial doc`);
    }
  });

  test('Tier 3 [F5]: How-To and Tutorial docs cross-link back to Reference docs', () => {
    const files = ['docs/howto-customize-sound-and-branding.md', 'docs/tutorials/first-local-event.md', 'docs/tutorials/local-dev-walkthrough.md'];
    for (const rel of files) {
      const links = extractMarkdownLinks(readDocFile(rel)).map((l) => l.target);
      assert.ok(links.some((t) => /reference(?:-api)?\.md/.test(t)),
        `${rel} must cross-link back to reference.md or reference-api.md`);
    }
  });

  test('Tier 3 [F5/F6]: ARCHITECTURE.md and docs/design.md both link to docs/decisions/ ADRs', () => {
    for (const rel of ['ARCHITECTURE.md', 'docs/design.md']) {
      const links = extractMarkdownLinks(readDocFile(rel)).map((l) => l.target);
      assert.ok(links.some((t) => /decisions\//.test(t)), `${rel} must link to docs/decisions/`);
    }
  });

  test('Tier 3 [F6/F8]: package.json version (1.0.0) matches CHANGELOG.md latest release version', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    const cl = readDocFile('CHANGELOG.md');
    assert.ok(cl.includes(pkg.version), `CHANGELOG.md must reference package.json version ${pkg.version}`);
  });

  test('Tier 3 [F6/F8]: package.json test script matches README.md, CONTRIBUTING.md, CLAUDE.md, and docs/reference.md', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    assert.ok(pkg.scripts?.test, 'package.json missing scripts.test');
    for (const rel of ['README.md', 'CONTRIBUTING.md', 'CLAUDE.md', 'docs/reference.md']) {
      const txt = readDocFile(rel);
      assert.match(txt, /\bnpm test\b/, `${rel} must document npm test`);
    }
    const contrib = readDocFile('CONTRIBUTING.md');
    const claude = readDocFile('CLAUDE.md');
    assert.ok(contrib.includes('db.test.mjs') && contrib.includes('walk.test.mjs'), 'CONTRIBUTING.md must mention db.test.mjs & walk.test.mjs');
    assert.ok(claude.includes('db.test.mjs') && claude.includes('walk.test.mjs'), 'CLAUDE.md must mention db.test.mjs & walk.test.mjs');
  });

  test('Tier 3 [F2/F6]: supabase/schema.sql default jury_weight (100) matches README.md, ARCHITECTURE.md, CLAUDE.md, how-it-works.md, round-2.md, reference-api.md', () => {
    const sql = readCodeFile('supabase/schema.sql');
    assert.match(sql, /jury_weight\s+int\s+not\s+null\s+default\s+100\b/i);
    for (const rel of ['README.md', 'ARCHITECTURE.md', 'CLAUDE.md', 'docs/how-it-works.md', 'docs/round-2.md', 'docs/reference-api.md']) {
      const txt = readDocFile(rel);
      assert.match(txt, /\b100\b/, `${rel} must reflect default jury_weight = 100`);
    }
  });

  test('Tier 3 [F1/F6]: app/public/config.js Round 2 Supabase URL matches docs/round-2.md and docs/online-setup.md', () => {
    const cfg = readCodeFile('app/public/config.js');
    const urlMatch = /SUPABASE_URL:\s*'([^']+)'/.exec(cfg);
    assert.ok(urlMatch, 'Could not parse SUPABASE_URL from app/public/config.js');
    const url = urlMatch[1];
    assert.ok(readDocFile('docs/round-2.md').includes(url), `docs/round-2.md missing ${url}`);
    assert.ok(readDocFile('docs/online-setup.md').includes(url), `docs/online-setup.md missing ${url}`);
  });

  test('Tier 3 [F3/F6]: PP_HOST_PASS and SUPABASE_DB_URL documented consistently across .env.example, reference-api.md, reference.md, and online-setup.md', () => {
    const envEx = readDocFile('.env.example');
    const refApi = readDocFile('docs/reference-api.md');
    const ref = readDocFile('docs/reference.md');
    const online = readDocFile('docs/online-setup.md');
    assert.match(envEx, /\bPP_HOST_PASS\b/);
    assert.match(envEx, /\bSUPABASE_DB_URL\b/);
    assert.match(refApi, /\bPP_HOST_PASS\b/);
    assert.match(refApi, /\bSUPABASE_DB_URL\b/);
    assert.match(ref, /\bPP_HOST_PASS\b/);
    assert.match(online, /\bSUPABASE_DB_URL\b/);
  });

  test('Tier 3 [F4/F8]: dependency versions documented in docs/reference-api.md match package.json', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
    const refApi = readDocFile('docs/reference-api.md');
    const keyDeps = ['react', 'vite', '@electric-sql/pglite', 'exceljs', 'three', 'tone'];
    for (const dep of keyDeps) {
      assert.ok(allDeps[dep], `Expected ${dep} in package.json`);
      assert.ok(refApi.includes(dep), `docs/reference-api.md must document dependency ${dep}`);
      const ver = allDeps[dep].replace(/^[\^~]/, '');
      assert.ok(refApi.includes(ver), `docs/reference-api.md must list ${dep} version ${ver} from package.json`);
    }
  });
});

// =====================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS (10 tests)
// =====================================================================
describe('Tier 4: Real-World Application Scenarios', () => {
  test('Tier 4 [F8]: npm test executes and passes all 39 unit/DB tests', () => {
    assert.ok(existsSync(join(CODE_ROOT, 'node_modules')), 'node_modules missing at repo root');
    // a nested node --test reports to this runner instead of printing unless NODE_TEST_CONTEXT is cleared
    const { NODE_TEST_CONTEXT, ...cleanEnv } = process.env;
    const out = execSync('npm test', { cwd: CODE_ROOT, encoding: 'utf8', stdio: 'pipe', env: cleanEnv });
    assert.match(out, /pass\s+39\b/i, `Expected 39 passing tests in npm test output:\n${out}`);
    assert.match(out, /fail\s+0\b/i, `Expected 0 failing tests in npm test output:\n${out}`);
  });

  test('Tier 4 [F8]: npm run build succeeds cleanly (exit code 0)', () => {
    assert.ok(existsSync(join(CODE_ROOT, 'node_modules')), 'node_modules missing at repo root');
    const out = execSync('npm run build', { cwd: CODE_ROOT, encoding: 'utf8', stdio: 'pipe' });
    assert.match(out, /built in|dist\//i, `Unexpected vite build output:\n${out}`);
  });

  test('Tier 4 [F8]: dist/ contains all 6 HTML entrypoints plus config.js, heal.js, _headers, brand/, sounds/', () => {
    const { pages, outDir } = extractVitePages(readCodeFile('vite.config.js'));
    const distDir = join(CODE_ROOT, outDir);
    assert.ok(existsSync(distDir), `Build output directory missing: ${distDir}`);
    for (const p of pages) {
      assert.ok(existsSync(join(distDir, p)), `dist/ missing built HTML page: ${p}`);
    }
    for (const extra of ['config.js', 'heal.js', '_headers', 'brand', 'sounds', 'assets']) {
      assert.ok(existsSync(join(distDir, extra)), `dist/ missing expected artifact: ${extra}`);
    }
  });

  test('Tier 4 [F8]: every npm script referenced in README.md, CONTRIBUTING.md, CLAUDE.md exists in package.json', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    // the desktop app has its own package.json (desktop/): its scripts (e2e, dist, stage...) are valid too
    const desk = existsSync(join(CODE_ROOT, 'desktop', 'package.json')) ? JSON.parse(readCodeFile('desktop/package.json')) : { scripts: {} };
    const valid = new Set([...Object.keys(pkg.scripts || {}), ...Object.keys(desk.scripts || {})]);
    const re = /\bnpm\s+(?:run\s+)?([a-zA-Z0-9:_-]+)\b/g;
    const builtins = new Set(['install', 'ci', 'i', 'audit', 'fund', 'ls', 'version', 'exec', 'help', 'init']);
    for (const rel of ['README.md', 'CONTRIBUTING.md', 'CLAUDE.md']) {
      const txt = readDocFile(rel);
      for (const m of txt.matchAll(re)) {
        const cmd = m[1];
        if (builtins.has(cmd)) continue;
        assert.ok(valid.has(cmd), `${rel} references unknown npm script "${m[0]}" (valid: ${[...valid].join(', ')})`);
      }
    }
  });

  test('Tier 4 [F8]: every npm script referenced in docs/tutorials/*.md exists in package.json', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    const valid = new Set(Object.keys(pkg.scripts || {}));
    const re = /\bnpm\s+(?:run\s+)?([a-zA-Z0-9:_-]+)\b/g;
    const builtins = new Set(['install', 'ci', 'i', 'audit', 'fund', 'ls', 'version', 'exec', 'help', 'init']);
    for (const rel of ['docs/tutorials/first-local-event.md', 'docs/tutorials/local-dev-walkthrough.md']) {
      const txt = readDocFile(rel);
      for (const m of txt.matchAll(re)) {
        const cmd = m[1];
        if (builtins.has(cmd)) continue;
        assert.ok(valid.has(cmd), `${rel} references unknown npm script "${m[0]}" (valid: ${[...valid].join(', ')})`);
      }
    }
  });

  test('Tier 4 [F3/F8]: all 4 Windows .bat launchers exist and contain the exact documented local/server.mjs flags', () => {
    const expected = [
      ['Start Pitch Poll.bat', /local\\server\.mjs\s+--fresh\b/],
      ['Resume Last Session.bat', /local\\server\.mjs\s+--resume\b/],
      ['Start Backup Laptop.bat', /local\\server\.mjs\s+--fresh\s+--mirror\s+--no-browser\b/],
      ['Open Projector Screen.bat', /msedge[\s\S]*--autoplay-policy=no-user-gesture-required[\s\S]*screen\.html/],
    ];
    for (const [file, re] of expected) {
      const content = readCodeFile(file);
      assert.match(content, re, `${file} did not match expected launcher flags`);
    }
  });

  test('Tier 4 [F3/F8]: local/server.mjs --memory --no-browser --no-tunnel serves /config.js and /public-url matching docs/reference-api.md', async () => {
    await withLiveServer(async (baseUrl) => {
      const cfgRes = await fetch(`${baseUrl}/config.js`);
      assert.equal(cfgRes.status, 200);
      const cfgText = await cfgRes.text();
      assert.equal(cfgText, "window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local'};");

      const pubRes = await fetch(`${baseUrl}/public-url`);
      assert.equal(pubRes.status, 200);
      assert.equal(pubRes.headers.get('cache-control'), 'no-store');
      const pubJson = await pubRes.json();
      assert.deepEqual(pubJson, { url: null });
    });
    const refApi = readDocFile('docs/reference-api.md');
    assert.ok(refApi.includes('/config.js'));
    assert.ok(refApi.includes('/public-url'));
  });

  test('Tier 4 [F2/F8]: live local/server.mjs POST /rest/v1/rpc/get_state returns Round 2 jury_weight=100 and security headers matching docs/reference-api.md', async () => {
    await withLiveServer(async (baseUrl) => {
      const res = await fetch(`${baseUrl}/rest/v1/rpc/get_state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
      assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
      const body = await res.json();
      assert.equal(body?.event?.jury_weight, 100, 'Expected Round 2 default jury_weight === 100 from live server');
    });
    const refApi = readDocFile('docs/reference-api.md');
    assert.ok(refApi.includes('/rest/v1/rpc/'));
    assert.match(refApi, /X-Frame-Options/i);
    assert.match(refApi, /Content-Security-Policy/i);
  });

  test('Tier 4 [F4/F8]: live local/server.mjs serves all 6 HTML pages with HTTP 200', async () => {
    const { pages } = extractVitePages(readCodeFile('vite.config.js'));
    await withLiveServer(async (baseUrl) => {
      for (const page of pages) {
        const res = await fetch(`${baseUrl}/${page}`);
        assert.equal(res.status, 200, `Expected HTTP 200 for /${page}, got ${res.status}`);
        const html = await res.text();
        assert.match(html, /<!doctype html>/i, `/${page} did not return HTML`);
      }
    });
  });

  test('Tier 4 [F6/F8]: repo invariants preserved (package.json version 1.0.0, no VERSION file, welcome line from the host page)', () => {
    const pkg = JSON.parse(readCodeFile('package.json'));
    assert.equal(pkg.version, '1.0.0');
    assert.equal(existsSync(join(CODE_ROOT, 'VERSION')), false);
    const screenJsx = readCodeFile('app/src/pages/Screen.jsx');
    // the welcome-screen line is the host-editable event.welcome_line (ADR-008), no longer a hard-coded "IIPH Gandhinagar"
    assert.ok(screenJsx.includes('ev.welcome_line'), 'Screen.jsx must show the host-editable welcome line');
  });
});
