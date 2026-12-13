export interface Env {
  KV: KVNamespace;
  BUCKET: R2Bucket;
  /** HMAC key for identities, codes, cookies. `wrangler secret put SERVER_SECRET` (32+ random chars). */
  SERVER_SECRET: string;
  /** Cloudflare Email Service (`send_email` binding). */
  EMAIL: SendEmail;
  PUBLIC_BASE_URL: string;
  MAIL_FROM: string;
  /** Comma separated; empty allows any domain. */
  ALLOWED_EMAIL_DOMAINS?: string;
  MAX_UPLOAD_BYTES?: string;
  MAX_ACTIVE_SHARES?: string;
  MAX_SHARES_PER_DAY?: string;
  RL_AUTH?: RateLimit;
  RL_API?: RateLimit;
  RL_VIEW?: RateLimit;
}

/** Expiry tiers a share can pick, in days. */
export const TIERS = { "1d": 1, "3d": 3, "7d": 7, "14d": 14, "30d": 30 } as const;
export type Tier = keyof typeof TIERS;

export const OTP_TTL_S = 600;
export const OTP_COOLDOWN_S = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_HOUR = 5;
export const TOKEN_TTL_S = 30 * 86400;
export const UNLOCK_COOKIE_TTL_S = 3600;
export const UNLOCK_MAX_FAILS = 10;
export const UNLOCK_FAIL_WINDOW_S = 900;

const int = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : d;
};

export const limits = (env: Env) => ({
  maxUploadBytes: int(env.MAX_UPLOAD_BYTES, 10 * 1024 * 1024),
  maxActiveShares: int(env.MAX_ACTIVE_SHARES, 50),
  maxSharesPerDay: int(env.MAX_SHARES_PER_DAY, 20),
});
