export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string = code,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export const API_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...API_HEADERS, ...extra },
  });
}

export function errorResponse(e: HttpError): Response {
  return json({ error: { code: e.code, message: e.message } }, e.status, e.headers);
}

/** Reads a body, refusing anything over `max` bytes without buffering past it. */
export async function readBody(request: Request, max: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > max) throw new HttpError(413, "too_large", `Body exceeds ${max} bytes.`);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new HttpError(413, "too_large", `Body exceeds ${max} bytes.`);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

export async function readJson(request: Request, max: number): Promise<Record<string, unknown>> {
  const ct = request.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().startsWith("application/json"))
    throw new HttpError(415, "unsupported_media_type", "Send application/json.");
  const bytes = await readBody(request, max);
  try {
    const v: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, "bad_json", "Body must be a JSON object.");
}

export const clientIp = (request: Request) => request.headers.get("cf-connecting-ip") ?? "unknown";

/** Applies a Workers Rate Limiting binding when configured. */
export async function throttle(rl: RateLimit | undefined, key: string): Promise<void> {
  if (!rl) return;
  const { success } = await rl.limit({ key });
  if (!success)
    throw new HttpError(429, "rate_limited", "Too many requests. Try again shortly.", {
      "retry-after": "60",
    });
}

/** Fixed-window counter in KV. Approximate (KV is eventually consistent) - a guard rail, not a hard lock. */
export async function bump(kv: KVNamespace, key: string, ttl: number): Promise<number> {
  const n = Number((await kv.get(key)) ?? "0") + 1;
  await kv.put(key, String(n), { expirationTtl: Math.max(ttl, 60) });
  return n;
}
