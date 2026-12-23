import { requireSession } from "./auth";
import { PBKDF2_ITERATIONS, b64url, hashPassword, randomToken } from "./crypto";
import { TIERS, limits, type Env, type Tier } from "./env";
import { HttpError, bump, clientIp, json, readJson, throttle } from "./http";

export interface ShareRecord {
  id: string;
  uid: string;
  title: string;
  tier: Tier;
  createdAt: number;
  expiresAt: number;
  size: number;
  pw?: { salt: string; hash: string; iter: number };
  /** When the preview picture was last stored; absent when the share has none. */
  thumb?: number;
}

export interface ShareMeta {
  title: string;
  tier: Tier;
  createdAt: number;
  expiresAt: number;
  size: number;
  protected: boolean;
}

export const objectKey = (tier: Tier, id: string) => `${tier}/${id}.html`;
export const thumbKey = (tier: Tier, id: string) => `${tier}/${id}.jpg`;
export const ID = /^[A-Za-z0-9_-]{22}$/;

const THUMB_META = /\n?<meta name="vt-thumbnail" content="data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})">/;
const MAX_THUMB_BYTES = 600 * 1024;

/** Takes the app's preview picture out of the page. A picture that is not a modest JPEG is dropped. */
export function splitThumbnail(html: string): { page: string; thumb?: Uint8Array } {
  const m = THUMB_META.exec(html);
  if (!m) return { page: html };
  const page = html.slice(0, m.index) + html.slice(m.index + m[0].length);
  const data = m[1]!;
  if (data.length > (MAX_THUMB_BYTES * 4) / 3 || data.length % 4 !== 0) return { page };
  const thumb = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return thumb[0] === 0xff && thumb[1] === 0xd8 && thumb[2] === 0xff ? { page, thumb } : { page };
}

/** Stores or removes the picture beside the page. Protected shares never keep one: it would show what the password hides. */
async function putThumbnail(env: Env, rec: ShareRecord, thumb: Uint8Array | undefined): Promise<void> {
  if (thumb && !rec.pw) {
    await env.BUCKET.put(thumbKey(rec.tier, rec.id), thumb, { httpMetadata: { contentType: "image/jpeg" } });
    rec.thumb = Date.now();
  } else {
    if (rec.thumb) await env.BUCKET.delete(thumbKey(rec.tier, rec.id));
    delete rec.thumb;
  }
}

/** GET /v1/config - what the app needs to build its share dialog. */
export function config(env: Env): Response {
  const l = limits(env);
  return json({
    expiryOptions: Object.entries(TIERS).map(([id, days]) => ({ id, days })),
    maxUploadBytes: l.maxUploadBytes,
    maxActiveShares: l.maxActiveShares,
    passwordMinLength: 6,
  });
}

/** POST /v1/shares */
export async function create(request: Request, env: Env): Promise<Response> {
  await throttle(env.RL_API, clientIp(request));
  const { uid } = await requireSession(request, env);
  const l = limits(env);
  const body = await readJson(request, l.maxUploadBytes);

  const { html, expiresIn, title, password } = body;
  if (typeof html !== "string" || !html) throw new HttpError(400, "bad_html", "`html` is required.");
  if (typeof expiresIn !== "string" || !(expiresIn in TIERS))
    throw new HttpError(400, "bad_expiry", `expiresIn must be one of ${Object.keys(TIERS).join(", ")}.`);
  if (title !== undefined && (typeof title !== "string" || title.length > 120))
    throw new HttpError(400, "bad_title", "title must be a string of at most 120 characters.");
  if (
    password !== undefined &&
    password !== null &&
    (typeof password !== "string" || password.length < 6 || password.length > 128)
  )
    throw new HttpError(400, "bad_password", "password must be 6 to 128 characters.");

  const bytes = new TextEncoder().encode(html);
  if (bytes.byteLength > l.maxUploadBytes)
    throw new HttpError(413, "too_large", "That file is too large to share.");
  // Only the app's own export shape is accepted: a standalone HTML page that draws an SVG board.
  if (!/^﻿?\s*<!doctype html/i.test(html) || !html.includes("<svg"))
    throw new HttpError(422, "not_an_export", "Only Visual Thinker HTML exports can be shared.");

  const now = Date.now();
  const day = Math.floor(now / 86_400_000);
  if ((await bump(env.KV, `rl:share:${uid}:${day}`, 86_400)) > l.maxSharesPerDay)
    throw new HttpError(429, "daily_limit", "Daily share limit reached. Try again tomorrow.");
  const owned = await env.KV.list({ prefix: `own:${uid}:`, limit: l.maxActiveShares });
  if (owned.keys.length >= l.maxActiveShares)
    throw new HttpError(409, "quota_exceeded", "Too many active shares. Delete one first.");

  const tier = expiresIn as Tier;
  const id = randomToken(16);
  const ttl = TIERS[tier] * 86_400;
  const rec: ShareRecord = {
    id,
    uid,
    title: (title as string | undefined)?.trim() ?? "",
    tier,
    createdAt: now,
    expiresAt: now + ttl * 1000,
    size: bytes.byteLength,
  };
  if (typeof password === "string") {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    rec.pw = { salt: b64url(salt), hash: await hashPassword(password, salt), iter: PBKDF2_ITERATIONS };
  }

  // Objects first: a failure after this point leaves only unreachable files that the bucket lifecycle sweeps.
  const { page, thumb } = splitThumbnail(html);
  const stored = new TextEncoder().encode(page);
  rec.size = stored.byteLength;
  await env.BUCKET.put(objectKey(tier, id), stored, {
    httpMetadata: { contentType: "text/html; charset=utf-8" },
  });
  await putThumbnail(env, rec, thumb);
  const meta: ShareMeta = {
    title: rec.title,
    tier,
    createdAt: rec.createdAt,
    expiresAt: rec.expiresAt,
    size: rec.size,
    protected: !!rec.pw,
  };
  await env.KV.put(`share:${id}`, JSON.stringify(rec), { expirationTtl: ttl + 60 });
  await env.KV.put(`own:${uid}:${id}`, "", { expirationTtl: ttl + 60, metadata: meta });

  return json(
    {
      id,
      url: `${env.PUBLIC_BASE_URL.replace(/\/+$/, "")}/s/${id}`,
      expiresAt: new Date(rec.expiresAt).toISOString(),
      protected: meta.protected,
    },
    201,
  );
}

/** GET /v1/shares - the caller's active shares. */
export async function list(request: Request, env: Env): Promise<Response> {
  await throttle(env.RL_API, clientIp(request));
  const { uid } = await requireSession(request, env);
  const prefix = `own:${uid}:`;
  const res = await env.KV.list<ShareMeta>({ prefix, limit: limits(env).maxActiveShares });
  const base = env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  const now = Date.now();
  const shares = res.keys
    .filter((k) => k.metadata && k.metadata.expiresAt > now)
    .map((k) => {
      const id = k.name.slice(prefix.length);
      const m = k.metadata!;
      return {
        id,
        url: `${base}/s/${id}`,
        title: m.title,
        createdAt: new Date(m.createdAt).toISOString(),
        expiresAt: new Date(m.expiresAt).toISOString(),
        protected: m.protected,
        size: m.size,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json({ shares });
}

/** PUT /v1/shares/:id - replaces the page; the link, expiry and password stay as they were. */
export async function update(request: Request, env: Env, id: string): Promise<Response> {
  await throttle(env.RL_API, clientIp(request));
  const { uid } = await requireSession(request, env);
  const l = limits(env);
  const body = await readJson(request, l.maxUploadBytes);
  const { html, title } = body;
  if (typeof html !== "string" || !html) throw new HttpError(400, "bad_html", "`html` is required.");
  if (title !== undefined && title !== null && (typeof title !== "string" || title.length > 120))
    throw new HttpError(400, "bad_title", "title must be a string of at most 120 characters.");
  const bytes = new TextEncoder().encode(html);
  if (bytes.byteLength > l.maxUploadBytes)
    throw new HttpError(413, "too_large", "That file is too large to share.");
  if (!/^﻿?\s*<!doctype html/i.test(html) || !html.includes("<svg"))
    throw new HttpError(422, "not_an_export", "Only Visual Thinker HTML exports can be shared.");

  const rec = ID.test(id) ? await env.KV.get<ShareRecord>(`share:${id}`, "json") : null;
  // Someone else's share looks exactly like a missing one.
  if (!rec || rec.uid !== uid || rec.expiresAt <= Date.now())
    throw new HttpError(404, "not_found", "No such share.");

  const { page, thumb } = splitThumbnail(html);
  const stored = new TextEncoder().encode(page);
  await env.BUCKET.put(objectKey(rec.tier, id), stored, {
    httpMetadata: { contentType: "text/html; charset=utf-8" },
  });
  await putThumbnail(env, rec, thumb);
  rec.size = stored.byteLength;
  if (typeof title === "string") rec.title = title.trim();
  const ttl = Math.max(60, Math.ceil((rec.expiresAt - Date.now()) / 1000)) + 60;
  const meta: ShareMeta = {
    title: rec.title,
    tier: rec.tier,
    createdAt: rec.createdAt,
    expiresAt: rec.expiresAt,
    size: rec.size,
    protected: !!rec.pw,
  };
  await env.KV.put(`share:${id}`, JSON.stringify(rec), { expirationTtl: ttl });
  await env.KV.put(`own:${uid}:${id}`, "", { expirationTtl: ttl, metadata: meta });
  return json({
    id,
    url: `${env.PUBLIC_BASE_URL.replace(/\/+$/, "")}/s/${id}`,
    expiresAt: new Date(rec.expiresAt).toISOString(),
    protected: meta.protected,
  });
}

/** DELETE /v1/shares/:id */
export async function remove(request: Request, env: Env, id: string): Promise<Response> {
  await throttle(env.RL_API, clientIp(request));
  const { uid } = await requireSession(request, env);
  const rec = ID.test(id) ? await env.KV.get<ShareRecord>(`share:${id}`, "json") : null;
  // Someone else's share looks exactly like a missing one.
  if (!rec || rec.uid !== uid) throw new HttpError(404, "not_found", "No such share.");
  await env.BUCKET.delete([objectKey(rec.tier, id), thumbKey(rec.tier, id)]);
  await Promise.all([env.KV.delete(`share:${id}`), env.KV.delete(`own:${uid}:${id}`)]);
  return new Response(null, { status: 204 });
}
