import type { Env } from "./env";

/** `"Name <a@b.c>"` or a bare address, as the structured sender the Email Service binding takes. */
function sender(from: string): string | { email: string; name: string } {
  const m = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/.exec(from);
  return m ? { email: m[2]!, name: m[1]! } : from.trim();
}

/** Sends the sign-in code with Cloudflare Email Service (the `EMAIL` send_email binding). */
export async function sendCode(env: Env, to: string, code: string): Promise<void> {
  await env.EMAIL.send({
    from: sender(env.MAIL_FROM),
    to,
    subject: `Your Visual Thinker code: ${code}`,
    text: `Your Visual Thinker sharing code is ${code}.\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
  });
}
