// minimap check: node minimap.mjs <url> <stop> <prefix> — shot at the stop, click the minimap at (fx, fy), shot, open the area map, shot
import { createRequire } from 'node:module';
const require = createRequire('/Users/jaredcosulich/workspace/market-simulator/node_modules/');
const { chromium } = require('playwright');
const [url, stop, pre] = process.argv.slice(2); const FX = +(process.env.FX || 0.3), FY = +(process.env.FY || 0.7);
const b = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--window-size=1500,950'] });
const p = await (await b.newContext({ viewport: null })).newPage(); const errs = [];
p.on('pageerror', x => errs.push(x.message));
await p.goto(url + '?r=' + Math.random() + '#stop=' + stop); await p.waitForTimeout(16000);
await p.screenshot({ path: pre + '-0.png' });
const r = await p.evaluate(() => { const e = document.querySelector('.walkmap').getBoundingClientRect(); return [e.left, e.top, e.width, e.height]; });
await p.mouse.click(r[0] + r[2] * FX, r[1] + r[3] * FY); await p.waitForTimeout(3500);
await p.screenshot({ path: pre + '-1.png' });
await p.click('.walkmap .wm-x'); await p.waitForTimeout(1500);
await p.screenshot({ path: pre + '-2.png' });
console.log('errors', JSON.stringify(errs), 'map box', r.map(Math.round));
await b.close();
