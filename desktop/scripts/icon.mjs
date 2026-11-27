// Draws the app icon from the ACIES alpha mark (app/public/brand/alpha.svg) on a rounded square:
// desktop/build/icon.png (512 px, installer + exe) and desktop/ui/icon.png (256 px, window).
// node scripts/icon.mjs [white|navy]
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const desk = fileURLToPath(new URL('..', import.meta.url));
const { chromium } = createRequire(join(desk, '..', 'package.json'))('@playwright/test');
const style = process.argv[2] || 'white';
const svg = readFileSync(join(desk, '..', 'app', 'public', 'brand', 'alpha.svg'), 'utf8');
const bg = style === 'navy' ? '#03314f' : '#ffffff';
const ring = style === 'navy' ? '#c9965e' : '#c9965e';
const html = '<html><body style="margin:0;background:transparent"><div style="width:512px;height:512px;border-radius:112px;background:' + bg +
  ';box-sizing:border-box;border:14px solid ' + ring + ';display:flex;align-items:center;justify-content:center">' +
  '<div style="width:400px">' + svg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"') + '</div></div></body></html>';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 512, height: 512 } });
await p.setContent(html);
const out = process.argv[3] || join(desk, 'build', 'icon.png');
mkdirSync(join(out, '..'), { recursive: true });
await p.screenshot({ path: out, omitBackground: true });
if (!process.argv[3]) {
  await p.setViewportSize({ width: 512, height: 512 });
  await p.screenshot({ path: join(desk, 'ui', 'icon.png'), omitBackground: true });
}
await b.close();
console.log('icon written: ' + out);
