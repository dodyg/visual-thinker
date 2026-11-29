// The only place the generated RPC client is imported. Components get `Api` through `useApi()`, so tests and the
// browser preview can inject a fake (see browserStub.ts for the preview's in-memory host).
import { createContext, useContext } from "react";
import { agent, app, board, exporter, settings } from "#neoastra";

export const api = { board, exporter, settings, app, agent };
export type Api = typeof api;

export const ApiContext = createContext<Api>(api);
export const useApi = (): Api => useContext(ApiContext);
