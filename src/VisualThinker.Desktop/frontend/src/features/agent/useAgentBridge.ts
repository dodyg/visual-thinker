import { useEffect } from "react";
import type { Api } from "@/rpc/api";
import { AgentCommandError, runAgentCommand } from "./agentCommands";

type AgentRpc = Pick<Api["agent"], "ready" | "respond" | "onCommandRequested">;

/**
 * Listens for drawing commands from agents (MCP) and answers each one. Commands run one at a time, in the order they
 * arrived, because a command may be asynchronous (tidy layout) and the next one must see its result.
 */
export function useAgentBridge(api: { agent: AgentRpc }): void {
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | null = null;
    let queue: Promise<unknown> = Promise.resolve();

    const answer = async (e: { id: string; tool: string; argsJson: string }): Promise<void> => {
      let reply: { ok: boolean; json: string | null; error: string | null };
      try {
        const result = await runAgentCommand(e.tool, JSON.parse(e.argsJson) as unknown);
        reply = { ok: true, json: JSON.stringify(result ?? null), error: null };
      } catch (err) {
        const message = err instanceof AgentCommandError ? err.message : `The command failed: ${err instanceof Error ? err.message : String(err)}`;
        reply = { ok: false, json: null, error: message };
      }
      await api.agent.respond({ id: e.id, ...reply }).catch(() => undefined);
    };

    void api.agent
      .onCommandRequested?.((e) => {
        queue = queue.then(() => answer(e));
      })
      .then(async (unsubscribe) => {
        if (disposed) {
          unsubscribe();
          return;
        }
        stop = unsubscribe;
        await api.agent.ready({});
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      stop?.();
    };
  }, [api]);
}
