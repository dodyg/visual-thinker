# Offline and security hardening (P5-04)

## Content-Security-Policy

`src/VisualThinker.Desktop/neoastra.json` (new; before it the NeoAstra defaults applied) sets:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self';
worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
```

NeoAstra 1.14.0 accepts `'unsafe-inline'` for styles and `blob:`; it refuses `'unsafe-eval'` and `*` (neither is used).
`dotnet neoastra inspect` shows the resolved policy.

**This was a real bug, found by running the real window.** The default policy is `style-src 'self'` and
`img-src 'self' data:`. In the real WebView2 window that blocked React Flow's inline styles (console errors "Applying
inline style violates the following Content Security Policy directive") and the `blob:` images used for dropped pictures:
`scripts/desktop-smoke.ps1` fails without `neoastra.json` and passes with it. Everything the browser preview and the
Playwright suites showed before this was not under that policy.

## Checks that run

| Check | How | Result |
| --- | --- | --- |
| No `http(s)://` URL in the built assets (outside known namespace identifiers) | `npm run check-offline` (part of `npm run check`) | passes |
| The real window: flowchart from the keyboard, image dropped through the host's re-encode and shown from `blob:`, Tidy up (layout worker), only our three font families loaded, zero console errors including CSP violations, and no request outside `app:`, `blob:`, `data:` | `scripts/desktop-smoke.ps1` (WebView2 debugging port on loopback, driven with Playwright over CDP) | passes |
| Process-level network use of the app and its WebView2 processes | `scripts/network-check.ps1` (samples `Get-NetTCPConnection` every 250 ms for 20 s while the smoke test runs) | the app process: none. See below for the WebView2 runtime |
| `HttpClient` and friends | banned-API analyzer (since P0) | passes |
| Board files execute nothing | links open only on Ctrl+click and only for http/https, also checked in the host's `openLink` (P4-05, P1-13); images are decoded and re-encoded to PNG by the host on import (P3-06); an opened file is not written until the first edit (P1-13) | covered by their own tests |

## Finding: the WebView2 runtime opens one HTTPS connection

The `msedgewebview2.exe` browser process (not a renderer, not our page) opens an HTTPS connection to an address in
52.98.0.0/16 (Microsoft) about half a second after the app starts, every run. The page makes no request outside the app
(CDP `Network` shows only `app:`/`blob:`/`data:` URLs, and `connect-src 'self'` would block any), so this is the runtime's
own traffic. Chromium switches that normally silence background traffic are applied (`OfflineBrowser` in `Program.cs`:
`--disable-background-networking`, `--disable-component-update`, `--disable-sync`, `--no-pings`, telemetry and SmartScreen
features off) and are visible on the process command line, but they did not stop it, and a dead proxy
(`--proxy-server`) did not either, so it is not going through Chromium's normal network stack. It may be tied to this
machine's Microsoft sign-in. I could not identify its purpose.

`network-check.ps1` therefore reports it as a warning and fails only for connections by the app process itself; use
`-StrictWebView2` to fail on it too. If "zero connections from msedgewebview2.exe children" is a hard requirement, this
needs follow-up (a firewall rule for the runtime, or a different WebView2 environment setting).

## Not done

- The run with the **network adapter disabled** (spec acceptance) has not been done: disabling the adapter would cut this
  session. Run `desktop-smoke.ps1` and `network-check.ps1` with the adapter off and record the result here.
- Resource Monitor screenshots.
- Packaged (MSIX) build: its policy is the same `neoastra.json`, but it has not been run.

Build hazard noted while doing this: `dotnet build -c Release` and `-c Debug` share `obj/neoastra`; after building one and
then the other, the page can hold the other configuration's RPC contract and every host call silently fails (the log stays
empty). If the window opens but nothing saves, rebuild with `dotnet build --no-incremental` after deleting
`frontend/dist` and `obj/neoastra`.
