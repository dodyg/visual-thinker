import { fromB64url, hashPassword, hmacHex, safeEqual } from "./crypto";
import { UNLOCK_COOKIE_TTL_S, UNLOCK_FAIL_WINDOW_S, UNLOCK_MAX_FAILS, type Env } from "./env";
import { HttpError, bump, clientIp, readBody, throttle } from "./http";
import { ID, objectKey, thumbKey, type ShareRecord } from "./shares";

const BASE_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

/**
 * The shared file is user-supplied HTML with script, so it runs in an opaque origin (`sandbox`) and may not
 * talk to the network, submit forms or be framed. It can never read the API's cookies or reach this Worker.
 */
const EXPORT_CSP =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  "img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'";
const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(status: number, title: string, bodyHtml: string, extra: Record<string, string> = {}): Response {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f7f9;color:#1b1f24}
main{background:#fff;padding:32px;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.1);width:min(92vw,360px)}
h1{font-size:20px;margin:0 0 16px}input,button{font:inherit;padding:10px 12px;width:100%;box-sizing:border-box;border-radius:8px}
input{border:1px solid #c5cad1;margin-bottom:12px}button{border:0;background:#2563eb;color:#fff;cursor:pointer}p.err{color:#b42318;margin:0 0 12px}</style>
<main>${bodyHtml}</main></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": PAGE_CSP,
      ...BASE_HEADERS,
      ...extra,
    },
  });
}

const notFound = () =>
  page(404, "Not found", "<h1>This link is not available</h1><p>It may have expired or been removed.</p>");

function unlockPage(id: string, error?: string, status = 401): Response {
  return page(
    status,
    "Password required",
    `<h1>This page is password protected</h1>${error ? `<p class="err">${esc(error)}</p>` : ""}
<form method="post" action="/s/${id}/unlock"><input type="password" name="password" aria-label="Password" autocomplete="current-password" autofocus required maxlength="128"><button type="submit">Open</button></form>`,
  );
}

async function load(env: Env, id: string): Promise<ShareRecord | null> {
  if (!ID.test(id)) return null;
  const rec = await env.KV.get<ShareRecord>(`share:${id}`, "json");
  if (!rec || rec.expiresAt <= Date.now()) return null;
  return rec;
}

const cookieName = (id: string) => `vt_${id}`;
const unlockMac = (env: Env, rec: ShareRecord, exp: number) =>
  hmacHex(env.SERVER_SECRET, `unlock:${rec.id}:${exp}:${rec.pw?.hash.slice(0, 16)}`);

async function hasUnlockCookie(request: Request, env: Env, rec: ShareRecord): Promise<boolean> {
  const jar = request.headers.get("cookie") ?? "";
  const m = new RegExp(`(?:^|; )${cookieName(rec.id)}=(\\d+)\\.([0-9a-f]{64})`).exec(jar);
  if (!m) return false;
  const exp = Number(m[1]);
  return exp > Date.now() / 1000 && (await safeEqual(m[2]!, await unlockMac(env, rec, exp)));
}

/** GET /s/:id */
export async function view(request: Request, env: Env, id: string): Promise<Response> {
  await throttle(env.RL_VIEW, clientIp(request));
  const rec = await load(env, id);
  if (!rec) return notFound();
  if (rec.pw && !(await hasUnlockCookie(request, env, rec))) return unlockPage(id);

  const obj = await env.BUCKET.get(objectKey(rec.tier, id));
  if (!obj) return notFound();
  const response = new Response(obj.body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": EXPORT_CSP,
      ...BASE_HEADERS,
    },
  });
  if (rec.pw) return response;
  // Prepended: chat apps read only the start of a page, and the page embeds large pictures.
  const tags = previewTags(env, rec);
  return new HTMLRewriter().on("head", { element: (head) => void head.prepend(tags, { html: true }) }).transform(response);
}

/** What Slack, WhatsApp and the like read to draw a card for the link. */
function previewTags(env: Env, rec: ShareRecord): string {
  const url = `${env.PUBLIC_BASE_URL.replace(/\/+$/, "")}/s/${rec.id}`;
  const title = esc(rec.title || "Visual Thinker diagram");
  const meta = (key: string, value: string) => `<meta property="${key}" content="${value}">`;
  const tags = [
    meta("og:type", "website"),
    meta("og:site_name", "Visual Thinker"),
    meta("og:title", title),
    meta("og:description", "Shared from Visual Thinker"),
    meta("og:url", url),
  ];
  if (rec.thumb) {
    // The version makes chat apps fetch the new picture after an update.
    const image = `${url}/thumb.jpg?v=${rec.thumb}`;
    tags.push(
      meta("og:image", image),
      meta("og:image:type", "image/jpeg"),
      meta("og:image:width", "1200"),
      meta("og:image:height", "630"),
      '<meta name="twitter:card" content="summary_large_image">',
    );
  }
  return tags.join("");
}

/** GET /s/:id/thumb.jpg - public, because chat apps fetch it without cookies; protected shares have none. */
export async function thumbnail(request: Request, env: Env, id: string): Promise<Response> {
  await throttle(env.RL_VIEW, clientIp(request));
  const rec = await load(env, id);
  if (!rec || rec.pw || !rec.thumb) return notFound();
  const obj = await env.BUCKET.get(thumbKey(rec.tier, id));
  if (!obj) return notFound();
  return new Response(obj.body, { headers: { "content-type": "image/jpeg", ...BASE_HEADERS } });
}

/** POST /s/:id/unlock */
export async function unlock(request: Request, env: Env, id: string): Promise<Response> {
  const ip = clientIp(request);
  await throttle(env.RL_VIEW, ip);
  const rec = await load(env, id);
  if (!rec) return notFound();
  if (!rec.pw) return Response.redirect(new URL(`/s/${id}`, request.url).toString(), 303);

  const failKey = `fail:${id}:${(await hmacHex(env.SERVER_SECRET, `ip:${ip}`)).slice(0, 32)}`;
  if (Number((await env.KV.get(failKey)) ?? "0") >= UNLOCK_MAX_FAILS)
    return unlockPage(id, "Too many wrong passwords. Try again in a few minutes.", 429);

  let password = "";
  try {
    const form = new URLSearchParams(new TextDecoder().decode(await readBody(request, 2048)));
    password = form.get("password") ?? "";
  } catch (e) {
    if (!(e instanceof HttpError)) throw e;
  }
  const hash = await hashPassword(password, fromB64url(rec.pw.salt), rec.pw.iter);
  if (!password || !(await safeEqual(hash, rec.pw.hash))) {
    await bump(env.KV, failKey, UNLOCK_FAIL_WINDOW_S);
    return unlockPage(id, "That password is not right.");
  }

  await env.KV.delete(failKey);
  const exp = Math.min(Math.floor(Date.now() / 1000) + UNLOCK_COOKIE_TTL_S, Math.floor(rec.expiresAt / 1000));
  const value = `${exp}.${await unlockMac(env, rec, exp)}`;
  return new Response(null, {
    status: 303,
    headers: {
      location: `/s/${id}`,
      "set-cookie": `${cookieName(id)}=${value}; Path=/s/${id}; Max-Age=${UNLOCK_COOKIE_TTL_S}; HttpOnly; Secure; SameSite=Lax`,
      ...BASE_HEADERS,
    },
  });
}
