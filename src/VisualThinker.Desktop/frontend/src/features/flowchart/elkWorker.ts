// The ELK instance used by the app: layout runs in a Web Worker so a large chart never blocks the canvas.
// Workers load from the app origin, which the default CSP (`script-src 'self'`) already allows.
import ELK, { type ELK as ElkApi } from "elkjs/lib/elk-api";
import workerUrl from "elkjs/lib/elk-worker.min.js?url";

let elk: ElkApi | null = null;

export function getElk(): ElkApi {
  elk ??= new ELK({ workerUrl });
  return elk;
}
