// API calls, device id, server clock, polling — shared by every page.
import { useEffect, useRef, useState, useCallback } from 'react';
import qrcode from 'qrcode-generator';

const { SUPABASE_URL = '', SUPABASE_KEY = '' } = window.PP_CONFIG || {};
/**
 * `true` when `window.PP_CONFIG.SUPABASE_URL` is configured (non-empty and not `'YOUR-PROJECT'`).
 * @type {boolean}
 */
export const configured = !!SUPABASE_URL && !SUPABASE_URL.includes('YOUR-PROJECT');
/**
 * `true` when running against `local/server.mjs` (`SUPABASE_KEY === 'local'`).
 * @type {boolean}
 */
export const laptop = SUPABASE_KEY === 'local'; // served by local/server.mjs (address can change) vs the online site

/**
 * Calls a `public.*` PostgreSQL RPC via `POST <SUPABASE_URL>/rest/v1/rpc/<fn>`.
 * Sends `Authorization: Bearer` only for legacy `eyJ*` JWT keys, and retries HTTP `429`
 * responses up to 4 times with jittered backoff for Cloudflare quick tunnels.
 *
 * @param {string} fn - RPC function name under `public`.
 * @param {Record<string, any>} [args={}] - Named SQL parameters (prefixed with `_`).
 * @returns {Promise<any>} Parsed JSON response payload (`null` for `void` RPCs).
 * @throws {Error} Server `message` (e.g. `P0001` error string) or `` `Server error ${status}` ``.
 */
export async function rpc(fn, args = {}) {
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  // legacy anon keys are JWTs and also go in Authorization; publishable keys must not
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SUPABASE_KEY;
  // 429 = the internet address (Cloudflare tunnel) was too busy and never passed the request on: safe to send again
  let res;
  for (let i = 0; ; i++) {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
    if (res.status !== 429 || i === 4) break;
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 700 * (i + 1)));
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body && body.message) || `Server error ${res.status}`);
  return body;
}

// crypto.randomUUID only exists on https/localhost; getRandomValues works on plain-http wifi addresses too.
function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// One random id per browser, kept with no expiry (localStorage, cookie as backup).
/**
 * Returns this browser's persistent UUID v4 device identifier from `localStorage['pp_device']` or cookie `pp_device`,
 * generating one via `crypto.getRandomValues` if absent and writing both stores (10-year `SameSite=Lax` cookie).
 *
 * @returns {string} Persistent UUID v4 device ID.
 */
export function deviceId() {
  let id = null;
  try { id = localStorage.getItem('pp_device'); } catch (e) {}
  if (!id) id = (document.cookie.match(/(?:^|; )pp_device=([0-9a-f-]{36})/) || [])[1] || null;
  if (!id) id = uuid();
  try { localStorage.setItem('pp_device', id); } catch (e) {}
  document.cookie = `pp_device=${id}; max-age=315360000; path=/; SameSite=Lax`;
  return id;
}

// Server clock: every countdown uses the database's time, not the phone's.
let offset = 0, bestRtt = Infinity;
/**
 * Returns the current epoch timestamp in milliseconds adjusted by the lowest-RTT server clock offset.
 * @returns {number} Server-aligned epoch ms.
 */
export const now = () => Date.now() + offset;
/**
 * Calls {@link rpc} and calibrates the local-to-server clock `offset` using the midpoint `(t0 + t1) / 2`
 * whenever the round-trip time is within 50 ms of the best observed RTT. Expects `r.now` in the response.
 *
 * @param {string} fn - RPC function name under `public`.
 * @param {Record<string, any>} [args] - Named SQL parameters.
 * @returns {Promise<any>} Parsed JSON response payload containing `now`.
 */
export async function timed(fn, args) {
  const t0 = Date.now();
  const r = await rpc(fn, args);
  const t1 = Date.now();
  if (t1 - t0 <= bestRtt + 50) { bestRtt = Math.min(bestRtt, t1 - t0); offset = Date.parse(r.now) - (t0 + t1) / 2; }
  return r;
}
/**
 * Computes whole seconds remaining until `closesAt` using server-aligned {@link now}, clamped to `>= 0`.
 * @param {string | null | undefined} closesAt - ISO-8601 closing timestamp.
 * @returns {number} Non-negative integer seconds remaining (`0` if falsy or elapsed).
 */
export const secondsLeft = (closesAt) => (closesAt ? Math.max(0, Math.ceil((Date.parse(closesAt) - now()) / 1000)) : 0);
/**
 * Returns `true` when team `t` has opened voting and still has time remaining.
 * @param {{ opened_at?: string | null, closes_at?: string | null } | null | undefined} t - Team object.
 * @returns {boolean}
 */
export const isOpen = (t) => !!(t && t.opened_at && secondsLeft(t.closes_at) > 0);

// Poll fn every ms (+ random jitter so 400 phones don't hit the server in lockstep). Pauses when hidden.
/**
 * React hook that polls `fn()` every `ms + Math.random() * jitter` ms while `enabled` is true and the tab is visible,
 * triggering an immediate re-poll when `visibilitychange` restores visibility.
 *
 * @template T
 * @param {() => Promise<T>} fn - Async fetch callback.
 * @param {number} ms - Base poll interval in milliseconds.
 * @param {number} [jitter=0] - Maximum random jitter in milliseconds added to each delay.
 * @param {boolean} [enabled=true] - Whether polling is active.
 * @returns {[T | null, Error | null, () => Promise<void>]} Tuple of `[data, error, refresh]`.
 */
export function usePoll(fn, ms, jitter = 0, enabled = true) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const tickRef = useRef(async () => {});
  useEffect(() => {
    if (!enabled) return;
    let timer, alive = true;
    const tick = async () => {
      clearTimeout(timer);
      if (!document.hidden) {
        try { const d = await fnRef.current(); if (alive) { setData(d); setError(null); } }
        catch (e) { if (alive) setError(e); }
      }
      if (alive) timer = setTimeout(tick, ms + Math.random() * jitter);
    };
    tickRef.current = tick;
    const onVis = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVis);
    tick();
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [ms, jitter, enabled]);
  const refresh = useCallback(() => tickRef.current(), []);
  return [data, error, refresh];
}

/** Re-renders the component every `ms` milliseconds (default 250 ms) for live countdown displays. */
export function useNow(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => { const i = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(i); }, [ms]);
  return now();
}

const NAVY = '#03314f', GOLD = '#a8742f';
/**
 * Branded QR ("Leaf" style): soft square modules in navy, leaf-shaped finder eyes with gold centres,
 * 2-module quiet zone. Level H (30% recovery). Returns an SVG string sized to its container.
 * @param {string} text - The URL or text to encode.
 * @returns {string} Inline SVG markup.
 */
export function qrSvg(text) {
  const qr = qrcode(0, 'H'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(), q = 2, S = n + 2 * q;
  const inEye = (r, col) => (r < 7 && col < 7) || (r < 7 && col >= n - 7) || (r >= n - 7 && col < 7);
  let dots = '';
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++)
    if (qr.isDark(r, col) && !inEye(r, col))
      dots += `<rect x="${col + q + .08}" y="${r + q + .08}" width=".84" height=".84" rx=".26"/>`;
  const leaf = ([r, col]) => { const x = col + q, y = r + q; return `<path fill="${NAVY}" fill-rule="evenodd" d="M${x} ${y}h4.5a2.5 2.5 0 0 1 2.5 2.5v4.5h-4.5a2.5 2.5 0 0 1 -2.5 -2.5z M${x + 1} ${y + 1}v3.5a1.5 1.5 0 0 0 1.5 1.5h3.5v-3.5a1.5 1.5 0 0 0 -1.5 -1.5z"/>` +
    `<path fill="${GOLD}" d="M${x + 2} ${y + 2}h2a1 1 0 0 1 1 1v2h-2a1 1 0 0 1 -1 -1z"/>`; };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" style="display:block;width:100%;height:auto">` +
    `<rect width="${S}" height="${S}" fill="#fff"/><g fill="${NAVY}">${dots}</g>${[[0, 0], [0, n - 7], [n - 7, 0]].map(leaf).join('')}</svg>`;
}
// The code in a navy frame with a label underneath (projector: "Scan to vote"; jury cards: the judge's name, escaped
// by the caller). Sized in em, so the container's font-size sets the label size; inline styles so it prints anywhere.
/**
 * Wraps a QR code in the navy frame with a label underneath.
 * @param {string} svg - Inline SVG markup from {@link qrSvg}.
 * @param {string} label - HTML placed under the code. Not escaped here: the caller must escape any user text (for example a judge's name).
 * @returns {string} HTML string with inline styles, so it also prints correctly.
 */
export const qrFrame = (svg, label) =>
  `<div style="background:${NAVY};border-radius:1.2em;padding:.5em .5em 0;line-height:0"><div style="background:#fff;border-radius:.8em;padding:.4em">${svg}</div>` +
  `<div style="line-height:1.15;padding:.6em .4em .7em;color:#fff;font-weight:800;letter-spacing:.1em;text-transform:uppercase;text-align:center">${label}</div></div>`;
/**
 * Builds the absolute address of a page that sits next to the current one, such as `jury.html`.
 * @param {string} [p=''] - Page name or relative path. Empty gives the folder address of the current page.
 * @returns {string} Absolute URL.
 */
export const pageUrl = (p = '') => new URL('./' + p, location.href).href;

/**
 * Hook that returns the best-known public base URL for QR and jury links.
 * On the laptop server, polls `/public-url` every 5 s to track the Cloudflare tunnel address.
 * Falls back to this page's own address if the tunnel is not yet available or the internet is down.
 */
export function usePublicBase() {
  const [base, setBase] = useState(pageUrl());
  useEffect(() => {
    if (!laptop) return;
    let alive = true;
    const tick = async () => {
      try { const r = await (await fetch(pageUrl('public-url'), { cache: 'no-store' })).json(); if (alive) setBase(r.url ? r.url + '/' : pageUrl()); } catch {}
    };
    tick();
    const id = setInterval(tick, 5000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return base;
}

/**
 * Applies the event's brand colours to the page by setting CSS custom properties
 * `--brand` and `--gold` on `document.documentElement`.
 * @param {object|null} ev - Event row (requires `color_primary` and `color_accent`). No-op if falsy.
 */
export function applyBrand(ev) {
  if (!ev) return;
  const r = document.documentElement.style;
  if (ev.color_primary) r.setProperty('--brand', ev.color_primary);
  if (ev.color_accent) r.setProperty('--gold', ev.color_accent);
  loadBranding(ev.brand_rev);
}

// Logos (host page, "Logos"): fetched once, and again only when the event's brand_rev changes, so the files never
// ride on the per-second poll. A failed fetch is retried on the next poll; until then the last logos stay up.
let brand = { rev: null, logos: [] }, loadingRev = null, brandReady = Promise.resolve();
const brandListeners = new Set();
/**
 * Fetches the logos with `get_branding` when the event's `brand_rev` is new, and tells every {@link useLogos} hook.
 * Does nothing when `rev` is missing, already loaded or already being fetched, so the per-second poll never
 * downloads logo files. A failed fetch is ignored; the next poll tries again and the last logos stay on screen.
 * @param {number | null | undefined} rev - `brand_rev` from `get_state`, `get_results` or `jury_get`.
 * @returns {Promise<void>} Resolves when the fetch in progress has finished.
 */
export function loadBranding(rev) {
  if (rev == null || rev === brand.rev || rev === loadingRev) return brandReady;
  loadingRev = rev;
  brandReady = rpc('get_branding')
    .then((b) => { brand = b; brandListeners.forEach((f) => f(b)); })
    .catch(() => {})
    .finally(() => { if (loadingRev === rev) loadingRev = null; });
  return brandReady;
}
// For one-off uses (Excel record, printed jury cards): the logos as they are now, fetched if not loaded yet.
/**
 * Returns the logos as they are now, fetching them first if no page has loaded them yet.
 * Used for one-off outputs (Excel record, printed jury cards).
 * @returns {Promise<Array<{ id: number, name: string, group_label: string, size: 'normal' | 'large', aspect: number, src: string }>>}
 *   Logos in display order. `src` is a site path (built-in logo) or a `data:` URL (uploaded logo). Empty if the fetch failed.
 */
export async function currentLogos() {
  if (brand.rev == null) await rpc('get_branding').then((b) => { brand = b; }).catch(() => {});
  return brand.logos;
}
/**
 * React hook that returns the current logo list and re-renders when `loadBranding` brings a new one.
 * @returns {Array<{ id: number, name: string, group_label: string, size: 'normal' | 'large', aspect: number, src: string }>}
 *   Logos in display order (empty until the first fetch finishes).
 */
export function useLogos() {
  const [b, setB] = useState(brand);
  useEffect(() => { brandListeners.add(setB); setB(brand); return () => brandListeners.delete(setB); }, []);
  return b.logos;
}
// Neighbouring logos with the same heading form one group; '' = a group with no heading.
/**
 * Splits the logo list into groups: neighbouring logos with the same `group_label` share one group.
 * An empty label means a group with no heading.
 * @param {Array<{ group_label: string }>} logos - Logos in display order.
 * @returns {Array<{ label: string, logos: object[] }>} Groups in the same order.
 */
export function groupLogos(logos) {
  const groups = [];
  for (const l of logos) {
    const g = groups.at(-1);
    if (g && g.label === l.group_label) g.logos.push(l); else groups.push({ label: l.group_label, logos: [l] });
  }
  return groups;
}
// Similar visual weight whatever the shape (height ∝ 1/√aspect); Large gets about twice the area.
/**
 * Relative height for a logo, so logos of different shapes look equally big.
 * Height is proportional to 1 / sqrt(aspect); a Large logo gets 1.45 times that (about twice the area).
 * @param {{ size: 'normal' | 'large', aspect: number | string }} l - Logo with its width / height ratio.
 * @returns {number} Weight to multiply by a base height.
 */
export const logoWeight = (l) => (l.size === 'large' ? 1.45 : 1) / Math.sqrt(+l.aspect || 1);
