import { describe, expect, test } from "vitest";
import { domToRuns, isSafeUrl, normalizeUrl, runsToHtml, sanitizeHtml } from "./runs";

const dom = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
};

describe("domToRuns", () => {
  test("plain text and line breaks", () => {
    expect(domToRuns(dom("one<br>two"))).toEqual([{ t: "one\ntwo" }]);
    expect(domToRuns(dom("<div>one</div><div>two</div>"))).toEqual([{ t: "one\ntwo" }]);
    expect(domToRuns(dom(""))).toEqual([]);
  });
  test("bold, italic, strike and links become flags on runs; same formatting merges", () => {
    expect(domToRuns(dom('a <b>b</b><b>c</b> <i>d</i> <s>e</s> <a href="https://x.io/p">f</a>'))).toEqual([
      { t: "a " },
      { t: "bc", b: true },
      { t: " " },
      { t: "d", i: true },
      { t: " " },
      { t: "e", s: true },
      { t: " " },
      { t: "f", href: "https://x.io/p" },
    ]);
  });
  test("strong, em and del are aliases; nesting combines flags", () => {
    expect(domToRuns(dom("<strong><em>x</em></strong><del>y</del>"))).toEqual([
      { t: "x", b: true, i: true },
      { t: "y", s: true },
    ]);
  });
  test("an editor's single trailing line break is dropped, a real one is kept", () => {
    expect(domToRuns(dom("one<br>"))).toEqual([{ t: "one" }]);
    expect(domToRuns(dom("one<br><br>"))).toEqual([{ t: "one\n" }]);
  });
  test("a link with an unsafe URL loses the link but keeps its text", () => {
    for (const href of ["javascript:alert(1)", "file:///c:/x", "data:text/html,hi", "//evil", ""])
      expect(domToRuns(dom(`<a href="${href}">t</a>`))).toEqual([{ t: "t" }]);
  });
});

describe("sanitizeHtml", () => {
  test("drops everything except b, i, s and safe links", () => {
    const dirty =
      '<p style="color:red" onclick="x()">Hi <b onmouseover="y()">there</b> <script>alert(1)</script>' +
      '<img src=x onerror=alert(2)><span class="z">span</span> <a href="javascript:1">bad</a> ' +
      '<a href="http://ok.org/" target="_blank" onclick="z()">ok</a></p>';
    const clean = sanitizeHtml(dirty);
    expect(clean).toBe('Hi <b>there</b> span bad <a href="http://ok.org/">ok</a>');
    for (const bad of ["onclick", "onerror", "onmouseover", "script", "<img", "style", "javascript", "<span", "<p"])
      expect(clean).not.toContain(bad);
  });
  test("text that looks like markup is escaped, not interpreted", () => {
    expect(runsToHtml([{ t: "<b>&" }])).toBe("&lt;b&gt;&amp;");
    expect(domToRuns(dom(runsToHtml([{ t: '<b>&"x"' }])))).toEqual([{ t: '<b>&"x"' }]);
  });
});

describe("round trip", () => {
  test("runs -> html -> runs is the identity", () => {
    const label = [
      { t: "plain " },
      { t: "bold", b: true as const },
      { t: " " },
      { t: "both", b: true as const, i: true as const },
      { t: "\nnext ", s: true as const },
      { t: "link", href: "https://example.com/a?b=1&c=2" },
    ];
    expect(domToRuns(dom(runsToHtml(label)))).toEqual(label);
  });
});

describe("urls", () => {
  test("only http and https are safe", () => {
    expect(isSafeUrl("https://a.b")).toBe(true);
    expect(isSafeUrl("HTTP://a.b/c")).toBe(true);
    for (const u of ["ftp://a", "mailto:a@b", "javascript:1", "a.b", ""]) expect(isSafeUrl(u)).toBe(false);
  });
  test("a typed address without a scheme gets https", () => {
    expect(normalizeUrl("example.com/x")).toBe("https://example.com/x");
    expect(normalizeUrl(" http://a.b ")).toBe("http://a.b/");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });
});
