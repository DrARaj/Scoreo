// Shared visual pieces: brochure waves, masthead, toast, live counter, entry motion.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import CountUp from './bits/CountUp.jsx';
import { useLogos, groupLogos, logoWeight } from './lib/api.js';

gsap.registerPlugin(useGSAP);
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A periodic sine path two periods wide, so translating it by -50% loops seamlessly.
function wavePath(y, amp, period, phase, close) {
  let d = '';
  for (let x = 0; x <= period * 2; x += 30) {
    const yy = y + Math.sin((x / period) * Math.PI * 2 + phase) * amp;
    d += (x ? ' L' : 'M') + x + ' ' + yy.toFixed(1);
  }
  return close ? d + ` L${period * 2} ${close} L0 ${close} Z` : d;
}

// The brochure's navy + gold swoosh. `fill` = colour of what's below the edge.
export function Waves({ className = 'bottom', fill = 'var(--paper)', gold = 'var(--gold)', h = 120 }) {
  const ref = useRef(null);
  useGSAP(() => {
    const [back, line, front] = ref.current.querySelectorAll('[data-w]');
    const len = line.getTotalLength();
    gsap.fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut' });
    if (reduced()) return;
    gsap.to(back, { xPercent: -50, duration: 26, ease: 'none', repeat: -1 });
    gsap.to([line, front], { xPercent: -50, duration: 18, ease: 'none', repeat: -1 });
  }, { scope: ref });
  return (
    <svg ref={ref} className={`waves ${className}`} viewBox={`0 0 1440 ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path data-w d={wavePath(h * 0.42, h * 0.16, 1440, 1.2, h)} fill="var(--petrol)" opacity=".55" />
      <path data-w d={wavePath(h * 0.55, h * 0.2, 1440, 0, 0)} fill="none" stroke={gold} strokeWidth="3" />
      <path data-w d={wavePath(h * 0.62, h * 0.2, 1440, 0, h)} fill={fill} />
    </svg>
  );
}

// Brochure page foot: navy band with the gold swoosh on its upper edge.
// `text`: the footer line from the host page ("Event, branding and scoring"); empty = no line.
export function Footer({ text }) {
  return (
    <footer className="foot">
      <Waves className="top" fill="var(--brand)" h={90} />
      {text && <div className="wrap center small">{text}</div>}
    </footer>
  );
}

// Who is behind the challenge: the logos from the host page, grouped under their headings.
// Each logo's height is set from its shape (∝ 1/√aspect) so all carry similar visual weight, whatever their proportions;
// a Large logo gets about twice the area (logoWeight in lib/api.js).
// The built-in sghi.svg is redrawn from the competition poster (no original file was available).

// Gold-rimmed shell holding a paper plate. Arrives once (plate rises, logos settle one by one, a gold glint sweeps across);
// the glint sweeps again whenever `replay` changes, or slowly forever with `loop`. The logos always stay on one row.
export function Credits({ labels = true, replay, loop, className = '' }) {
  const ref = useRef(null);
  const arrived = useRef(false);
  const logos = useLogos();
  const groups = groupLogos(logos);
  useGSAP(() => {
    if (reduced() || !logos.length) return; // logos arrive a moment after the page: the entrance waits for them
    // 560% of the sheen's own width carries it fully past the right edge; 420% parked it over the last logo
    const sweep = { xPercent: 560, duration: 1.6, ease: 'power2.inOut', ...(loop && { repeat: -1, repeatDelay: 9 }) };
    if (arrived.current) { gsap.fromTo('.sheen', { xPercent: 0, skewX: -18 }, { ...sweep, delay: 0.5 }); return; }
    arrived.current = true;
    gsap.timeline()
      .from(ref.current, { y: 18, scale: 0.97, autoAlpha: 0, duration: 1, ease: 'expo.out' })
      .from('img, figcaption', { y: 16, autoAlpha: 0, duration: 0.9, stagger: 0.07, ease: 'expo.out' }, '-=0.7')
      .fromTo('.sheen', { xPercent: 0, skewX: -18 }, sweep, '-=0.5');
  }, { scope: ref, dependencies: [replay, logos.length > 0] });
  // More logos than the space was designed for (narrow phones, many partners): shrink the whole plate to fit its box
  // instead of cutting logos off. Every size inside is in em, so one font-size scales it all.
  const key = logos.map((l) => l.id + l.size + l.aspect + l.group_label).join();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = '';
      const core = el.firstElementChild, cs = getComputedStyle(core);
      // the groups' layout widths only: the moving glint and the entrance animation must not count
      const need = [...core.children].filter((c) => c.tagName === 'FIGURE').reduce((n, f) => n + f.offsetWidth, 0)
        + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      if (need > core.clientWidth + 1)
        el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * core.clientWidth / need * 0.98).toFixed(2) + 'px';
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [key, labels]);
  if (!logos.length) return null; // no logos on the host page: no plate
  return (
    <div ref={ref} className={`credits ${className}`}>
      <div className="credits-core">
        {groups.map((g) => (
          <figure key={g.logos[0].id} className={`cr-group ${g.label ? 'org' : ''}`}>
            {/* an empty caption line on unlabelled groups keeps every logo row on the same level */}
            {labels && <figcaption aria-hidden={!g.label || undefined}>{g.label || ' '}</figcaption>}
            <div className="cr-logos">
              {g.logos.map((l) => (
                <img key={l.id} src={l.src} alt={l.name}
                  style={{ height: logoWeight(l).toFixed(3) + 'em', width: (logoWeight(l) * l.aspect).toFixed(3) + 'em' }} />
              ))}
            </div>
          </figure>
        ))}
        <i className="sheen" aria-hidden="true" />
      </div>
    </div>
  );
}

// `compact`: one slim row of logos and a one-line title, for the moments a phone needs its screen for voting.
// `round`: the round label from the host page; empty = no label.
export function Masthead({ title, sub, round, wide, compact }) {
  const ref = useRef(null);
  useGSAP(() => {
    if (reduced()) return; // "reduce motion" on: the title is simply there (the entrance used to leave it hidden)
    gsap.from('.mast-title > *', { y: 14, autoAlpha: 0, duration: .6, stagger: .08, delay: .3, ease: 'power3.out' });
  }, { scope: ref });
  return (
    <header className={compact ? 'mast compact' : 'mast'} ref={ref}>
      <div className={`wrap ${wide ? 'wide' : ''}`}>
        <div className="mast-row"><Credits labels={!compact} /><div className="mast-title"><strong>{title}</strong>{!compact && <span>{sub}</span>}{round && <em className="round">{round}</em>}</div></div>
      </div>
      <Waves />
    </header>
  );
}

// Toasts slide up from the bottom and leave the same way.
export function toast(msg, err) {
  let host = document.querySelector('.toast-host');
  if (!host) { host = Object.assign(document.createElement('div'), { className: 'toast-host' }); document.body.append(host); }
  const t = Object.assign(document.createElement('div'), { className: 'toast' + (err ? ' err' : ''), textContent: msg, role: 'status' });
  host.append(t);
  gsap.fromTo(t, { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .35, ease: 'power3.out' });
  gsap.to(t, { y: 24, autoAlpha: 0, duration: .3, ease: 'power3.in', delay: 3.6, onComplete: () => t.remove() });
}

// Number that springs from its previous value to the new one (react-bits CountUp).
export function Live({ value, duration = 0.8, className }) {
  const prev = useRef(0);
  const from = prev.current;
  useEffect(() => { prev.current = value; }, [value]);
  return <CountUp key={value} from={from} to={Number(value) || 0} duration={duration} className={className} />;
}

// Re-run an entrance whenever `k` changes: content arrives from the right (the house direction).
export function useEnter(k, opts = {}) {
  const ref = useRef(null);
  useGSAP(() => {
    if (!ref.current) return;
    const items = ref.current.querySelectorAll('[data-in]');
    gsap.fromTo(items.length ? items : ref.current,
      { x: opts.x ?? 48, y: opts.y ?? 0, autoAlpha: 0 },
      { x: 0, y: 0, autoAlpha: 1, duration: reduced() ? 0.01 : 0.55, stagger: 0.07, ease: 'power4.out' });
  }, { scope: ref, dependencies: [k], revertOnUpdate: true });
  return ref;
}

export function Ring({ left, total = 60, size = 'sm' }) {
  // added time (+30 s) can push `left` past `total`: the ring then refills to full and drains from there
  const peak = useRef(total);
  if (left > peak.current) peak.current = left;
  const off = 100 - Math.min(100, (left / peak.current) * 100);
  return (
    <div className={`ring-${size}`} role="timer" aria-label={`${left} seconds left`}>
      <svg viewBox="0 0 100 100"><circle className="trk" cx="50" cy="50" r="42" />
        <circle className="arc" cx="50" cy="50" r="42" pathLength="100" strokeDasharray="100" strokeDashoffset={off}
          style={left <= 10 ? { stroke: '#e0533f' } : undefined} /></svg>
      <b>{left}</b>
    </div>
  );
}
