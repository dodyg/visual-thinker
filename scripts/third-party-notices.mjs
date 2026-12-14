// Generates THIRD-PARTY-NOTICES.md (npm production dependencies, NuGet packages of the published app, bundled fonts)
// and fails on any license outside the allowlist. Dev-only; no network. Usage:
//   node scripts/third-party-notices.mjs [publishDir]   (default artifacts/publish, needs VisualThinker.Desktop.deps.json)
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const publish = resolve(process.argv[2] ?? join(root, "artifacts", "publish"));
// Plan P5-05 list plus EPL-2.0 (elkjs) and MS-PL (Svg.Custom), accepted by the owner 2026-11-29; both are shipped unmodified.
const ALLOWED = new Set(["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "OFL-1.1", "0BSD", "EPL-2.0", "MS-PL"]);

/** True when an SPDX expression is satisfied by the allowlist (OR: any term; AND: every term). */
export function permissive(expr) {
  const e = expr.trim().replace(/^\(|\)$/g, "");
  if (/\sOR\s/.test(e)) return e.split(/\sOR\s/).some(permissive);
  if (/\sAND\s/.test(e)) return e.split(/\sAND\s/).every(permissive);
  return ALLOWED.has(e.trim());
}

const rows = [];
const bad = [];
function add(kind, name, version, license, extra = "") {
  rows.push({ kind, name, version, license, extra });
  if (!permissive(license)) bad.push(`${kind} ${name}@${version}: ${license}`);
}

// npm: the closure of the packages whose code or styles end up in the bundle. package.json "dependencies" also holds
// build tools (tailwindcss, @tailwindcss/vite, shadcn) that never ship, so the shipped roots are listed here.
const SHIPPED_ROOTS = [
  "@neoastra/client", "@xyflow/react", "class-variance-authority", "clsx", "d3-hierarchy", "elkjs", "immer",
  "lucide-react", "nanoid", "next-themes", "radix-ui", "react", "react-dom", "sonner", "tailwind-merge",
  "tailwindcss", "tw-animate-css", "zustand",
];
const fe = join(root, "src", "VisualThinker.Desktop", "frontend");
const lock = JSON.parse(readFileSync(join(fe, "package-lock.json"), "utf8"));
const pkgs = lock.packages ?? {};
/** Resolves a dependency the way node does: nearest node_modules up the tree from the requiring package. */
function resolveDep(fromPath, name) {
  let base = fromPath;
  for (;;) {
    const cand = (base ? base + "/" : "") + "node_modules/" + name;
    if (pkgs[cand]) return cand;
    if (!base) return null;
    const i = base.lastIndexOf("/node_modules/");
    base = i < 0 ? "" : base.slice(0, i);
  }
}
const seen = new Set();
const queue = SHIPPED_ROOTS.map((n) => resolveDep("", n)).filter(Boolean);
while (queue.length) {
  const path = queue.pop();
  if (seen.has(path)) continue;
  seen.add(path);
  const p = pkgs[path];
  for (const d of Object.keys({ ...p.dependencies, ...p.optionalDependencies, ...p.peerDependencies })) {
    const r = resolveDep(path, d);
    if (r && !pkgs[r].optional) queue.push(r);
    else if (r && pkgs[r].optional && !pkgs[r].os) queue.push(r);
  }
}
for (const path of [...seen].sort()) {
  const p = pkgs[path];
  const name = path.replace(/^.*node_modules\//, "");
  const license = typeof p.license === "string" ? p.license : p.license?.type;
  add("npm", name, p.version, license ?? "UNKNOWN");
}

// NuGet: packages in the published app's deps.json, license from the package's nuspec
// (the desktop app and the MCP server are published into the same folder; each has its own deps.json)
const depsFile = join(publish, "VisualThinker.Desktop.deps.json");
if (!existsSync(depsFile)) throw new Error(`Missing ${depsFile}; run dotnet publish first.`);
const depsFiles = readdirSync(publish).filter((f) => f.endsWith(".deps.json"));
const libraries = new Map();
for (const f of depsFiles) {
  for (const [key, lib] of Object.entries(JSON.parse(readFileSync(join(publish, f), "utf8")).libraries)) libraries.set(key, lib);
}
const nuget = process.env.NUGET_PACKAGES ?? join(homedir(), ".nuget", "packages");
for (const [key, lib] of libraries) {
  if (lib.type !== "package") continue;
  const [id, version] = key.split("/");
  const dir = join(nuget, id.toLowerCase(), version);
  const nuspec = existsSync(dir) ? readdirSync(dir).find((f) => f.endsWith(".nuspec")) : undefined;
  let license = "UNKNOWN";
  if (nuspec) {
    const x = readFileSync(join(dir, nuspec), "utf8");
    license = /<license type="expression">([^<]+)</.exec(x)?.[1] ?? license;
  }
  add("NuGet", id, version, license);
}

// Fonts: one OFL file per family under fonts/licenses
const fonts = join(root, "fonts", "licenses");
const fontTexts = [];
for (const f of readdirSync(fonts).sort()) {
  add("font", f.replace(/-OFL\.txt$/, ""), "", "OFL-1.1");
  fontTexts.push(`### ${f.replace(/-OFL\.txt$/, "")}\n\n\`\`\`\n${readFileSync(join(fonts, f), "utf8").trim()}\n\`\`\`\n`);
}

if (bad.length) {
  console.error("Non-permissive or unknown licenses:\n" + bad.join("\n"));
  process.exit(1);
}

rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
const body = [
  "# Third-party notices",
  "",
  "VisualThinker is MIT licensed (see LICENSE). It includes the components below. Generated by `scripts/third-party-notices.mjs`; do not edit by hand.",
  "",
  "| Kind | Component | Version | License |",
  "| --- | --- | --- | --- |",
  ...rows.map((r) => `| ${r.kind} | ${r.name} | ${r.version} | ${r.license} |`),
  "",
  "## Architecture icons",
  "",
  "The bundled AWS, Azure and Google Cloud PNGs are from [Diagrams 0.25.1](https://github.com/mingrammer/diagrams/tree/v0.25.1/resources). Provider names and marks belong to their respective owners. The icons identify services in diagrams and imply no endorsement.",
  "",
  readFileSync(join(fe, "src/features/library/icons/LICENSE.txt"), "utf8").trim(),
  "",
  "## Font licenses",
  "",
  ...fontTexts,
].join("\n");
writeFileSync(join(root, "THIRD-PARTY-NOTICES.md"), body + "\n");
console.log(`THIRD-PARTY-NOTICES.md: ${rows.length} components, all permissive.`);
