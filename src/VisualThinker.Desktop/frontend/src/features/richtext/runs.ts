// Rich text in labels (P4-05): the editor's DOM <-> TextRun[]. Only b/strong, i/em, s/strike/del and a[href] survive;
// every other element is dropped but its text is kept. Links are http/https only.
import type { Label, TextRun } from "@/model/types";

/** True for an http or https URL (the only kind a link may have, here and in the host's openLink). */
export function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Fixes a typed URL: adds https:// when there is no scheme. Returns null when the result is not http(s). */
export function normalizeUrl(input: string): string | null {
  const s = input.trim();
  if (s === "") return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  return isSafeUrl(withScheme) ? new URL(withScheme).href : null;
}

type Fmt = { b?: true; i?: true; s?: true; href?: string };

const BLOCK = new Set(["DIV", "P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "BLOCKQUOTE", "PRE", "TR"]);

function sameFmt(a: TextRun, b: Fmt): boolean {
  return a.b === b.b && a.i === b.i && a.s === b.s && a.href === b.href;
}

/** Reads a contentEditable's DOM into runs (adjacent runs with the same formatting are merged). */
export function domToRuns(root: Node): Label {
  const runs: TextRun[] = [];
  const push = (t: string, f: Fmt) => {
    if (t === "") return;
    const last = runs[runs.length - 1];
    if (last && sameFmt(last, f)) {
      last.t += t;
      return;
    }
    const run: TextRun = { t };
    if (f.b) run.b = true;
    if (f.i) run.i = true;
    if (f.s) run.s = true;
    if (f.href !== undefined) run.href = f.href;
    runs.push(run);
  };
  const endsWithNewline = () => (runs[runs.length - 1]?.t ?? "").endsWith("\n");

  const walk = (node: Node, f: Fmt) => {
    if (node.nodeType === 3) {
      push((node.nodeValue ?? "").replace(/\u200B/g, ""), f);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName;
    if (tag === "BR") {
      push("\n", f);
      return;
    }
    if (tag === "SCRIPT" || tag === "STYLE") return;
    const next: Fmt = { ...f };
    if (tag === "B" || tag === "STRONG") next.b = true;
    else if (tag === "I" || tag === "EM") next.i = true;
    else if (tag === "S" || tag === "STRIKE" || tag === "DEL") next.s = true;
    else if (tag === "A") {
      const href = el.getAttribute("href");
      if (href && isSafeUrl(href)) next.href = href.trim();
    }
    const block = BLOCK.has(tag);
    if (block && runs.length > 0 && !endsWithNewline()) push("\n", f);
    el.childNodes.forEach((c) => walk(c, next));
    if (block && !endsWithNewline()) push("\n", f);
  };
  root.childNodes.forEach((c) => walk(c, {}));
  // One trailing line break is the editor's own (Chromium keeps a <br> at the end of the last line).
  const last = runs[runs.length - 1];
  if (last?.t.endsWith("\n")) {
    last.t = last.t.slice(0, -1);
    if (last.t === "") runs.pop();
  }
  return runs;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The editor's HTML for a label: text with b, i, s and a only; line breaks stay "\n" (the editor is pre-wrap). */
export function runsToHtml(label: Label): string {
  return label
    .map((r) => {
      let h = esc(r.t);
      if (r.b) h = `<b>${h}</b>`;
      if (r.i) h = `<i>${h}</i>`;
      if (r.s) h = `<s>${h}</s>`;
      if (r.href !== undefined && isSafeUrl(r.href)) h = `<a href="${esc(r.href)}">${h}</a>`;
      return h;
    })
    .join("");
}

/** Pasted HTML reduced to what the editor allows (parsed inertly: nothing in it runs or loads). */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return runsToHtml(domToRuns(doc.body));
}
