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

export function Logos() {
  return (
    <div className="logos">
      <img src="brand/alpha.png" alt="ACIES" />
      <img src="brand/iiph.png" alt="Indian Institute of Public Health Gandhinagar" />
    </div>
  );
}

export function Masthead({ title, sub, wide }) {
  const ref = useRef(null);
  useGSAP(() => {
    gsap.from('.logos, strong, span', { y: 14, autoAlpha: 0, duration: .6, stagger: .08, ease: 'power3.out' });
  }, { scope: ref });
  return (
    <header className="mast" ref={ref}>
      <div className={`wrap ${wide ? 'wide' : ''}`}>
        <div className="mast-row"><Logos /><div><strong>{title}</strong><span>{sub}</span></div></div>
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
  const off = 100 - Math.min(100, (left / total) * 100);
  return (
    <div className={`ring-${size}`} role="timer" aria-label={`${left} seconds left`}>
      <svg viewBox="0 0 100 100"><circle className="trk" cx="50" cy="50" r="42" />
        <circle className="arc" cx="50" cy="50" r="42" pathLength="100" strokeDasharray="100" strokeDashoffset={off}
          style={left <= 10 ? { stroke: '#e0533f' } : undefined} /></svg>
      <b>{left}</b>
    </div>
  );
}
