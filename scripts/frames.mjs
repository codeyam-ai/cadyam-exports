// node frames.mjs <url> <outPrefix> [count] [gapMs] [waitMs]
// Loads one page in headless Chrome and saves consecutive screenshots of it.
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out, count = "10", gap = "120", wait = "9000"] = process.argv.slice(2);
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9300 + Math.floor(Math.random() * 400);
const prof = mkdtempSync(join(tmpdir(), "frames-"));
const chrome = spawn(CH, ["--headless=new", "--use-angle=metal", "--hide-scrollbars",
  `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--window-size=1400,850", "about:blank"],
  { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    target = list.find((t) => t.type === "page");
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 850, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
await sleep(Number(wait));
for (let i = 0; i < Number(count); i++) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${out}-${String(i).padStart(2, "0")}.png`, Buffer.from(r.result.data, "base64"));
  await sleep(Number(gap));
}
ws.close(); chrome.kill();
