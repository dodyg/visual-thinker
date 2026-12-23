import { cachedBackground, prepareBackgroundForExport } from "@/features/backgrounds/backgrounds";
// Exports the diagram as one standalone HTML file: the board drawn once as SVG, plus a few lines of script for
// zoom (wheel, pinch, buttons, keys), pan (drag, arrow keys) and a mini map. It has no dependencies, so it opens in
// any browser without the app.
import { toast } from "sonner";
import { getMeasurer } from "@/canvas/measurer";
import { assetDataUri } from "@/features/files/assets";
import { translate, type StringKey } from "@/features/i18n/i18n";
import { escapeHtml, fluid } from "@/features/presentation/exportHtml";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { currentOptions } from "./exportActions";
import { toSvg } from "./toSvg";

const t = (key: StringKey) => translate(useUiStore.getState().language, key);

export interface ViewerHtmlInput {
  /** The whole board as the SVG `toSvg` writes (with a viewBox in board coordinates). */
  svg: string;
  title: string;
  /** Page colour behind the board, `#rrggbb`. */
  background: string;
  /** The background picture as a data URI; it covers the whole window and stays put while the board moves. */
  backdrop?: string;
  dark: boolean;
  rtl: boolean;
}

const STYLE = `
html,body{margin:0;height:100%;overflow:hidden;color:var(--fg);font:14px system-ui,sans-serif}
body{background:var(--bg) var(--backdrop,none) center/cover no-repeat}
#board{position:fixed;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:none;user-select:none}
#board.drag{cursor:grabbing}
#bar{position:fixed;left:16px;bottom:16px;display:flex;align-items:center;gap:2px;padding:4px 8px;border:1px solid var(--line);border-radius:999px;background:var(--bar);box-shadow:0 2px 10px rgba(0,0,0,.18);backdrop-filter:blur(6px)}
#bar button{min-width:32px;height:32px;border:0;border-radius:16px;background:none;color:inherit;font-size:18px;cursor:pointer}
#bar button:hover{background:var(--line)}
#bar button[aria-pressed=true]{background:var(--line)}
#zoom{min-width:3.5em;text-align:center;font-variant-numeric:tabular-nums;font-size:13px}
#map{position:fixed;right:16px;bottom:16px;width:200px;height:140px;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--bg) var(--backdrop,none) center/cover no-repeat;box-shadow:0 2px 10px rgba(0,0,0,.18);touch-action:none;cursor:pointer}
#map[hidden]{display:none}
#map svg{display:block;width:100%;height:100%}
#view{fill:var(--accent);fill-opacity:.15;stroke:var(--accent);stroke-width:2;vector-effect:non-scaling-stroke}
`;

const SCRIPT = `
(function(){
var svg=document.getElementById("board"),map=document.getElementById("map"),
zoomOut=document.getElementById("out"),zoomIn=document.getElementById("in"),fit=document.getElementById("fit"),
pct=document.getElementById("zoom"),mapBtn=document.getElementById("mapbtn"),
vb=svg.getAttribute("viewBox").split(/[ ,]+/).map(Number),
C={x:vb[0],y:vb[1],w:vb[2],h:vb[3]},
v={x:0,y:0,w:1,h:1},NS="http://www.w3.org/2000/svg",
pointers={},pinch=0,mini=null,mv=null,dragMap=false;
function size(){return{w:innerWidth||1,h:innerHeight||1};}
function scale(){return size().w/v.w;}
function fitScale(){var s=size(),pad=0.06;return Math.min(s.w/(C.w*(1+pad*2)),s.h/(C.h*(1+pad*2)));}
function setScale(s,cx,cy){
  var z=size(),f=fitScale();s=Math.max(f*0.25,Math.min(32,s));
  var px=cx/z.w,py=cy/z.h,bx=v.x+px*v.w,by=v.y+py*v.h;
  v.w=z.w/s;v.h=z.h/s;v.x=bx-px*v.w;v.y=by-py*v.h;draw();
}
function clamp(){
  var mx=v.w*0.8,my=v.h*0.8;
  v.x=Math.max(C.x-mx,Math.min(C.x+C.w+mx-v.w,v.x));
  v.y=Math.max(C.y-my,Math.min(C.y+C.h+my-v.h,v.y));
}
function draw(){
  clamp();
  svg.setAttribute("viewBox",v.x+" "+v.y+" "+v.w+" "+v.h);
  pct.textContent=Math.round(scale()*100)+"%";
  if(mv){mv.setAttribute("x",v.x);mv.setAttribute("y",v.y);mv.setAttribute("width",v.w);mv.setAttribute("height",v.h);}
}
function showAll(){
  var s=size(),f=fitScale();v.w=s.w/f;v.h=s.h/f;v.x=C.x+C.w/2-v.w/2;v.y=C.y+C.h/2-v.h/2;draw();
}
function zoomBy(k,cx,cy){var s=size();setScale(scale()*k,cx===undefined?s.w/2:cx,cy===undefined?s.h/2:cy);}
function panPx(dx,dy){var k=1/scale();v.x-=dx*k;v.y-=dy*k;draw();}
addEventListener("wheel",function(e){
  e.preventDefault();
  if(e.ctrlKey||e.metaKey)zoomBy(Math.exp(-e.deltaY*0.01),e.clientX,e.clientY);
  else if(e.shiftKey||e.deltaX)panPx(-(e.deltaX||e.deltaY),0);
  else zoomBy(Math.exp(-e.deltaY*(e.deltaMode?0.05:0.0015)),e.clientX,e.clientY);
},{passive:false});
svg.addEventListener("pointerdown",function(e){
  svg.setPointerCapture(e.pointerId);pointers[e.pointerId]={x:e.clientX,y:e.clientY};
  svg.classList.add("drag");pinch=0;
});
svg.addEventListener("pointermove",function(e){
  var p=pointers[e.pointerId];if(!p)return;
  var px=p.x,py=p.y;p.x=e.clientX;p.y=e.clientY;
  var ids=Object.keys(pointers);
  if(ids.length>=2){
    var a=pointers[ids[0]],b=pointers[ids[1]],d=Math.hypot(a.x-b.x,a.y-b.y);
    if(pinch)zoomBy(d/pinch,(a.x+b.x)/2,(a.y+b.y)/2);
    pinch=d;
  }else{panPx(e.clientX-px,e.clientY-py);}
});
function release(e){delete pointers[e.pointerId];pinch=0;if(!Object.keys(pointers).length)svg.classList.remove("drag");}
svg.addEventListener("pointerup",release);svg.addEventListener("pointercancel",release);
svg.addEventListener("dblclick",function(e){zoomBy(2,e.clientX,e.clientY);});
zoomIn.onclick=function(){zoomBy(1.25);};zoomOut.onclick=function(){zoomBy(0.8);};fit.onclick=showAll;
function toggleMap(){map.hidden=!map.hidden;mapBtn.setAttribute("aria-pressed",String(!map.hidden));}
mapBtn.onclick=toggleMap;
addEventListener("keydown",function(e){
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  var k=e.key,used=true;
  if(k==="+"||k==="=")zoomBy(1.25);else if(k==="-"||k==="_")zoomBy(0.8);
  else if(k==="0")showAll();else if(k==="m"||k==="M")toggleMap();
  else if(k==="ArrowLeft")panPx(60,0);else if(k==="ArrowRight")panPx(-60,0);
  else if(k==="ArrowUp")panPx(0,60);else if(k==="ArrowDown")panPx(0,-60);
  else used=false;
  if(used)e.preventDefault();
});
// Mini map: a copy of the board with a rectangle for what is on screen; click or drag it to move there.
mini=document.createElementNS(NS,"svg");
mini.setAttribute("viewBox",C.x+" "+C.y+" "+C.w+" "+C.h);mini.setAttribute("preserveAspectRatio","xMidYMid meet");
mini.innerHTML=svg.innerHTML;
mv=document.createElementNS(NS,"rect");mv.setAttribute("id","view");mini.appendChild(mv);map.appendChild(mini);
function fromMap(e){
  var r=mini.getBoundingClientRect(),k=Math.min(r.width/C.w,r.height/C.h),
  ox=r.left+(r.width-C.w*k)/2,oy=r.top+(r.height-C.h*k)/2;
  v.x=C.x+(e.clientX-ox)/k-v.w/2;v.y=C.y+(e.clientY-oy)/k-v.h/2;draw();
}
map.addEventListener("pointerdown",function(e){dragMap=true;map.setPointerCapture(e.pointerId);fromMap(e);});
map.addEventListener("pointermove",function(e){if(dragMap)fromMap(e);});
map.addEventListener("pointerup",function(){dragMap=false;});
map.addEventListener("pointercancel",function(){dragMap=false;});
addEventListener("resize",function(){
  var s=size(),c=scale(),cx=v.x+v.w/2,cy=v.y+v.h/2;v.w=s.w/c;v.h=s.h/c;v.x=cx-v.w/2;v.y=cy-v.h/2;draw();
});
showAll();
})();
`;

/** The page: the board's SVG, zoom controls, a mini map and the script that drives them. */
export function buildViewerHtml(input: ViewerHtmlInput): string {
  const { svg, title, background, backdrop, dark, rtl } = input;
  const palette = dark
    ? "--fg:#e8e8ea;--bar:rgba(30,30,34,.9);--line:rgba(255,255,255,.18);--accent:#7aa2ff"
    : "--fg:#1d1d1f;--bar:rgba(255,255,255,.92);--line:rgba(0,0,0,.14);--accent:#3b6cf6";
  const picture = backdrop ? `--backdrop:url("${escapeHtml(backdrop)}");` : "";
  return [
    "<!doctype html>",
    `<html lang="en" dir="${rtl ? "rtl" : "ltr"}">`,
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="title" content="${escapeHtml(title)}">`,
    `<style>:root{--bg:${escapeHtml(background)};${picture}${palette}}${STYLE}</style>`,
    "</head>",
    "<body>",
    fluid(svg),
    '<div id="bar" role="toolbar" dir="ltr">',
    '<button id="out" aria-label="Zoom out (-)" title="Zoom out (-)">&#8722;</button>',
    '<span id="zoom" role="status"></span>',
    '<button id="in" aria-label="Zoom in (+)" title="Zoom in (+)">+</button>',
    '<button id="fit" aria-label="Fit to screen (0)" title="Fit to screen (0)">&#x2922;</button>',
    '<button id="mapbtn" aria-pressed="true" aria-label="Mini map (M)" title="Mini map (M)">&#x25A3;</button>',
    "</div>",
    '<div id="map" dir="ltr" aria-label="Mini map"></div>',
    `<script>${SCRIPT}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The whole board as a standalone HTML viewer page, or null when the board is empty. */
export function buildBoardViewerHtml(title: string): string | null {
  const { doc } = useBoardStore.getState();
  const options = { ...currentOptions(), scope: "board" as const, padding: 0 as const, grid: false, background: "canvas" as const };
  const built = toSvg({ doc, options, selection: new Set(), measurer: getMeasurer(), imageHref: assetDataUri, omitBackground: true });
  if (!built) return null;
  return buildViewerHtml({
    svg: built.svg,
    title,
    background: built.background,
    backdrop: cachedBackground(doc.canvas.background),
    dark: options.theme === "dark",
    rtl: useUiStore.getState().language === "ar",
  });
}

/** Saves the whole board as a standalone HTML viewer with zoom, pan and a mini map. */
export async function exportViewerHtml(api: Api, suggestedName: string): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const html = buildBoardViewerHtml(suggestedName);
  if (!html) {
    toast.error(t("export.empty"));
    return false;
  }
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
