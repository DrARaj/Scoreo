// Shared visual pieces: brochure waves, masthead, toast, live counter, entry motion.
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import CountUp from './bits/CountUp.jsx';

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
export function Footer() {
  return (
    <footer className="foot">
      <Waves className="top" fill="var(--brand)" h={90} />
      <div className="wrap center small">ACIES 2026 · Indian Institute of Public Health Gandhinagar</div>
    </footer>
  );
}

// Who is behind the challenge, grouped by role as the organisers credit it.
// Each logo's height is set from its shape (∝ 1/√aspect) so all carry similar visual weight, whatever their proportions;
// the last number scales that: PHG-TBI, the host, gets about twice the area of the others, ACIES (the platform) a little less.
// sghi.svg is redrawn from the competition poster (no original file was available).
export const CREDITS = [
  { role: 'Organised by', cls: 'org', logos: [
    ['brand/iiph.png', 'Indian Institute of Public Health Gandhinagar', 1.71, 1],
    ['brand/phgtbi.png', 'PHG-TBI, IIPH Gandhinagar', 2.45, 1.45],
    ['brand/sghi.svg', 'Strategic Global Health Initiatives', 1.25, 1],
  ] },
  { logos: [['brand/nsphi.png', 'Network of Schools of Public Health in India', 1.89, 1]] }, // only the organisers carry a label
  { name: 'ACIES 2026', logos: [['brand/alpha.svg', 'ACIES 2026', 1.33, 0.85]] },
];

// Gold-rimmed shell holding a paper plate. Arrives once (plate rises, logos settle one by one, a gold glint sweeps across);
// the glint sweeps again whenever `replay` changes, or slowly forever with `loop`. `names` writes ACIES 2026 under its mark.
// `only`: show just these logo files (the projector splits the credits into a left and a right plate).
export function Credits({ labels = true, names, replay, loop, only, className = '' }) {
  const groups = only ? CREDITS.map((g) => ({ ...g, logos: g.logos.filter(([src]) => only.includes(src)) })).filter((g) => g.logos.length) : CREDITS;
  const ref = useRef(null);
  const arrived = useRef(false);
  useGSAP(() => {
    if (reduced()) return;
    const sweep = { xPercent: 420, duration: 1.6, ease: 'power2.inOut', ...(loop && { repeat: -1, repeatDelay: 9 }) };
    if (arrived.current) { gsap.fromTo('.sheen', { xPercent: 0, skewX: -18 }, { ...sweep, delay: 0.5 }); return; }
    arrived.current = true;
    gsap.timeline()
      .from(ref.current, { y: 18, scale: 0.97, autoAlpha: 0, duration: 1, ease: 'expo.out' })
      .from('img, figcaption, .cr-name', { y: 16, autoAlpha: 0, duration: 0.9, stagger: 0.07, ease: 'expo.out' }, '-=0.7')
      .fromTo('.sheen', { xPercent: 0, skewX: -18 }, sweep, '-=0.5');
  }, { scope: ref, dependencies: [replay] });
  return (
    <div ref={ref} className={`credits ${className}`}>
      <div className="credits-core">
        {groups.map((g) => (
          <figure key={g.logos[0][0]} className={`cr-group ${g.cls ?? ''}`}>
            {/* an empty caption line on unlabelled groups keeps every logo row on the same level */}
            {labels && <figcaption aria-hidden={!g.role || undefined}>{g.role ?? ' '}</figcaption>}
            <div className="cr-logos">
              {g.logos.map(([src, alt, aspect, weight]) => {
                const img = <img key={src} src={src} alt={alt} style={{ height: (weight / Math.sqrt(aspect)).toFixed(3) + 'em' }} />;
                // the mark and its name are one lockup, centred on the row like every other logo
                return names && g.name ? <span key={src} className="cr-lockup">{img}<span className="cr-name" aria-hidden="true">{g.name}</span></span> : img;
              })}
            </div>
          </figure>
        ))}
        <i className="sheen" aria-hidden="true" />
      </div>
    </div>
  );
}

// `compact`: one slim row of logos and a one-line title, for the moments a phone needs its screen for voting.
export function Masthead({ title, sub, wide, compact }) {
  const ref = useRef(null);
  useGSAP(() => {
    gsap.from('.mast-title > *', { y: 14, autoAlpha: 0, duration: .6, stagger: .08, delay: .3, ease: 'power3.out' });
  }, { scope: ref });
  return (
    <header className={compact ? 'mast compact' : 'mast'} ref={ref}>
      <div className={`wrap ${wide ? 'wide' : ''}`}>
        <div className="mast-row"><Credits labels={!compact} /><div className="mast-title"><strong>{title}</strong>{!compact && <span>{sub}</span>}</div></div>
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
