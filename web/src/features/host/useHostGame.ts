import { useCallback, useEffect, useRef, useState } from "react";
import type { ServerClock } from "../../lib/clock.ts";
import type { Rpc, RpcResult } from "../../lib/rpc.ts";
import { POLL_MS } from "../../lib/timing.ts";
import { usePolledState } from "../../ui/usePolledState.ts";
import { type HostState, packListSchema, hostStateSchema, type Pack } from "../../lib/contract.ts";
import { autoRevealDelay } from "./autoReveal.ts";

export type HostGame = {
  state: HostState | null;
  offline: boolean;
  clock: ServerClock;
  busy: boolean;
  actionError: string | null;
  advance: () => void;
  setJoinLocked: (locked: boolean) => void;
  kick: (playerId: string) => void;
  kickRecent: (seconds: number) => void;
  end: () => Promise<boolean>;
  restart: (packId: string | null) => Promise<string | null>;
  listPacks: () => Promise<Pack[] | string>;
};

const hostPollDelay = (state: HostState) => (state.status === "ok" ? POLL_MS.host : null);

/** Poll the host view every second, run host actions, and reveal each answer once time runs out or everyone answers. */
export function useHostGame(token: string, rpc: Rpc): HostGame {
  const load = useCallback(() => rpc("host_state", { p_host_token: token }), [rpc, token]);
  const { state, latest, offline, clock, pollNow } = usePolledState(load, hostStateSchema, hostPollDelay);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      setBusy(true);
      const result = await rpc(fn, { p_host_token: token, ...args });
      setBusy(false);
      setActionError(failureMessage(result));
      pollNow();
      return result;
    },
    [rpc, token, pollNow],
  );

  const advance = useCallback(() => {
    const current = latest.current;
    if (current?.status !== "ok" || busy) return;
    const counting = current.phase === "question" && current.opens_at !== null && clock.now() < current.opens_at;
    if (counting) return;
    void run("host_advance", { p_phase: current.phase, p_position: current.position });
  }, [run, busy, clock, latest]);

  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  }, [advance]);
  useEffect(() => {
    if (state?.status !== "ok") return;
    const delay = autoRevealDelay(state, clock.now());
    if (delay === null) return;
    const timer = setTimeout(() => advanceRef.current(), delay);
    return () => clearTimeout(timer);
  }, [state, clock]);

  const restart = useCallback(
    async (packId: string | null) => failureMessage(await run("host_restart", { p_pack_id: packId })),
    [run],
  );

  const listPacks = useCallback(async () => {
    const result = await rpc("host_packs", { p_host_token: token });
    const parsed = result.kind === "ok" ? packListSchema.safeParse(result.data) : null;
    if (parsed?.success) return parsed.data;
    return failureMessage(result) ?? "The pack list came back in a shape this page does not read. Reload the page.";
  }, [rpc, token]);

  return {
    state,
    offline,
    clock,
    busy,
    actionError,
    advance,
    setJoinLocked: (locked) => void run("host_set_join_locked", { p_locked: locked }),
    kick: (playerId) => void run("host_kick", { p_player: playerId }),
    kickRecent: (seconds) => void run("host_kick_recent", { p_seconds: seconds }),
    end: async () => (await run("end_game", {})).kind === "ok",
    restart,
    listPacks,
  };
}

function failureMessage(result: RpcResult): string | null {
  switch (result.kind) {
    case "ok":
      return null;
    case "rejected":
      return result.message;
    case "offline":
      return "No connection to the game server. Check the Wi-Fi and try again.";
    default: {
      const exhaustive: never = result;
      return exhaustive;
    }
  }
}
