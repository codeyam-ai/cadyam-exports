// edge hand-off check: walk to the Square's south edge facing south, click "Continue into …", land on the river page
import { createRequire } from 'node:module';
const require = createRequire('/Users/jaredcosulich/workspace/market-simulator/node_modules/');
const { chromium } = require('playwright');
const b = await chromium.launch({ headless: false, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--use-angle=metal', '--window-size=1500,950'] });
const p = await (await b.newContext({ viewport: null })).newPage(); const errs = [];
p.on('pageerror', x => errs.push(x.message));
await p.goto('http://localhost:8798/harvard-walk.html?r=' + Math.random() + '#stop=2'); await p.waitForTimeout(16000);
await p.evaluate(() => document.getElementById('viz').setParams({ goto: '5,310,3.14,walk,0,0.02:77', mode: 'walk' }));
await p.waitForTimeout(3000); await p.keyboard.down('w'); await p.waitForTimeout(4000); await p.keyboard.up('w'); await p.waitForTimeout(800);
const btn = await p.evaluate(() => { const e = document.querySelector('.wm-edge'); return e && e.classList.contains('on') ? e.textContent : null; });
console.log('edge button:', btn);
await p.screenshot({ path: 'edge-0.png' });
if (btn) { await p.click('.wm-edge'); await p.waitForTimeout(18000); }
console.log('now at', p.url());
await p.evaluate(() => { window.__pose = null; document.getElementById('viz').addEventListener('viz:pose', e => window.__pose = e.detail); });
await p.waitForTimeout(1500);
console.log('pose', JSON.stringify(await p.evaluate(() => window.__pose)));
await p.screenshot({ path: 'edge-1.png' });
console.log('errors', JSON.stringify(errs));
await b.close();
