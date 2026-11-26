// API calls, device id, server clock, polling — shared by every page.
import { useEffect, useRef, useState, useCallback } from 'react';
import qrcode from 'qrcode-generator';

const { SUPABASE_URL = '', SUPABASE_KEY = '' } = window.PP_CONFIG || {};
export const configured = !!SUPABASE_URL && !SUPABASE_URL.includes('YOUR-PROJECT');
export const laptop = SUPABASE_KEY === 'local'; // served by local/server.mjs (address can change) vs the online site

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
export const now = () => Date.now() + offset;
export async function timed(fn, args) {
  const t0 = Date.now();
  const r = await rpc(fn, args);
  const t1 = Date.now();
  if (t1 - t0 <= bestRtt + 50) { bestRtt = Math.min(bestRtt, t1 - t0); offset = Date.parse(r.now) - (t0 + t1) / 2; }
  return r;
}
export const secondsLeft = (closesAt) => (closesAt ? Math.max(0, Math.ceil((Date.parse(closesAt) - now()) / 1000)) : 0);
export const isOpen = (t) => !!(t && t.opened_at && secondsLeft(t.closes_at) > 0);

// Poll fn every ms (+ random jitter so 400 phones don't hit the server in lockstep). Pauses when hidden.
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

// Re-render every `ms` (for countdowns between polls).
export function useNow(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => { const i = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(i); }, [ms]);
  return now();
}

// Branded QR (the "Leaf" style the organisers picked): soft square modules in navy, leaf-shaped finder eyes with gold
// centres, and a 2-module quiet zone inside the code. Plain centre (no logo): every module is kept. Level H (30% recovery)
// was kept as is; the style was checked with the ZXing decoder at several sizes and with blur.
const NAVY = '#03314f', GOLD = '#a8742f';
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
export const qrFrame = (svg, label) =>
  `<div style="background:${NAVY};border-radius:1.2em;padding:.5em .5em 0;line-height:0"><div style="background:#fff;border-radius:.8em;padding:.4em">${svg}</div>` +
  `<div style="line-height:1.15;padding:.6em .4em .7em;color:#fff;font-weight:800;letter-spacing:.1em;text-transform:uppercase;text-align:center">${label}</div></div>`;
export const pageUrl = (p = '') => new URL('./' + p, location.href).href;

// Laptop mode: the laptop also has a public internet address (a Cloudflare tunnel), so phones on mobile data or any
// other wifi can open the QR / jury links. Ask for it every few seconds (it appears ~15 s after start and can change
// if the tunnel restarts); until then, and if the internet is down, links use this page's own (wifi) address.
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
export async function currentLogos() {
  if (brand.rev == null) await rpc('get_branding').then((b) => { brand = b; }).catch(() => {});
  return brand.logos;
}
export function useLogos() {
  const [b, setB] = useState(brand);
  useEffect(() => { brandListeners.add(setB); setB(brand); return () => brandListeners.delete(setB); }, []);
  return b.logos;
}
// Neighbouring logos with the same heading form one group; '' = a group with no heading.
export function groupLogos(logos) {
  const groups = [];
  for (const l of logos) {
    const g = groups.at(-1);
    if (g && g.label === l.group_label) g.logos.push(l); else groups.push({ label: l.group_label, logos: [l] });
  }
  return groups;
}
// Similar visual weight whatever the shape (height ∝ 1/√aspect); Large gets about twice the area.
export const logoWeight = (l) => (l.size === 'large' ? 1.45 : 1) / Math.sqrt(+l.aspect || 1);
