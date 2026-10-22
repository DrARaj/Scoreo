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

// ACIES logo in the centre, `logo` = share of the code's width; level H (30% recovery) keeps it scannable.
// The clear tile is a whole, odd number of modules so its edges sit on the grid (no cut dots) and it is exactly centred;
// the mark keeps one module of white around it, and the code carries its own 2-module quiet zone so it scans on any
// background (see hovercode.com/blog/custom-qr-codes-for-your-brand: small centred logo, clear space, quiet zone).
export function qrSvg(text, logo = 0.3) {
  const q = qrcode(0, 'H'); q.addData(text); q.make();
  const n = q.getModuleCount(), k = 2 * Math.round((n * logo - 1) / 2) + 1;
  const c = 4, margin = 2 * c, box = k * c, at = margin + (n - k) * c / 2, pad = c; // c = cellSize in px
  return q.createSvgTag({ cellSize: c, margin, scalable: true }).replace('</svg>',
    `<rect x="${at}" y="${at}" width="${box}" height="${box}" fill="#fff"/>` +
    `<image href="${pageUrl('brand/alpha.svg')}" x="${at + pad}" y="${at + pad}" width="${box - 2 * pad}" height="${box - 2 * pad}"/></svg>`);
}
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
  r.setProperty('--brand', ev.color_primary);
  r.setProperty('--gold', ev.color_accent);
}
