// Projector-only WebGL background: ShaderGradient waves in ACIES navy + gold.
// Loaded lazily so the phone pages never download three.js.
import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react';

const BASE = {
  // wide "water" framing: a big navy wave with a gold rim, like the brochure's swoosh
  type: 'waterPlane', animate: 'on', lightType: '3d', grain: 'off', brightness: 0.55, // built-in grain is a fixed, heavy halftone; screen.css adds a fine one
  cAzimuthAngle: 180, cPolarAngle: 80, cDistance: 5, cameraZoom: 1,
  positionX: 0, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0,
  uAmplitude: 1, uFrequency: 5.5, reflection: 0.1,
  // the 3d light darkens blues and saturates warm colours, so inputs are brighter/paler than the brochure swatches
  color1: '#2a6bb0', color2: '#0a2f52', color3: '#d9c4a0',
};
// the background reacts to the show: calm, energised, urgent, golden reveal
export const MOODS = {
  // strength/brightness stay low: above ~3.2 the champagne blows out to neon yellow on the projector
  idle:        { uSpeed: 0.1,  uStrength: 2.6, uDensity: 1.1 },
  voting:      { uSpeed: 0.26, uStrength: 3,   uDensity: 1.2, color1: '#3a7cc2' },
  urgent:      { uSpeed: 0.45, uStrength: 3.2, uDensity: 1.3, color3: '#d08a6a' },
  reveal:      { uSpeed: 0.18, uStrength: 3.1, uDensity: 1.1, brightness: 0.65 },
  leaderboard: { uSpeed: 0.12, uStrength: 2.8, uDensity: 1.1 },
};

export default function ShaderBg({ mood = 'idle' }) {
  return (
    <ShaderGradientCanvas style={{ position: 'fixed', inset: 0, zIndex: 0 }} pixelDensity={1} fov={45} pointerEvents="none" lazyLoad={false}>
      <ShaderGradient control="props" {...BASE} {...(MOODS[mood] || MOODS.idle)} />
    </ShaderGradientCanvas>
  );
}
