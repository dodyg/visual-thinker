import * as auth from "./auth";
import type { Env } from "./env";
import { HttpError, clientIp, errorResponse, json, throttle } from "./http";
import * as shares from "./shares";
import * as viewer from "./view";

async function route(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method;
  let m: RegExpExecArray | null;

  if (pathname === "/healthz") return json({ ok: true });

  if ((m = /^\/s\/([^/]+)$/.exec(pathname))) {
    if (method === "GET" || method === "HEAD") return viewer.view(request, env, m[1]!);
    throw new HttpError(405, "method_not_allowed");
  }
  if ((m = /^\/s\/([^/]+)\/thumb\.jpg$/.exec(pathname))) {
    if (method === "GET" || method === "HEAD") return viewer.thumbnail(request, env, m[1]!);
    throw new HttpError(405, "method_not_allowed");
  }
  if ((m = /^\/s\/([^/]+)\/unlock$/.exec(pathname))) {
    if (method === "POST") return viewer.unlock(request, env, m[1]!);
    throw new HttpError(405, "method_not_allowed");
  }

  if (pathname === "/v1/config" && method === "GET") {
    await throttle(env.RL_API, clientIp(request));
    return shares.config(env);
  }
  if (pathname === "/v1/auth/start" && method === "POST") return auth.start(request, env);
  if (pathname === "/v1/auth/verify" && method === "POST") return auth.verify(request, env);
  if (pathname === "/v1/auth/logout" && method === "POST") return auth.logout(request, env);
  if (pathname === "/v1/shares" && method === "POST") return shares.create(request, env);
  if (pathname === "/v1/shares" && method === "GET") return shares.list(request, env);
  if ((m = /^\/v1\/shares\/([^/]+)$/.exec(pathname)) && method === "PUT")
    return shares.update(request, env, m[1]!);
  if ((m = /^\/v1\/shares\/([^/]+)$/.exec(pathname)) && method === "DELETE")
    return shares.remove(request, env, m[1]!);

  throw new HttpError(404, "not_found", "Unknown endpoint.");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e);
      console.error("unhandled", e instanceof Error ? e.stack : e);
      return json({ error: { code: "internal", message: "Something went wrong." } }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
