// Generates the canvas background images into src/features/backgrounds/images/*.svg.
// Deterministic (seeded), offline, no dependencies. Run: node scripts/generate-backgrounds.mjs
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "backgrounds", "images");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const W = 1600;
const H = 1000;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n) => Number(n.toFixed(1));
const svg = (body, defs = "", w = W, h = H) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
const lin = (id, stops, x1 = 0, y1 = 0, x2 = 1, y2 = 1) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join("")}</linearGradient>`;
const rad = (id, cx, cy, r, stops) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops
    .map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
    .join("")}</radialGradient>`;
const rect = (fill) => `<rect width="${W}" height="${H}" fill="${fill}"/>`;

/** Smooth layered hills / waves as filled paths. */
function layers(r, n, top, bottom, colors, amp, freq) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const base = top + ((bottom - top) * i) / n;
    const ph = r() * 6;
    const pts = [];
    for (let x = 0; x <= W; x += 40) {
      pts.push(`${x},${f(base + Math.sin(x / freq + ph) * amp + Math.sin(x / (freq * 0.43) + ph * 2) * amp * 0.4)}`);
    }
    out += `<path d="M0,${H} L${pts.join(" L")} L${W},${H} Z" fill="${colors[i % colors.length]}"/>`;
  }
  return out;
}

function mountains(r, n, top, bottom, colors, roughness) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const base = top + ((bottom - top) * i) / n;
    const pts = [];
    let y = base;
    for (let x = 0; x <= W; x += 55 + Math.floor(r() * 40)) {
      y = base + (r() - 0.5) * roughness * (1 + (n - i) * 0.25);
      pts.push(`${x},${f(y)}`);
    }
    pts.push(`${W},${f(y)}`);
    out += `<path d="M0,${H} L${pts.join(" L")} L${W},${H} Z" fill="${colors[i % colors.length]}"/>`;
  }
  return out;
}

const stars = (r, count, color, maxR = 1.6) => {
  let out = "";
  for (let i = 0; i < count; i++) {
    out += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(0.4 + r() * maxR)}" fill="${color}" opacity="${f(0.3 + r() * 0.7)}"/>`;
  }
  return out;
};

const blobs = (r, count, colors, rMin, rMax, opacity) => {
  let out = "";
  let defs = "";
  for (let i = 0; i < count; i++) {
    const c = colors[i % colors.length];
    const id = `b${i}`;
    defs += rad(id, 0.5, 0.5, 0.5, [[0, c, opacity], [1, c, 0]]);
    const rr = rMin + r() * (rMax - rMin);
    out += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(rr)}" fill="url(#${id})"/>`;
  }
  return { out, defs };
};

const out = [];
function add(id, name, group, tone, content) {
  writeFileSync(join(OUT, `${id}.svg`), content);
  out.push({ id, name, group, tone });
}

// ---------------------------------------------------------------- Gradients
const grad = (id, name, tone, stops, angle = [0, 0, 1, 1]) =>
  add(id, name, "gradient", tone, svg(rect("url(#g)"), lin("g", stops, ...angle)));
grad("gradient-dawn", "Dawn", "light", [[0, "#FFE6D5"], [0.5, "#FFD1DC"], [1, "#E4D4FF"]]);
grad("gradient-ocean", "Ocean", "light", [[0, "#D8F3FF"], [1, "#B5D6FF"]], [0, 0, 0, 1]);
grad("gradient-meadow", "Meadow", "light", [[0, "#F1FBD9"], [1, "#BDEBC8"]]);
grad("gradient-sorbet", "Sorbet", "light", [[0, "#FFF1C9"], [0.5, "#FFD3C2"], [1, "#FFC1D8"]]);
grad("gradient-dusk", "Dusk", "dark", [[0, "#1F1B3A"], [0.6, "#3B2A5C"], [1, "#7A3E6B"]], [0, 0, 0, 1]);
grad("gradient-deep-sea", "Deep sea", "dark", [[0, "#06223A"], [1, "#0B5A66"]]);

// --------------------------------------------------------------- Soft glow (mesh-like)
function mesh(id, name, tone, base, colors, opacity, seed) {
  const r = rng(seed);
  const b = blobs(r, 7, colors, 300, 560, opacity);
  add(id, name, "glow", tone, svg(rect(base) + b.out, b.defs));
}
mesh("glow-peach", "Peach glow", "light", "#FFF6F0", ["#FFB8A0", "#FFD8A8", "#FFC2D6"], 0.75, 11);
mesh("glow-aurora", "Aurora", "dark", "#0B1530", ["#2DD4BF", "#7C5CFF", "#38BDF8"], 0.55, 12);
mesh("glow-lagoon", "Lagoon", "light", "#EFFBFB", ["#7ADFD6", "#9CC9FF", "#B8F0D0"], 0.7, 13);
mesh("glow-twilight", "Twilight", "dark", "#1A1233", ["#C026D3", "#6366F1", "#F472B6"], 0.5, 14);
mesh("glow-citrus", "Citrus", "light", "#FFFDF0", ["#FDE047", "#BEF264", "#FDBA74"], 0.7, 15);

// ---------------------------------------------------------------- Patterns
const pat = (id, name, tone, bg, patDef, w, h) =>
  add(id, name, "pattern", tone, svg(rect(bg) + `<rect width="${W}" height="${H}" fill="url(#p)"/>`, `<pattern id="p" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${patDef}</pattern>`));
pat("pattern-graph", "Graph paper", "light", "#FBFDFF",
  `<path d="M40 0H0V40" fill="none" stroke="#B9D3F0" stroke-width="1"/><path d="M200 0H0V200" fill="none" stroke="#8DB4E2" stroke-width="1.5"/>`, 200, 200);
pat("pattern-blueprint", "Blueprint", "dark", "#0F3A66",
  `<path d="M40 0H0V40" fill="none" stroke="#3E73A8" stroke-width="1"/><path d="M200 0H0V200" fill="none" stroke="#6FA0D2" stroke-width="1.5"/>`, 200, 200);
pat("pattern-dots", "Dotted", "light", "#FAF7F2", `<circle cx="12" cy="12" r="2" fill="#D9CDB8"/>`, 24, 24);
pat("pattern-lined", "Lined paper", "light", "#FFFEF5",
  `<path d="M0 39.5H80" stroke="#BFD5EE" stroke-width="1.5"/>`, 80, 40);
pat("pattern-diagonal", "Diagonal stripes", "light", "#F4F1FA",
  `<path d="M-10 10L10 -10M0 40L40 0M30 50L50 30" stroke="#DDD5EE" stroke-width="6"/>`, 40, 40);
pat("pattern-hex", "Honeycomb", "light", "#FFF9EA",
  `<path d="M30 0L60 17.3V51.9L30 69.2L0 51.9V17.3Z" fill="none" stroke="#EAD7A8" stroke-width="2" transform="translate(0,0)"/>`, 60, 69.3);
pat("pattern-triangles", "Triangles", "light", "#F2F8F5",
  `<path d="M0 60L30 0L60 60Z" fill="#E1EFE8"/><path d="M30 0L60 60L90 0Z" fill="#EAF4EF"/>`, 60, 60);
pat("pattern-checker", "Checkerboard", "light", "#F7F7F7",
  `<rect width="40" height="40" fill="#EFEFEF"/><rect x="40" y="40" width="40" height="40" fill="#EFEFEF"/>`, 80, 80);
pat("pattern-plus", "Crosses", "dark", "#17191F",
  `<path d="M30 22V38M22 30H38" stroke="#2C3140" stroke-width="2.5" stroke-linecap="round"/>`, 60, 60);
pat("pattern-circuit", "Circuit", "dark", "#0E1A17",
  `<path d="M0 40H30L45 25H90M60 90V65L75 50H120M100 0V30L115 45" fill="none" stroke="#1F4A3F" stroke-width="2"/><circle cx="90" cy="25" r="4" fill="#2F7A66"/><circle cx="120" cy="50" r="4" fill="#2F7A66"/><circle cx="115" cy="45" r="2" fill="#4FC3A1"/>`, 120, 120);
pat("pattern-waves", "Ripples", "light", "#EAF6FB",
  `<path d="M0 20Q20 0 40 20T80 20" fill="none" stroke="#B7DDEB" stroke-width="2.5"/><path d="M0 60Q20 40 40 60T80 60" fill="none" stroke="#C9E7F1" stroke-width="2.5"/>`, 80, 80);

// ---------------------------------------------------------------- Landscapes
{
  const r = rng(21);
  add("scene-hills", "Green hills", "scene", "light",
    svg(rect("url(#sky)") + `<circle cx="1230" cy="230" r="90" fill="#FFF3B0" opacity="0.9"/>` +
      layers(r, 4, 520, 900, ["#CFE8B5", "#B3DB9C", "#92C985", "#6FB474"], 55, 170),
      lin("sky", [[0, "#CDEBFF"], [1, "#F4FBFF"]], 0, 0, 0, 1)));
}
{
  const r = rng(22);
  add("scene-sunset", "Sunset", "scene", "light",
    svg(rect("url(#sky)") + `<circle cx="800" cy="560" r="160" fill="#FFE6A0" opacity="0.95"/>` +
      mountains(r, 4, 580, 860, ["#C77DA0", "#A5578F", "#7A3E7E", "#4B2A62"], 90),
      lin("sky", [[0, "#5B3A8C"], [0.45, "#E2678B"], [0.8, "#FFB07A"], [1, "#FFD9A0"]], 0, 0, 0, 1)));
}
{
  const r = rng(23);
  add("scene-alpine", "Alpine", "scene", "light",
    svg(rect("url(#sky)") + mountains(r, 4, 430, 850, ["#DCE7F2", "#B9CCE0", "#8FA9C6", "#61809F"], 200),
      lin("sky", [[0, "#9CC7F0"], [1, "#EAF4FC"]], 0, 0, 0, 1)));
}
{
  const r = rng(24);
  add("scene-night-sky", "Starry night", "scene", "dark",
    svg(rect("url(#sky)") + stars(r, 260, "#FFFFFF") + `<circle cx="1300" cy="200" r="60" fill="#F6F0D0"/><circle cx="1325" cy="185" r="55" fill="#10183A"/>` +
      mountains(r, 2, 780, 900, ["#0B1230", "#060B1E"], 80),
      lin("sky", [[0, "#050A1F"], [1, "#1B2A5E"]], 0, 0, 0, 1)));
}
{
  const r = rng(25);
  add("scene-ocean", "Ocean waves", "scene", "light",
    svg(rect("url(#sky)") + layers(r, 6, 380, 900, ["#BFE6F5", "#9ED7EE", "#7CC4E4", "#5AAFD8", "#3F98C7", "#2B80B2"], 28, 120),
      lin("sky", [[0, "#E6F6FD"], [1, "#FFFFFF"]], 0, 0, 0, 1)));
}
{
  const r = rng(26);
  add("scene-desert", "Desert dunes", "scene", "light",
    svg(rect("url(#sky)") + `<circle cx="300" cy="260" r="80" fill="#FFF4D2"/>` +
      layers(r, 4, 560, 900, ["#F3D9A8", "#E9C58A", "#DDB070", "#CC9A5C"], 60, 260),
      lin("sky", [[0, "#FFE7C2"], [1, "#FFF8EA"]], 0, 0, 0, 1)));
}
{
  const r = rng(27);
  add("scene-forest", "Misty forest", "scene", "dark",
    svg(rect("url(#sky)") + (() => {
      let t = "";
      const cols = ["#2E5A47", "#244A3A", "#1A3A2E", "#10281F"];
      for (let L = 0; L < 4; L++) {
        for (let i = 0; i < 26; i++) {
          const x = r() * W, h = 160 + L * 60 + r() * 120, base = 560 + L * 110;
          t += `<path d="M${f(x)},${f(base - h)} L${f(x + 36 + L * 8)},${base} L${f(x - 36 - L * 8)},${base}Z" fill="${cols[L]}"/>`;
        }
        t += `<rect y="${560 + L * 110}" width="${W}" height="${H}" fill="${cols[L]}"/>`;
      }
      return t;
    })(),
      lin("sky", [[0, "#CFE3DA"], [1, "#7FA898"]], 0, 0, 0, 1)));
}
{
  const r = rng(28);
  add("scene-city", "City skyline", "scene", "dark",
    svg(rect("url(#sky)") + stars(r, 80, "#FFFFFF", 1) + (() => {
      let t = "";
      for (const [c, y0, wmin] of [["#20284E", 520, 60], ["#161C3B", 620, 70]]) {
        let x = 0;
        while (x < W) {
          const bw = wmin + r() * 70, bh = 140 + r() * (900 - y0) * 0.6;
          t += `<rect x="${f(x)}" y="${f(Math.min(y0 + 80, H - bh))}" width="${f(bw)}" height="${H}" fill="${c}"/>`;
          for (let wy = y0 + 110; wy < H - 20; wy += 34) {
            for (let wx = x + 10; wx < x + bw - 12; wx += 20) {
              if (r() < 0.22) t += `<rect x="${f(wx)}" y="${wy}" width="8" height="12" fill="#FFD479" opacity="0.8"/>`;
            }
          }
          x += bw + 6;
        }
      }
      return t;
    })(),
      lin("sky", [[0, "#0D1030"], [1, "#4A3B7A"]], 0, 0, 0, 1)));
}

// --------------------------------------------------------------- Textures / abstract
{
  const r = rng(31);
  let t = "";
  for (let i = 0; i < 14; i++) {
    const cx = 800 + (r() - 0.5) * 500, cy = 500 + (r() - 0.5) * 300;
    const pts = [];
    const rr = 60 + i * 42;
    for (let a = 0; a <= 360; a += 6) {
      const k = 1 + 0.18 * Math.sin((a * Math.PI) / 180 * 3 + i) + 0.1 * Math.sin((a * Math.PI) / 180 * 5 + i * 2);
      pts.push(`${f(cx + Math.cos((a * Math.PI) / 180) * rr * 1.5 * k)},${f(cy + Math.sin((a * Math.PI) / 180) * rr * k)}`);
    }
    t += `<polygon points="${pts.join(" ")}" fill="none" stroke="#C9B28A" stroke-width="1.5" opacity="${f(0.9 - i * 0.04)}"/>`;
  }
  add("texture-topographic", "Topographic", "texture", "light", svg(rect("#F6EEDC") + t));
}
{
  const r = rng(32);
  let t = "";
  for (let i = 0; i < 420; i++) {
    const x = r() * W, y = r() * H;
    t += `<rect x="${f(x)}" y="${f(y)}" width="${f(2 + r() * 14)}" height="1" fill="#8C6B43" opacity="${f(r() * 0.25)}"/>`;
  }
  add("texture-kraft", "Kraft paper", "texture", "light", svg(rect("#D9BE94") + t));
}
{
  const r = rng(33);
  let t = "";
  for (let i = 0; i < 700; i++) t += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(0.5 + r() * 1.2)}" fill="#6B7F6E" opacity="${f(r() * 0.22)}"/>`;
  add("texture-chalkboard", "Chalkboard", "texture", "dark",
    svg(rect("url(#g)") + t, rad("g", 0.5, 0.45, 0.8, [[0, "#35504A"], [1, "#1F312D"]])));
}
{
  let t = "";
  for (let y = 0; y < H; y += 40) t += `<rect y="${y}" width="${W}" height="20" fill="#FFFFFF" opacity="0.025"/>`;
  add("texture-slate", "Slate", "texture", "dark", svg(rect("#272B33") + t));
}
{
  const r = rng(35);
  let t = "";
  const cols = ["#FDE2E4", "#E2ECE9", "#DFE7FD", "#FFF1E6", "#EAE4E9"];
  for (let i = 0; i < 28; i++) {
    const x = r() * W, y = r() * H, s = 80 + r() * 200;
    t += `<rect x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.2)}" fill="${cols[i % 5]}" opacity="0.7" transform="rotate(${f(r() * 90)} ${f(x + s / 2)} ${f(y + s / 2)})"/>`;
  }
  add("abstract-confetti", "Soft shapes", "abstract", "light", svg(rect("#FFFDFB") + t));
}
{
  const r = rng(36);
  let t = "";
  for (let i = 0; i < 16; i++) {
    const y0 = 80 + i * 55;
    const ph = r() * 6;
    const pts = [];
    for (let x = 0; x <= W; x += 30) pts.push(`${x},${f(y0 + Math.sin(x / 190 + ph + i * 0.35) * 40)}`);
    t += `<polyline points="${pts.join(" ")}" fill="none" stroke="#7C9CFF" stroke-width="2" opacity="${f(0.15 + i * 0.04)}"/>`;
  }
  add("abstract-flow", "Flow lines", "abstract", "dark", svg(rect("#10142B") + t));
}
{
  const r = rng(37);
  let t = "";
  for (let i = 0; i < 18; i++) {
    const cx = r() * W, cy = r() * H, rr = 40 + r() * 140;
    t += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" fill="none" stroke="#9A8CE0" stroke-width="2" opacity="${f(0.15 + r() * 0.25)}"/>`;
  }
  add("abstract-bubbles", "Bubbles", "abstract", "light", svg(rect("url(#g)") + t, lin("g", [[0, "#F4F1FF"], [1, "#E4F2FF"]])));
}
{
  const r = rng(38);
  let t = "";
  const cols = ["#F9C74F", "#F9844A", "#90BE6D", "#43AA8B", "#577590"];
  for (let i = 0; i < 40; i++) {
    const x = r() * W, y = r() * H;
    t += `<path d="M${f(x)},${f(y)} l${f(30 + r() * 30)},0 l-${f(15 + r() * 15)},${f(26 + r() * 20)}Z" fill="${cols[i % 5]}" opacity="0.28" transform="rotate(${f(r() * 360)} ${f(x)} ${f(y)})"/>`;
  }
  add("abstract-memphis", "Playful", "abstract", "light", svg(rect("#FFFEF8") + t));
}

// --------------------------------------------------------------- Write the manifest
const groupsOrder = ["gradient", "glow", "pattern", "scene", "texture", "abstract"];
out.sort((a, b) => groupsOrder.indexOf(a.group) - groupsOrder.indexOf(b.group));
const lines = out.map((o) => `  { id: ${JSON.stringify(o.id)}, name: ${JSON.stringify(o.name)}, group: ${JSON.stringify(o.group)}, tone: ${JSON.stringify(o.tone)} },`);
writeFileSync(
  join(OUT, "..", "manifest.generated.ts"),
  `// Generated by scripts/generate-backgrounds.mjs. Do not edit by hand.\nimport type { BackgroundDef } from "./backgrounds";\n\nexport const BACKGROUND_MANIFEST: readonly BackgroundDef[] = [\n${lines.join("\n")}\n];\n`,
);
console.log(`Wrote ${out.length} backgrounds to ${OUT}`);
