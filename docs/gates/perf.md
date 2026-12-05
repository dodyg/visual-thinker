# Performance gate (P5-03)

Run with `$env:VT_PERF=1; npx playwright test e2e/perf.spec.ts` (alone: it is timing-sensitive and skipped by default). Measured 2026-11-29 on the development machine (Windows 11, ARM64, 60 Hz display). Spec section 12 targets in the
right column.

## Pan, zoom and edits: `e2e/perf.spec.ts` (Chrome, Vite preview, boards from `e2e/fixtures/generate.ts`)

Mixed boards: shapes (65%), notes (15%), connectors (20%), 1,000 and 3,000 items, all nodes rendered. A scripted 3 s pan
and 2 s zoom send one wheel event per animation frame; frame times come from `requestAnimationFrame`.

| | 1,000 items | 3,000 items | Target |
| --- | --- | --- | --- |
| Pan frame p95 | 16.7 ms | 16.7-16.8 ms | 16.7 / 33 ms |
| Zoom frame p95 | 16.8 ms | 33.4 ms | 16.7 / 33 ms |
| Worst single frame while zooming | 50 ms | 50 ms | none |
| Edit to React commit, p50 / p95 | 6.7 / 11 ms | 12-16 / 19 ms | at most 16 ms per keystroke at 1,000 |
| Edit to second following frame, p50 / p95 | 36 / 40 ms | 72-80 / 85-94 ms | (two frames at best) |
| Board load (store to first node) | 1.8 s | 2.7 s | none |

Frame times are quantized to the 16.7 ms refresh, so "16.8" is one frame. The test allows 0.5 ms of timer jitter.

Reading: at 1,000 items every target is met. At 3,000 pan and zoom meet 33 ms, but a single edit takes about five frames
to reach the screen (the commit itself is 12-16 ms); typing in a 3,000-item board will feel slower than at 1,000. The
plan's levers (`onlyRenderVisibleElements`, LRU text layout cache, no shadows while panning) were not needed for the
stated targets and have not been applied; apply them first if 3,000-item typing needs to improve.

## Startup and memory: `scripts/perf-desktop.ps1` (the real app)

| | Result | Target |
| --- | --- | --- |
| Startup, process start to the page's first paint, Release build, 5 runs | 885-1180 ms, median **898 ms** | under 2 s |
| Host process working set, 1,000 shapes | 74 MB | |
| Whole process tree (app + 6 WebView2 processes), working set, empty board | 472 MB | |
| Whole process tree, working set, 1,000 shapes | 619 MB | under 400 MB |
| Whole process tree, **private memory**, empty board / 1,000 shapes | 200 / 344 MB | under 400 MB |

Reading: the plan does not say what "working set" includes. Counting only memory private to the processes, the app with
1,000 items is 344 MB, under 400 MB. The working set summed over all processes is 619 MB because it counts shared WebView2
pages in each process and the empty-board baseline is already 472 MB; 1,000 items add about 147 MB. If the target means
the summed working set, it is **not met** and the baseline is WebView2's, not the app's.

Not measured: startup of the packaged (MSIX, ReadyToRun) build (P5-05), and 1,000 items placed by the debug service are
shapes only (no notes or connectors) in the memory run.

## Sustained shape-label typing in the desktop app

Measured 2026-12-04 in the Release build on Windows ARM64, Snapdragon X Elite X1E78100, 1920 × 1200 at 60 Hz,
WebView2 158.0.4370.45. The benchmark opened temporary board files generated from the same mixed fixtures as
the browser benchmark (65% shapes, 15% notes, 20% connectors). It double-clicked a visible rectangle and
typed into its rich-text editor. The editor's contents matched the expected text after every burst.

Each board received three 64-character bursts after warmup. The driver sent one trusted keydown and keyup pair
every 150 ms through the WebView2 debugging protocol, independently of acknowledgement. A burst took about
9.45 s to send. The driver waited for outstanding frames between bursts. Percentiles below pool 192 keys per board.

| Time from keydown | 1,000 items, median / p95 | 3,000 items, median / p95 |
| --- | ---: | ---: |
| Editor receives its input event | 4.2 / 7.1 ms | 12.11 / 30.30 s |
| WebView2 Event Timing duration through presentation | 104 / 128 ms | 21.34 / 38.65 s |
| Second animation-frame callback after input | 96.9 / 111.0 ms | 35.62 / 42.02 s |

WebView2 reported presentation durations for all 384 keys, rounded to 8 ms. Multiple keys can share a presented
frame. The animation-frame callback is a separate scheduling measurement. Both metrics start at the injected
keyboard event timestamp and exclude physical keyboard and display hardware.

At 3,000 items, the final character reached the editor 20.5–32.8 s after it was sent across the three bursts.
The 38.65 s p95 includes accumulated waiting behind earlier edits. The earlier Chrome benchmark applied one
label change directly to the store and waited between edits. It did not exercise sustained keyboard input.

In a separate control run, each of 12 characters finished rendering before the next was sent. Median keydown-to-presentation time was **80 ms** at 1,000 items (range up to 88 ms) and **416 ms** at 3,000 items (up to 440 ms). The latter already exceeds the sustained test’s 150 ms inter-key interval. A CPU or rendering profile would be needed to attribute that cost to a particular component.

To reproduce on Windows, close any open VisualThinker instance, build the desktop project in Release, then run
`node scripts/desktop-typing.mjs` from `src/VisualThinker.Desktop/frontend`. Use `--isolated` to wait for the
second frame and an additional 200 ms between keys. The script writes per-key timings to `test-results/perf/`.
