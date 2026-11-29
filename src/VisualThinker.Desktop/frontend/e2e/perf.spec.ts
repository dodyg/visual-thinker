import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { generateBoard } from "./fixtures/generate";

// P5-03: frame times while panning and zooming boards of 1,000 and 3,000 items, and the latency of a change to the next
// paint. Targets (spec section 12): p95 of a frame at most 16.7 ms (1,000 items) or 33 ms (3,000). Numbers go to
// test-results/perf/*.json and are copied into docs/gates/perf.md.

const OUT = "test-results/perf";

// Timing-sensitive: it fails when other work shares the machine, so it only runs on request (VT_PERF=1).
test.skip(!process.env.VT_PERF, "set VT_PERF=1 to run the performance tests");

type Stats = { frames: number; p50: number; p95: number; max: number };

async function load(page: Page, items: number) {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => "__vt" in window);
  const board = generateBoard({ items });
  const t0 = Date.now();
  await page.evaluate((b) => {
    (window as unknown as { __vt: { board: { getState: () => { load: (d: unknown) => void } } } }).__vt.board
      .getState()
      .load(b);
  }, board);
  await page.waitForSelector(".react-flow__node");
  await page.waitForTimeout(800);
  return Date.now() - t0;
}

/** Sends one wheel event per animation frame for `ms` and returns the frame-time statistics. */
async function drive(page: Page, ms: number, wheel: (i: number) => { deltaX: number; deltaY: number; ctrlKey: boolean }) {
  return page.evaluate(
    ([duration, fnSource]) => {
      const make = new Function("i", `return (${fnSource})(i)`) as (i: number) => WheelEventInit;
      const pane = document.querySelector(".react-flow__pane") as HTMLElement;
      const rect = pane.getBoundingClientRect();
      return new Promise<{ frames: number; p50: number; p95: number; max: number }>((resolve) => {
        const deltas: number[] = [];
        let last = performance.now();
        const start = last;
        let i = 0;
        const tick = (now: number) => {
          deltas.push(now - last);
          last = now;
          pane.dispatchEvent(
            new WheelEvent("wheel", {
              ...make(i++),
              clientX: rect.left + rect.width / 2,
              clientY: rect.top + rect.height / 2,
              bubbles: true,
              cancelable: true,
            }),
          );
          if (now - start < (duration as number)) requestAnimationFrame(tick);
          else {
            const sorted = deltas.slice(1).sort((a, b) => a - b);
            const pick = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
            resolve({ frames: sorted.length, p50: pick(0.5), p95: pick(0.95), max: sorted[sorted.length - 1]! });
          }
        };
        requestAnimationFrame(tick);
      });
    },
    [ms, wheel.toString()] as const,
  );
}

/**
 * Cost of a change: the time from the edit until React has committed it (`commit`: main-thread work, which a keystroke
 * must keep under one frame) and until the second following animation frame (`paint`, which is at least two frames by
 * construction), over `n` label edits of one shape.
 */
async function changeLatency(page: Page, n: number) {
  return page.evaluate(async (count) => {
    const vt = (window as unknown as {
      __vt: { board: { getState: () => { apply: (l: string, f: (d: { items: Record<string, { label?: { t: string }[] }> }) => void) => void } } };
    }).__vt;
    const commit: number[] = [];
    const paint: number[] = [];
    const channel = new MessageChannel();
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      vt.board.getState().apply("Edit text", (d) => {
        d.items["s0"]!.label = [{ t: `Step ${i}` }];
      });
      await new Promise<void>((r) => {
        channel.port1.onmessage = () => r();
        channel.port2.postMessage(0);
      });
      commit.push(performance.now() - t0);
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      paint.push(performance.now() - t0);
      await new Promise((r) => setTimeout(r, 30));
    }
    const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(f * xs.length))]!;
    return { commitP50: q(commit, 0.5), commitP95: q(commit, 0.95), paintP50: q(paint, 0.5), paintP95: q(paint, 0.95) };
  }, n);
}

/** Frame times are quantized to the display's refresh (16.7 ms at 60 Hz); allow half a millisecond of timer jitter. */
const JITTER = 0.5;

for (const [items, target] of [
  [1000, 16.7],
  [3000, 33],
] as const) {
  test(`${items} items: pan and zoom frame times, and change latency`, async ({ page }) => {
    test.setTimeout(120_000);
    mkdirSync(OUT, { recursive: true });
    const loadMs = await load(page, items);
    const pan: Stats = await drive(page, 3000, (i) => ({ deltaX: i % 120 < 60 ? 24 : -24, deltaY: i % 90 < 45 ? 12 : -12, ctrlKey: false }));
    const zoom: Stats = await drive(page, 2000, (i) => ({ deltaX: 0, deltaY: i % 60 < 30 ? -40 : 40, ctrlKey: true }));
    const latency = await changeLatency(page, 30);
    const nodes = await page.locator(".react-flow__node").count();
    const result = { items, loadMs, renderedNodes: nodes, pan, zoom, latency, targetP95: target };
    writeFileSync(`${OUT}/perf-${items}.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
    expect(pan.p95, `pan p95 at ${items} items`).toBeLessThanOrEqual(target + JITTER);
    expect(zoom.p95, `zoom p95 at ${items} items`).toBeLessThanOrEqual(target + JITTER);
    // One frame at 1,000 items; two at 3,000, where the spec only sets a frame-time target (33 ms).
    expect(latency.commitP95, "edit to React commit p95").toBeLessThanOrEqual(items <= 1000 ? 16 : 33);
  });
}
