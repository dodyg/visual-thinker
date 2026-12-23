import { prepareBackgroundForExport } from "@/features/backgrounds/backgrounds";
// Exports the presentation as one standalone HTML file: the board drawn once as SVG, plus a few lines of script that
// glide the view from slide to slide. It has no dependencies, so it plays in any browser without the app.
import { toast } from "sonner";
import { currentOptions } from "@/features/export/exportActions";
import { buildDeck } from "./deck";
import { translate, type StringKey } from "@/features/i18n/i18n";
import type { Rect } from "@/geometry/bounds";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import type { Slide } from "./slides";

const t = (key: StringKey) => translate(useUiStore.getState().language, key);

export interface PresentationHtmlInput {
  /** The whole board as the SVG `toSvg` writes (with a viewBox in board coordinates). */
  svg: string;
  slides: ReadonlyArray<Pick<Slide, "title" | "rect" | "spotlight" | "steps">>;
  duration?: number;
  title: string;
  /** Page colour behind the board, `#rrggbb`. */
  background: string;
  dark: boolean;
  rtl: boolean;
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JSON that is safe inside a <script> element (no "</script>" or "<!--" can be formed). */
const BACKSLASH = String.fromCharCode(92);
const escapeFor = (ch: string): string => BACKSLASH + "u" + ch.charCodeAt(0).toString(16).padStart(4, "0");
const scriptJson = (value: unknown): string =>
  JSON.stringify(value).replace(new RegExp("[<" + String.fromCharCode(0x2028, 0x2029) + "]", "g"), escapeFor);

/** The SVG made to fill its page: no fixed size, and an id the script can steer the viewBox of. */
export function fluid(svg: string): string {
  return svg.replace(/^<svg\b([^>]*)>/, (_m, attrs: string) => {
    const kept = attrs.replace(/\s(?:width|height)="[^"]*"/g, "");
    return `<svg id="board"${kept} preserveAspectRatio="xMidYMid meet">`;
  });
}

const STYLE = `
html,body{margin:0;height:100%;overflow:hidden;background:var(--bg);color:var(--fg);font:14px system-ui,sans-serif}
#board{position:fixed;inset:0;width:100%;height:100%;display:block}
#bar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:4px;padding:4px 8px;border:1px solid var(--line);border-radius:999px;background:var(--bar);box-shadow:0 2px 10px rgba(0,0,0,.18);backdrop-filter:blur(6px);transition:opacity .3s}
#bar.idle{opacity:0}
#bar button{width:32px;height:32px;border:0;border-radius:50%;background:none;color:inherit;font-size:18px;cursor:pointer}
#bar button:hover:not(:disabled){background:var(--line)}
#bar button:disabled{opacity:.35;cursor:default}
#status{max-width:18rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 4px}
#count{opacity:.6;margin-inline-start:8px;font-variant-numeric:tabular-nums}
`;

const SCRIPT = `
(function(){
var svg=document.getElementById("board"),bar=document.getElementById("bar"),
prev=document.getElementById("prev"),next=document.getElementById("next"),full=document.getElementById("full"),
name=document.getElementById("name"),count=document.getElementById("count"),
slides=JSON.parse(document.getElementById("slides").textContent),
calm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches,
index=0,view=null,anim=0,idle=0,phase=0,
layers=svg.querySelectorAll("[data-layer]"),shade=document.createElementNS(svg.namespaceURI,"path");
shade.setAttribute("fill","black");shade.setAttribute("fill-opacity",".52");shade.setAttribute("fill-rule","evenodd");svg.appendChild(shade);
function last(i){return slides[i].steps ? slides[i].steps.length-1 : 0;}
function advance(delta){
  if(phase+delta>=0 && phase+delta<=last(index))go(index,true,phase+delta);
  else if(index+delta>=0 && index+delta<slides.length)go(index+delta,false,delta<0?last(index-1):0);
}
function target(r){
  var w=innerWidth||1,h=innerHeight||1,a=w/h,pad=0.06,rw=r.w*(1+pad*2),rh=r.h*(1+pad*2),cx=r.x+r.w/2,cy=r.y+r.h/2;
  if(rw/rh<a)rw=rh*a;else rh=rw/a;
  return [cx-rw/2,cy-rh/2,rw,rh];
}
function apply(v){svg.setAttribute("viewBox",v.join(" "));}
function go(i,instant,stage){
  phase=stage||0;
  index=Math.max(0,Math.min(slides.length-1,i));
  var slide=slides[index],r=slide.spotlight,hidden=new Set((slide.steps||[]).slice(phase+1).flat());
  layers.forEach(function(el){el.style.display=hidden.has(+el.dataset.layer)?"none":"";});
  shade.setAttribute("d",r?"M-10000000 -10000000h20000000v20000000h-20000000Z M"+r.x+" "+r.y+"h"+r.w+"v"+r.h+"h"+(-r.w)+"Z":"");
  var to=target(slides[index].rect),from=view||to,t0=performance.now(),dur=instant||calm?0:Number(svg.dataset.duration);
  cancelAnimationFrame(anim);
  (function step(now){
    var k=dur?Math.min(1,(now-t0)/dur):1,e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
    view=from.map(function(f,n){return f+(to[n]-f)*e;});apply(view);
    if(k<1)anim=requestAnimationFrame(step);
  })(t0);
  name.textContent=slides[index].title;count.textContent=(index+1)+" / "+slides.length+(last(index)?" · "+(phase+1)+"/"+(last(index)+1):"");
  prev.disabled=index===0&&!phase;next.disabled=index===slides.length-1&&phase===last(index);
  if(location.hash!=="#"+(index+1))history.replaceState(null,"","#"+(index+1));
}
function wake(){bar.classList.remove("idle");clearTimeout(idle);idle=setTimeout(function(){bar.classList.add("idle");},3000);}
function toggleFull(){
  if(document.fullscreenElement)document.exitFullscreen();
  else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen();
}
prev.onclick=function(){advance(-1);};
next.onclick=function(){advance(1);};
full.onclick=toggleFull;
addEventListener("keydown",function(e){
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  var k=e.key,used=true;
  if(k==="ArrowRight"||k==="ArrowDown"||k==="PageDown"||k==="Enter"||k==="n"||(k===" "&&!e.shiftKey))advance(1);
  else if(k==="ArrowLeft"||k==="ArrowUp"||k==="PageUp"||k==="Backspace"||k==="p"||(k===" "&&e.shiftKey))advance(-1);
  else if(k==="Home")go(0);else if(k==="End")go(slides.length-1);
  else if(k==="f"||k==="F")toggleFull();
  else used=false;
  if(used)e.preventDefault();
  wake();
});
var sx=null;
addEventListener("touchstart",function(e){sx=e.touches[0].clientX;wake();},{passive:true});
addEventListener("touchend",function(e){
  if(sx===null)return;var dx=e.changedTouches[0].clientX-sx;sx=null;
  if(Math.abs(dx)>40)advance(dx<0?1:-1);
},{passive:true});
addEventListener("mousemove",wake);
addEventListener("resize",function(){go(index,true,phase);});
addEventListener("hashchange",function(){var n=parseInt(location.hash.slice(1),10);if(n&&n-1!==index)go(n-1);});
go((parseInt(location.hash.slice(1),10)||1)-1,true);wake();
})();
`;

/** The page: the board's SVG, a small control bar and the script that plays the slides. */
export function buildPresentationHtml(input: PresentationHtmlInput): string {
  const { svg, slides, title, background, dark, rtl } = input;
  const palette = dark
    ? "--fg:#e8e8ea;--bar:rgba(30,30,34,.9);--line:rgba(255,255,255,.18)"
    : "--fg:#1d1d1f;--bar:rgba(255,255,255,.92);--line:rgba(0,0,0,.14)";
  const rect = (r: Rect) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
  const data = slides.map((s) => ({
    title: s.title,
    rect: rect(s.rect),
    spotlight: s.spotlight && rect(s.spotlight),
    steps: s.steps,
  }));
  return [
    "<!doctype html>",
    `<html lang="en" dir="${rtl ? "rtl" : "ltr"}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="title" content="${escapeHtml(title)}">`,
    `<style>:root{--bg:${escapeHtml(background)};${palette}}${STYLE}</style>`,
    "</head>",
    "<body>",
    fluid(svg).replace('id="board"', `id="board" data-duration="${Number(input.duration ?? 450)}"`),
    '<div id="bar" role="toolbar">',
    '<button id="prev" aria-label="Previous slide" title="Previous slide">&#8249;</button>',
    '<span id="status" role="status"><span id="name"></span><span id="count"></span></span>',
    '<button id="next" aria-label="Next slide" title="Next slide">&#8250;</button>',
    '<button id="full" aria-label="Full screen (F)" title="Full screen (F)">&#x26F6;</button>',
    "</div>",
    `<script id="slides" type="application/json">${scriptJson(data)}</script>`,
    `<script>${SCRIPT}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/**
 * The board's presentation (hidden slides left out) as a standalone HTML page. When there is nothing to build, `error`
 * is the message key to show: no slides (`present.empty`) or an empty board (`export.empty`).
 */
export function buildBoardPresentationHtml(
  title: string,
): { html: string } | { error: "present.empty" | "export.empty" } {
  const { slides, picture: built, duration } = buildDeck(useBoardStore.getState().doc);
  if (!slides.length) return { error: "present.empty" };
  if (!built) return { error: "export.empty" };
  const { language } = useUiStore.getState();
  return {
    html: buildPresentationHtml({
      svg: built.svg,
      slides,
      title,
      background: built.background,
      duration,
      dark: currentOptions().theme === "dark",
      rtl: language === "ar",
    }),
  };
}

/** Saves the board's presentation (hidden slides left out) as a standalone HTML file. */
export async function exportPresentationHtml(api: Api, suggestedName: string): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const built = buildBoardPresentationHtml(suggestedName);
  if ("error" in built) {
    if (built.error === "present.empty") toast.info(t("present.empty"));
    else toast.error(t("export.empty"));
    return false;
  }
  const html = built.html;
  try {
    const res = await api.exporter.exportText({ content: html, suggestedName, extension: "html" });
    if (res.status === "ok") {
      toast.success(`${t("export.saved")} ${res.path ?? ""}`.trim());
      return true;
    }
    if (res.status === "error") toast.error(`${t("export.failed")} ${res.error?.message ?? ""}`.trim());
  } catch {
    toast.error(t("export.failed"));
  }
  return false;
}
