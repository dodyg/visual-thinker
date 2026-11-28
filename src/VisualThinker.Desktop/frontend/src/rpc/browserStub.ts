// In-memory stand-in for `@neoastra/client`, used by the browser preview (vite.browser.config.ts) and e2e tests.
// Every command name here must exist in obj/neoastra/neoastra.manifest.json (see browserStub.test.ts).

type Handler = (request: unknown) => unknown;

export const stubCommands: Record<string, Handler> = {
  "greeting.hello": (request) => ({ message: `Hello, ${(request as { name: string }).name}!` }),
};

export async function invoke<TReq, TRes>(command: string, request: TReq): Promise<TRes> {
  const handler = stubCommands[command];
  if (!handler) throw new Error(`browserStub: no handler for "${command}"`);
  return handler(request) as TRes;
}

export function invokeChannel(): never {
  throw new Error("browserStub: channels are not supported");
}

export async function subscribe(): Promise<() => void> {
  return () => {};
}

export type NeoRpcCallOptions = Record<string, unknown>;
export type NeoRpcUnsubscribe = () => void;
