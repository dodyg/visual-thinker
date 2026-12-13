import { hmacHex, randomCode, randomToken, safeEqual, sha256Hex } from "./crypto";
import { OTP_COOLDOWN_S, OTP_MAX_ATTEMPTS, OTP_MAX_PER_HOUR, OTP_TTL_S, TOKEN_TTL_S, type Env } from "./env";
import { HttpError, bump, clientIp, json, readJson, throttle } from "./http";
import { sendCode } from "./mail";

interface OtpRecord {
  h: string;
  attempts: number;
  createdAt: number;
}
interface TokenRecord {
  uid: string;
  createdAt: number;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@.]{2,63}$/;

function normalizeEmail(env: Env, raw: unknown): string {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email))
    throw new HttpError(400, "bad_email", "Enter a valid email address.");
  const allowed = (env.ALLOWED_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(email.split("@")[1]!))
    throw new HttpError(403, "email_domain_not_allowed", "Sharing is not available for this email domain.");
  return email;
}

/** Stable pseudonymous identity: the service never stores the address itself. */
const userId = (env: Env, email: string) => hmacHex(env.SERVER_SECRET, `uid:${email}`);
const codeHash = (env: Env, uid: string, code: string) => hmacHex(env.SERVER_SECRET, `otp:${uid}:${code}`);

/** POST /v1/auth/start - emails a one-time code. Always answers 202 for a valid address. */
export async function start(request: Request, env: Env): Promise<Response> {
  await throttle(env.RL_AUTH, clientIp(request));
  const body = await readJson(request, 4096);
  const email = normalizeEmail(env, body.email);
  const uid = await userId(env, email);
  const now = Math.floor(Date.now() / 1000);

  const existing = await env.KV.get<OtpRecord>(`otp:${uid}`, "json");
  if (existing && now - existing.createdAt < OTP_COOLDOWN_S)
    return json({ status: "sent", retryAfter: OTP_COOLDOWN_S - (now - existing.createdAt) }, 202);

  // Only codes that were really sent count, so a mail outage cannot lock an address out.
  const hourKey = `rl:otp:${uid}:${Math.floor(now / 3600)}`;
  if (Number((await env.KV.get(hourKey)) ?? "0") >= OTP_MAX_PER_HOUR)
    throw new HttpError(429, "rate_limited", "Too many codes requested. Try again later.", {
      "retry-after": "3600",
    });

  const code = randomCode();
  const rec: OtpRecord = { h: await codeHash(env, uid, code), attempts: 0, createdAt: now };
  await env.KV.put(`otp:${uid}`, JSON.stringify(rec), { expirationTtl: OTP_TTL_S });
  try {
    await sendCode(env, email, code);
  } catch (e) {
    await env.KV.delete(`otp:${uid}`);
    console.error("mail failed", e instanceof Error ? e.message : e);
    throw new HttpError(502, "mail_failed", "Could not send the email. Try again later.");
  }
  await bump(env.KV, hourKey, 3600);
  return json({ status: "sent", retryAfter: OTP_COOLDOWN_S }, 202);
}

/** POST /v1/auth/verify - trades a valid code for a device token. */
export async function verify(request: Request, env: Env): Promise<Response> {
  await throttle(env.RL_AUTH, clientIp(request));
  const body = await readJson(request, 4096);
  const email = normalizeEmail(env, body.email);
  const code = typeof body.code === "string" ? body.code.replace(/\D/g, "") : "";
  const bad = new HttpError(400, "invalid_code", "That code is wrong or has expired.");
  if (code.length !== 8) throw bad;

  const uid = await userId(env, email);
  const key = `otp:${uid}`;
  const rec = await env.KV.get<OtpRecord>(key, "json");
  if (!rec) throw bad;
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    await env.KV.delete(key);
    throw bad;
  }
  // Count the attempt before comparing so a slow reply cannot buy extra guesses.
  const ttl = Math.max(60, OTP_TTL_S - (Math.floor(Date.now() / 1000) - rec.createdAt));
  await env.KV.put(key, JSON.stringify({ ...rec, attempts: rec.attempts + 1 }), { expirationTtl: ttl });
  if (!(await safeEqual(rec.h, await codeHash(env, uid, code)))) throw bad;

  await env.KV.delete(key);
  const token = `vt_${randomToken(32)}`;
  const now = Date.now();
  await env.KV.put(
    `tok:${await sha256Hex(token)}`,
    JSON.stringify({ uid, createdAt: now } satisfies TokenRecord),
    {
      expirationTtl: TOKEN_TTL_S,
    },
  );
  return json({ token, expiresAt: new Date(now + TOKEN_TTL_S * 1000).toISOString() });
}

export interface Session {
  uid: string;
  tokenKey: string;
}

/** Resolves the bearer token. Every non-auth `/v1` call goes through here. */
export async function requireSession(request: Request, env: Env): Promise<Session> {
  const m = /^Bearer (vt_[A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "");
  if (!m) throw new HttpError(401, "unauthorized", "Sign in with your email first.");
  const tokenKey = `tok:${await sha256Hex(m[1]!)}`;
  const rec = await env.KV.get<TokenRecord>(tokenKey, "json");
  if (!rec) throw new HttpError(401, "unauthorized", "Your sign-in expired. Verify your email again.");
  return { uid: rec.uid, tokenKey };
}

/** POST /v1/auth/logout */
export async function logout(request: Request, env: Env): Promise<Response> {
  const s = await requireSession(request, env);
  await env.KV.delete(s.tokenKey);
  return new Response(null, { status: 204 });
}
