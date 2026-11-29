/* global document, DataTransfer, DragEvent, Image */
// Drives the REAL desktop window over the WebView2 debugging port (see scripts/desktop-smoke.ps1) and fails on any
// console error, including Content-Security-Policy violations (P5-04). It draws shapes, drops a PNG through the host's
// image import, runs Tidy up (the layout runs in a Web Worker) and exports a PNG.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const port = process.argv[2] ?? "9222";
const out = process.argv[3] ?? "test-results/desktop-smoke";
mkdirSync(out, { recursive: true });

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser.contexts()[0].pages()[0];
const problems = [];
// The window has already loaded when we attach; Log.enable and Runtime.enable replay what it logged so far (the page
// must not be reloaded: that breaks the host's RPC session for this view).
const cdp = await browser.contexts()[0].newCDPSession(page);
cdp.on("Log.entryAdded", ({ entry }) => {
  if (entry.level === "error" || entry.level === "warning") problems.push(`${entry.source} ${entry.level}: ${entry.text.slice(0, 300)}`);
});
cdp.on("Runtime.consoleAPICalled", (e) => {
  if (e.type === "error" || e.type === "warning") problems.push(`console ${e.type}: ${e.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
});
cdp.on("Runtime.exceptionThrown", (e) => problems.push(`exception: ${e.exceptionDetails.text} ${(e.exceptionDetails.exception?.description ?? "").slice(0, 300)}`));
const requests = [];
cdp.on("Network.requestWillBeSent", (e) => requests.push(e.request.url));
await cdp.send("Network.enable");
await cdp.send("Log.enable");
await cdp.send("Runtime.enable");
await page.waitForFunction(() => document.querySelector(".react-flow") !== null, null, { timeout: 15000 });
await page.waitForTimeout(1500);

const box = await page.locator(".react-flow").boundingBox();
// A three-step flowchart from the keyboard.
await page.keyboard.press("r");
await page.mouse.click(box.x + 300, box.y + 150);
await page.keyboard.type("Start");
await page.keyboard.press("Control+ArrowDown");
await page.keyboard.type("Middle");
await page.keyboard.press("Control+ArrowDown");
await page.keyboard.type("End");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// An image through the host's re-encode, shown from a blob: URL (img-src).
await page.evaluate(async ([x, y]) => {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 90;
  const g = c.getContext("2d");
  g.fillStyle = "#3366cc";
  g.fillRect(0, 0, 160, 90);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  const dt = new DataTransfer();
  dt.items.add(new File([blob], "smoke.png", { type: "image/png" }));
  const t = document.querySelector(".react-flow");
  const init = { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true };
  t.dispatchEvent(new DragEvent("dragover", init));
  t.dispatchEvent(new DragEvent("drop", init));
}, [box.x + 800, box.y + 300]);
await page.waitForSelector("[data-testid^=image-]", { timeout: 25000 }).catch(async () => {
  const dbg = await page.evaluate(() => ({ nodes: document.querySelectorAll(".react-flow__node").length, images: document.querySelectorAll("[data-testid^=image-]").length, types: [...document.querySelectorAll(".react-flow__node")].map((n) => n.className.match(/react-flow__node-(\w+)/)?.[1]) }));
  console.error(JSON.stringify(dbg));
  const toasts = await page.locator("[data-sonner-toast]").allTextContents();
  console.error(["no image appeared; toasts: " + JSON.stringify(toasts), "console so far:", ...problems].join(String.fromCharCode(10)));
  await page.screenshot({ path: `${out}/failed.png` });
  await browser.close();
  process.exit(1);
});
const imageOk = await page.evaluate(async () => {
  const el = document.querySelector("[data-testid^=image-] image");
  const i = new Image();
  i.src = el.getAttribute("href");
  await i.decode();
  return i.naturalWidth === 160 && i.naturalHeight === 90;
});

// Tidy up needs the layout worker.
await page.keyboard.press("Escape");
await page.locator("[data-testid^=shape-]").first().click();
await page.keyboard.press("Control+Shift+L");
await page.waitForTimeout(1500);
const tidied = await page.evaluate(() => document.querySelectorAll("[data-testid^=shape-]").length);

const fontsOk = await page.evaluate(async () => {
  await document.fonts.ready;
  return [...document.fonts].every((f) => ["Inter", "IBM Plex Sans Arabic", "Caveat"].includes(f.family.replace(/["']/g, "")));
});
await page.screenshot({ path: `${out}/window.png` });
await browser.close();

// Every request the page made stayed inside the app (custom scheme, blob, data): none went to the network.
const external = requests.filter((u) => !/^(app|blob|data):/i.test(u));
const failures = [];
if (external.length) failures.push(`the page requested: ${external.slice(0, 5).join(", ")}`);
if (!imageOk) failures.push("the dropped image did not load from its blob: URL");
if (tidied < 3) failures.push(`expected 3 shapes after tidy, found ${tidied}`);
if (!fontsOk) failures.push("a font other than ours is loaded");
failures.push(...problems);
console.log(JSON.stringify({ imageOk, shapes: tidied, fontsOk, consoleProblems: problems.length, pageRequests: requests.length, externalRequests: external.length }));
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
