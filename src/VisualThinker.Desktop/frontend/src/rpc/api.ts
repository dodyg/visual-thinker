// The only place the generated RPC client is imported. Components get `Api` through `useApi()`, so tests and the
// browser preview can inject a fake (see browserStub.ts for the preview's in-memory host).
import { createContext, useContext } from "react";
import * as generated from "#neoastra";
import { agent, app, board, exporter, settings, share } from "#neoastra";

// The generated debug service exists only when the host is built in Debug configuration.
const debug = Reflect.get(generated, "debug") as
  | { getEdits: (request: Record<string, never>) => Promise<{ shapes: number; label: string }> }
  | undefined;

export const api = { board, exporter, settings, share, app, agent, debug };
export type Api = typeof api;

export const ApiContext = createContext<Api>(api);
export const useApi = (): Api => useContext(ApiContext);
