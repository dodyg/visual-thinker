/* global window, requestAnimationFrame, document */
// Run from the frontend directory after building the Release desktop app.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { generateBoard } from "../e2e/fixtures/generate.ts";

const exe = resolve("../bin/Release/net11.0/VisualThinker.Desktop.exe");
const isolated = process.argv.includes("--isolated");
const port = Number(process.env.VT_TYPING_PORT ?? 19352);
const endpoint = "http://127.0.0.1:" + port;
const sample = isolated ? "review notes" : "review the next milestone and confirm the remaining dependencies";
const output = resolve("test-results/perf");
await mkdir(output, { recursive: true });

async function measure(count, dir) {
  const fixture = generateBoard({ items: count });
  assert.equal(fixture.order.length, count);
  await writeFile(join(dir, "board.json"), JSON.stringify({
    schemaVersion: 1, app: { name: "VisualThinker", version: "1.0" },
    canvas: fixture.canvas, items: Object.values(fixture.items), groups: [], assets: [],
  }));
  execFileSync("tar.exe", ["-caf", "fixture.zip", "board.json"], { cwd: dir, windowsHide: true });
  await rename(join(dir, "fixture.zip"), join(dir, "fixture.board"));
  if (await fetch(endpoint + "/json/version").then(() => true, () => false)) throw Error("Benchmark port is in use");
  const list = execFileSync("tasklist", ["/FI", "IMAGENAME eq VisualThinker.Desktop.exe", "/NH", "/FO", "CSV"], { encoding: "utf8", windowsHide: true });
  if (/VisualThinker\.Desktop\.exe/i.test(list)) throw Error("Close the existing desktop instance before benchmarking");
  const host = spawn(exe, [join(dir, "fixture.board"), "--automated"], {
    // The measured WebView must be visible for Chromium to schedule presentation frames.
    windowsHide: false,
    env: { ...process.env, VISUALTHINKER_DATA_DIR: join(dir, "data"), WEBVIEW2_USER_DATA_FOLDER: join(dir, "webview"),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + port },
  });
  const exited = new Promise(resolve => host.once("exit", resolve));
  let browser;
  try {
    for (let i = 0; i < 100; i++) {
      if (host.exitCode !== null) throw Error("Benchmark desktop process exited");
      if (await fetch(endpoint + "/json/version").then(r => r.ok, () => false)) break;
      await delay(200);
    }
    browser = await chromium.connectOverCDP(endpoint);
    const page = browser.contexts()[0].pages()[0];
    await page.bringToFront();
    const cdp = await page.context().newCDPSession(page);
    const shape = page.locator('.react-flow__node[data-id="s1"]');
    await shape.waitFor();
    await page.waitForFunction(n => document.querySelectorAll(".react-flow__node").length === n, count * 0.8);
    await page.waitForFunction(() => document.visibilityState === "visible");
    await delay(1500);
    await shape.dblclick();
    const editor = page.getByTestId("text-editor");
    await editor.waitFor();
    await page.keyboard.type(" warmup");
    await delay(2500);
    const initial = await editor.innerText();
    const batches = [];
    for (let batch = 0; batch < (isolated ? 1 : 3); batch++) {
      await editor.evaluate(el => {
        const rows = [];
        let active;
        const events = new Map();
        const record = entries => {
          for (const entry of entries) {
            if (entry.name === "keydown") events.set(entry.startTime, entry.duration);
          }
        };
        const observer = new PerformanceObserver(list => record(list.getEntries()));
        observer.observe({ type: "event", durationThreshold: 16 });
        el.addEventListener("keydown", key);
        el.addEventListener("input", input);
        function key(e) {
          if (!e.isTrusted) return;
          active = { key: e.key, start: e.timeStamp };
          rows.push(active);
        }
        function input() {
          const row = active;
          row.input = performance.now() - row.start;
          requestAnimationFrame(() => requestAnimationFrame(() => { row.frame = performance.now() - row.start; }));
        }
        window.typingSampleComplete = () => rows.length > 0 && rows.every(r => Number.isFinite(r.frame));
        window.finishTypingSample = () => {
          el.removeEventListener("keydown", key);
          el.removeEventListener("input", input);
          record(observer.takeRecords());
          observer.disconnect();
          for (const row of rows) row.eventMs = events.get(row.start) ?? null;
          return rows;
        };
      });
      // Schedule arrivals independently of acknowledgements, as on a physical keyboard.
      const start = performance.now();
      const acknowledgements = [];
      for (let i = 0; i < sample.length; i++) {
        if (!isolated) await delay(Math.max(0, start + i * 150 - performance.now()));
        const key = sample[i];
        const params = { key, code: key === " " ? "Space" : "Key" + key.toUpperCase(),
          windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), timestamp: Date.now() / 1000 };
        acknowledgements.push(cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...params, text: key }));
        acknowledgements.push(cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...params }));
        if (isolated) {
          await Promise.all(acknowledgements);
          await page.waitForFunction(() => window.typingSampleComplete());
          await delay(200);
        }
      }
      await Promise.all(acknowledgements);
      await page.waitForFunction(() => window.typingSampleComplete(), null, { timeout: 10000 });
      await delay(250); // let Event Timing deliver presentation durations for the final keys
      const rows = await page.evaluate(() => window.finishTypingSample());
      assert.equal(rows.map(r => r.key).join(""), sample);
      const incomplete = rows.filter(r => !Number.isFinite(r.frame) || !Number.isFinite(r.input));
      assert.equal(incomplete.length, 0, JSON.stringify(incomplete.slice(0, 4)));
      assert.equal(await editor.innerText(), initial + sample.repeat(batch + 1));
      batches.push(rows);
      console.log(count + " items, completed typing burst " + (batch + 1));
    }
    await page.keyboard.press("Escape");
    const rows = batches.flat();
    function stats(values) {
      const sorted = values.toSorted((a, b) => a - b);
      const q = p => {
        const value = sorted[Math.ceil(p * sorted.length) - 1];
        return value === null ? null : Math.round(value * 10) / 10;
      };
      return { p50: q(.5), p95: q(.95), max: q(1) };
    }
    const summary = { count, keys: rows.length, webview: browser.version(),
      // WebView2 omits events below its 16 ms reporting threshold. Null samples are lower
      // than every reported duration. Report a quantile only if it lands in the reported set.
      eventSamples: rows.filter(r => r.eventMs !== null).length,
      eventMs: stats(rows.map(r => r.eventMs)),
      inputMs: stats(rows.map(r => r.input)), secondFrameMs: stats(rows.map(r => r.frame)),
      intervalMs: stats(batches.flatMap(b => b.slice(1).map((r, i) => r.start - b[i].start))) };
    await writeFile(join(output, "desktop-typing-" + count + (isolated ? "-isolated" : "") + ".json"), JSON.stringify({ summary, batches }, null, 2));
    console.log(JSON.stringify(summary));
  } finally {
    await browser?.close();
    if (host.exitCode === null) host.kill();
    await exited;
  }
}

for (const count of [1000, 3000]) {
  const dir = await mkdtemp(join(tmpdir(), "vt-typing-"));
  try {
    await measure(count, dir);
  } finally {
    assert.equal(dirname(resolve(dir)), resolve(tmpdir()));
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}
