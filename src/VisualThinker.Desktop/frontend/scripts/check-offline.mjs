// Fails when the built frontend contains an http(s):// URL outside license comments (spec section 12, offline).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../dist", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const exts = [".html", ".css", ".js"];
// Well-known namespace URIs that are identifiers, not network requests.
const allowed = [
  /^https?:\/\/www\.w3\.org\/\d{4}\/(svg|xlink|xmlns)/,
  /^https?:\/\/www\.w3\.org\/1999\/xhtml/,
  /^https?:\/\/www\.w3\.org\/1998\/Math\/MathML/,
  /^https?:\/\/www\.w3\.org\/XML\/1998\/namespace/,
  /^https?:\/\/www\.w3\.org\/2000\/xmlns/,
  // React Flow: documentation links inside error messages and the (hidden) attribution link; never fetched.
  /^https?:\/\/\$\{e\}flow\.dev\/error/,
  /^https?:\/\/reactflow\.dev/,
  /^https?:\/\/bit\.ly\/3cXEKWf/,
  /^https?:\/\/react\.dev\/errors/,
  /^https?:\/\/reactjs\.org\/docs\/error-decoder/,
  // elkjs (graph layout worker): EMF/ELK/XML-Schema namespace identifiers and a bundler error-message link; never fetched.
  /^https?:\/\/www\.w3\.org\/2001\/XMLSchema/,
  /^https?:\/\/www\.eclipse\.org\/(elk|emf)\//,
  /^https?:\/\/\/org\/eclipse\/emf\//,
  /^https?:\/\/rolldown\.rs\/in-depth\//,
  // features/richtext/runs.ts: the scheme prefixed to a link the user typed without one (a string, never fetched).
  /^https:\/\/\$\{t\}$/,
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (exts.some((e) => p.endsWith(e))) yield p;
  }
}

let failed = false;
try {
  for (const file of walk(root)) {
    const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of text.matchAll(/https?:\/\/[^\s"'`)<>\\]+/g)) {
      if (allowed.some((a) => a.test(m[0]))) continue;
      console.error(`offline check: ${file}: ${m[0]}`);
      failed = true;
    }
  }
} catch (e) {
  if (e.code === "ENOENT") {
    console.log("offline check: no dist folder, skipped (run the build first).");
    process.exit(0);
  }
  throw e;
}
process.exit(failed ? 1 : 0);
