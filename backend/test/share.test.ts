import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";

const raw = env as unknown as Env;
// The per-IP limiter is exercised on its own below; every request here comes from one fake address.
const E: Env = {
  KV: raw.KV,
  BUCKET: raw.BUCKET,
  SERVER_SECRET: raw.SERVER_SECRET,
  EMAIL: {
    send: async (m: { to: string; text: string }) => (
      sent.push({ to: m.to, code: /\b(\d{8})\b/.exec(m.text)![1]! }),
      { messageId: "m" }
    ),
  } as unknown as SendEmail,
  PUBLIC_BASE_URL: raw.PUBLIC_BASE_URL,
  MAIL_FROM: raw.MAIL_FROM,
};
const HTML = "<!doctype html><html><body><svg viewBox='0 0 1 1'></svg><script>1</script></body></html>";
const call = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://share.test${path}`, init), E);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

let sent: { to: string; code: string }[] = [];
let n = 0;

beforeEach(() => {
  sent = [];
});

async function signIn(): Promise<{ token: string; email: string }> {
  const email = `user${++n}@example.com`;
  expect((await post("/v1/auth/start", { email })).status).toBe(202);
  const res = await post("/v1/auth/verify", { email, code: sent.at(-1)!.code });
  expect(res.status).toBe(200);
  return { token: ((await res.json()) as { token: string }).token, email };
}
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

describe("email sign-in", () => {
  it("emails a code and trades it for a token, once", async () => {
    const email = "a@example.com";
    await post("/v1/auth/start", { email });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(email);
    expect((await post("/v1/auth/verify", { email, code: sent[0]!.code })).status).toBe(200);
    expect((await post("/v1/auth/verify", { email, code: sent[0]!.code })).status).toBe(400);
  });

  it("rejects a wrong code and locks the code after five tries", async () => {
    const email = "b@example.com";
    await post("/v1/auth/start", { email });
    const real = sent[0]!.code;
    const wrong = real === "00000000" ? "11111111" : "00000000";
    for (let i = 0; i < 5; i++)
      expect((await post("/v1/auth/verify", { email, code: wrong })).status).toBe(400);
    expect((await post("/v1/auth/verify", { email, code: real })).status).toBe(400);
  });

  it("sends from the configured sender, with a display name", async () => {
    const seen: { from: unknown }[] = [];
    const spy = {
      send: async (m: { from: unknown }) => (seen.push(m), { messageId: "m" }),
    } as unknown as SendEmail;
    await worker.fetch(
      new Request("https://share.test/v1/auth/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "from@example.com" }),
      }),
      { ...E, EMAIL: spy, MAIL_FROM: "Visual Thinker <noreply@mail.test>" },
    );
    expect(seen[0]!.from).toEqual({ email: "noreply@mail.test", name: "Visual Thinker" });
  });

  it("answers 502 when the mail service fails, and does not use up the hourly allowance", async () => {
    const broken = {
      send: async () => {
        throw Object.assign(new Error("nope"), { code: "E_SENDER_NOT_VERIFIED" });
      },
    } as unknown as SendEmail;
    const start = () =>
      worker.fetch(
        new Request("https://share.test/v1/auth/start", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: "down@example.com" }),
        }),
        { ...E, EMAIL: broken },
      );
    for (let i = 0; i < 7; i++) expect((await start()).status).toBe(502);
  });

  it("does not resend inside the cooldown", async () => {
    await post("/v1/auth/start", { email: "c@example.com" });
    const again = await post("/v1/auth/start", { email: "c@example.com" });
    expect(again.status).toBe(202);
    expect(sent).toHaveLength(1);
  });

  it("rejects malformed addresses and disallowed domains", async () => {
    expect((await post("/v1/auth/start", { email: "nope" })).status).toBe(400);
    const strict = { ...E, ALLOWED_EMAIL_DOMAINS: "corp.test" } as Env;
    const res = await worker.fetch(
      new Request("https://share.test/v1/auth/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "x@example.com" }),
      }),
      strict,
    );
    expect(res.status).toBe(403);
  });
});

describe("API protection", () => {
  it("throttles by IP when the limiter says no", async () => {
    const deny = { limit: async () => ({ success: false }) } as RateLimit;
    const res = await worker.fetch(
      new Request("https://share.test/v1/auth/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "z@example.com" }),
      }),
      { ...E, RL_AUTH: deny },
    );
    expect(res.status).toBe(429);
    expect(sent).toHaveLength(0);
  });

  it("refuses every share call without a valid token", async () => {
    expect((await call("/v1/shares")).status).toBe(401);
    expect((await post("/v1/shares", { html: HTML, expiresIn: "1d" })).status).toBe(401);
    expect((await call("/v1/shares", { headers: bearer("vt_" + "A".repeat(43)) })).status).toBe(401);
    expect((await call("/v1/shares/abc", { method: "DELETE" })).status).toBe(401);
  });

  it("stops working after logout", async () => {
    const { token } = await signIn();
    expect((await call("/v1/shares", { headers: bearer(token) })).status).toBe(200);
    expect((await call("/v1/auth/logout", { method: "POST", headers: bearer(token) })).status).toBe(204);
    expect((await call("/v1/shares", { headers: bearer(token) })).status).toBe(401);
  });
});

describe("creating shares", () => {
  it("validates input", async () => {
    const h = bearer((await signIn()).token);
    expect((await post("/v1/shares", { html: HTML, expiresIn: "2d" }, h)).status).toBe(400);
    expect((await post("/v1/shares", { html: HTML, expiresIn: "1d", password: "123" }, h)).status).toBe(400);
    expect((await post("/v1/shares", { html: "<p>hi</p>", expiresIn: "1d" }, h)).status).toBe(422);
    const big = { html: HTML + "x".repeat(11 * 1024 * 1024), expiresIn: "1d" };
    expect((await post("/v1/shares", big, h)).status).toBe(413);
  });

  it.each([
    ["1d", 1],
    ["3d", 3],
    ["7d", 7],
    ["14d", 14],
    ["30d", 30],
  ])("offers the %s expiry", async (tier, days) => {
    const h = bearer((await signIn()).token);
    const res = await post("/v1/shares", { html: HTML, expiresIn: tier }, h);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { expiresAt: string; id: string };
    const delta = Date.parse(body.expiresAt) - Date.now();
    expect(Math.abs(delta - days * 86_400_000)).toBeLessThan(10_000);
    expect(await E.BUCKET.head(`${tier}/${body.id}.html`)).not.toBeNull();
  });

  it("enforces the active share quota", async () => {
    const h = bearer((await signIn()).token);
    const small = { ...E, MAX_ACTIVE_SHARES: "2" } as Env;
    const make = () =>
      worker.fetch(
        new Request("https://share.test/v1/shares", {
          method: "POST",
          headers: { "content-type": "application/json", ...h },
          body: JSON.stringify({ html: HTML, expiresIn: "1d" }),
        }),
        small,
      );
    expect((await make()).status).toBe(201);
    expect((await make()).status).toBe(201);
    expect((await make()).status).toBe(409);
  });
});

describe("public shares", () => {
  it("serves the file inside a locked-down sandbox", async () => {
    const h = bearer((await signIn()).token);
    const { id, url } = (await (await post("/v1/shares", { html: HTML, expiresIn: "1d" }, h)).json()) as {
      id: string;
      url: string;
    };
    expect(url).toMatch(new RegExp(`/s/${id}$`));
    const res = await call(`/s/${id}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(HTML);
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toContain("sandbox allow-scripts");
    expect(csp).toContain("connect-src 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("answers 404 for unknown, malformed and expired links alike", async () => {
    expect((await call("/s/" + "A".repeat(22))).status).toBe(404);
    expect((await call("/s/short")).status).toBe(404);
    const h = bearer((await signIn()).token);
    const { id } = (await (await post("/v1/shares", { html: HTML, expiresIn: "1d" }, h)).json()) as {
      id: string;
    };
    const rec = JSON.parse((await E.KV.get(`share:${id}`))!);
    await E.KV.put(`share:${id}`, JSON.stringify({ ...rec, expiresAt: Date.now() - 1 }));
    expect((await call(`/s/${id}`)).status).toBe(404);
  });
});

describe("link previews", () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const meta = `\n<meta name="vt-thumbnail" content="data:image/jpeg;base64,${btoa(String.fromCharCode(...JPEG))}">`;
  const page = (extra = "") => `<!doctype html><html><head><meta charset="utf-8">${extra}</head><body><svg></svg></body></html>`;

  async function share(body: Record<string, unknown>) {
    const h = bearer((await signIn()).token);
    const res = await post("/v1/shares", { expiresIn: "1d", ...body }, h);
    return { id: ((await res.json()) as { id: string }).id, h };
  }

  it("serves the picture and names it in the head, without the embedded copy", async () => {
    const { id, h } = await share({ html: page(meta), title: 'Plan "A" <1>' });
    const html = await (await call(`/s/${id}`)).text();
    expect(html).not.toContain("vt-thumbnail");
    expect(html).toContain('<meta property="og:title" content="Plan &#34;A&#34; &#60;1&#62;">');
    expect(html).toMatch(new RegExp(`<head><meta property="og:type".*og:image" content="[^"]+/s/${id}/thumb\\.jpg\\?v=\\d+"`));
    const img = await call(`/s/${id}/thumb.jpg?v=1`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(JPEG);

    await call(`/v1/shares/${id}`, {
      method: "PUT",
      headers: { ...h, "content-type": "application/json" },
      body: JSON.stringify({ html: page() }),
    });
    expect((await call(`/s/${id}/thumb.jpg`)).status).toBe(404);
    expect(await (await call(`/s/${id}`)).text()).not.toContain("og:image");
  });

  it("keeps no picture for a protected share", async () => {
    const { id } = await share({ html: page(meta), password: "hunter22" });
    expect((await call(`/s/${id}/thumb.jpg`)).status).toBe(404);
    expect(await E.BUCKET.head(`1d/${id}.jpg`)).toBeNull();
    expect(await (await call(`/s/${id}`)).text()).not.toContain("og:");
  });

  it("drops a picture that is not a JPEG, and deletes the picture with the share", async () => {
    const bad = await share({ html: page('\n<meta name="vt-thumbnail" content="data:image/jpeg;base64,PHN2Zz4=">') });
    expect((await call(`/s/${bad.id}/thumb.jpg`)).status).toBe(404);
    const { id, h } = await share({ html: page(meta) });
    expect((await call(`/v1/shares/${id}`, { method: "DELETE", headers: h })).status).toBe(204);
    expect(await E.BUCKET.head(`1d/${id}.jpg`)).toBeNull();
  });
});

describe("password protected shares", () => {
  async function protectedShare() {
    const h = bearer((await signIn()).token);
    const res = await post("/v1/shares", { html: HTML, expiresIn: "7d", password: "hunter22" }, h);
    return { id: ((await res.json()) as { id: string }).id, h };
  }
  const unlock = (id: string, password: string) =>
    call(`/s/${id}/unlock`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "9.9.9.9" },
      body: new URLSearchParams({ password }),
    });

  it("asks for the password and never leaks the file or the hash", async () => {
    const { id } = await protectedShare();
    const res = await call(`/s/${id}`);
    expect(res.status).toBe(401);
    const text = await res.text();
    expect(text).toContain('type="password"');
    expect(text).not.toContain("<svg");
    expect(text).not.toContain("hunter22");
  });

  it("update replaces the page and keeps the link, expiry and password", async () => {
    const { id, h } = await protectedShare();
    const NEW = "<!doctype html><svg>v2</svg>";
    const bob = bearer((await signIn()).token);
    const put = (headers: Record<string, string>, body: unknown) =>
      call(`/v1/shares/${id}`, {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await put(bob, { html: NEW })).status).toBe(404);
    expect((await put(h, { html: "nope" })).status).toBe(422);
    const res = await put(h, { html: NEW });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { protected: boolean }).protected).toBe(true);
    expect((await call(`/s/${id}`)).status).toBe(401);
    const ok = await unlock(id, "hunter22");
    const page = await call(`/s/${id}`, { headers: { cookie: ok.headers.get("set-cookie")!.split(";")[0]! } });
    expect(await page.text()).toBe(NEW);
  });

  it("unlocks with the right password via a scoped cookie", async () => {
    const { id } = await protectedShare();
    expect((await unlock(id, "wrong-one")).status).toBe(401);
    const ok = await unlock(id, "hunter22");
    expect(ok.status).toBe(303);
    const cookie = ok.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toContain(`Path=/s/${id}`);
    const res = await call(`/s/${id}`, { headers: { cookie: cookie.split(";")[0]! } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(HTML);
  });

  it("rejects a forged cookie", async () => {
    const { id } = await protectedShare();
    const exp = Math.floor(Date.now() / 1000) + 600;
    const res = await call(`/s/${id}`, { headers: { cookie: `vt_${id}=${exp}.${"0".repeat(64)}` } });
    expect(res.status).toBe(401);
  });

  it("locks out repeated wrong guesses", async () => {
    const { id } = await protectedShare();
    for (let i = 0; i < 10; i++) expect((await unlock(id, `guess-${i}`)).status).toBe(401);
    expect((await unlock(id, "hunter22")).status).toBe(429);
  });
});

describe("managing shares", () => {
  it("lists and deletes only the caller's own shares", async () => {
    const alice = bearer((await signIn()).token);
    const bob = bearer((await signIn()).token);
    const { id } = (await (
      await post("/v1/shares", { html: HTML, expiresIn: "3d", title: "Plan" }, alice)
    ).json()) as {
      id: string;
    };

    const mine = (await (await call("/v1/shares", { headers: alice })).json()) as {
      shares: { id: string; title: string }[];
    };
    expect(mine.shares.map((s) => s.id)).toEqual([id]);
    expect(mine.shares[0]!.title).toBe("Plan");
    expect(
      ((await (await call("/v1/shares", { headers: bob })).json()) as { shares: unknown[] }).shares,
    ).toEqual([]);

    expect((await call(`/v1/shares/${id}`, { method: "DELETE", headers: bob })).status).toBe(404);
    expect((await call(`/s/${id}`)).status).toBe(200);
    expect((await call(`/v1/shares/${id}`, { method: "DELETE", headers: alice })).status).toBe(204);
    expect((await call(`/s/${id}`)).status).toBe(404);
    expect(await E.BUCKET.head(`3d/${id}.html`)).toBeNull();
  });
});
