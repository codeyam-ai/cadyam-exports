// pan test: in fly mode right-drag left, then down; screenshots before/after each (the picture should follow the hand)
import { createRequire } from 'node:module';
const require = createRequire('/Users/jaredcosulich/workspace/market-simulator/node_modules/');
const { chromium } = require('playwright');
const url = process.argv[2];
const b = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--window-size=1500,950'] });
const p = await (await b.newContext({ viewport: null })).newPage();
await p.goto(url + '?r=' + Math.random()); await p.waitForTimeout(25000);
const cx = 900, cy = 300;
for (const [name, ddx, ddy] of [['none', 0, 0], ['left', -10, 0], ['down', 0, 8]]) {
  await p.screenshot({ path: `pan-${name}-0.png` });
  await p.mouse.move(cx, cy); await p.mouse.down({ button: 'right' });
  for (let i = 1; i <= 10; i++) await p.mouse.move(cx + i * ddx, cy + i * ddy);
  await p.mouse.up({ button: 'right' }); await p.waitForTimeout(800);
  await p.screenshot({ path: `pan-${name}-1.png` });
}
await b.close();
