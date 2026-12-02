import { useCallback, useEffect, useRef, useState } from "react";
import { ServerClock } from "../../lib/clock.ts";
import type { Rpc, RpcResult } from "../../lib/rpc.ts";
import { POLL_MS, retryDelay } from "../../lib/timing.ts";
import { type HostState, hostPacksSchema, hostStateSchema, type Pack } from "../../lib/contract.ts";

const OFFLINE_AFTER_FAILURES = 2;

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

/** Poll the host view every second and run host actions, refreshing right after each one. */
export function useHostGame(token: string, rpc: Rpc): HostGame {
  const [clock] = useState(() => new ServerClock());
  const [state, setState] = useState<HostState | null>(null);
  const [failures, setFailures] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const refresh = useRef<() => void>(() => {});
  const stateRef = useRef<HostState | null>(null);

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    let pollAgain = false;
    let failureCount = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll(): Promise<void> {
      if (stopped) return;
      if (inFlight) {
        pollAgain = true;
        return;
      }
      inFlight = true;
      clearTimeout(timer);
      const sentAt = Date.now();
      const result = await rpc("host_state", { p_host_token: token });
      inFlight = false;
      if (stopped) return;
      const parsed = result.kind === "ok" ? hostStateSchema.safeParse(result.data) : null;
      if (!parsed?.success) {
        failureCount += 1;
        setFailures(failureCount);
        timer = setTimeout(poll, retryDelay(failureCount));
        return;
      }
      failureCount = 0;
      setFailures(0);
      clock.observe(parsed.data.server_now, sentAt, Date.now());
      stateRef.current = parsed.data;
      setState(parsed.data);
      if (parsed.data.status === "ok") timer = setTimeout(poll, pollAgain ? 0 : POLL_MS.host);
      pollAgain = false;
    }

    refresh.current = () => void poll();
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [token, rpc, clock]);

  const run = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      setBusy(true);
      const result = await rpc(fn, { p_host_token: token, ...args });
      setBusy(false);
      setActionError(failureMessage(result));
      refresh.current();
      return result;
    },
    [rpc, token],
  );

  const advance = useCallback(() => {
    const current = stateRef.current;
    if (current?.status !== "ok" || busy) return;
    const counting = current.phase === "question" && current.opens_at !== null && clock.now() < current.opens_at;
    if (counting) return;
    void run("host_advance", { p_phase: current.phase, p_position: current.position });
  }, [run, busy, clock]);

  const restart = useCallback(
    async (packId: string | null) => failureMessage(await run("host_restart", { p_pack_id: packId })),
    [run],
  );

  const listPacks = useCallback(async () => {
    const result = await rpc("host_packs", { p_host_token: token });
    const parsed = result.kind === "ok" ? hostPacksSchema.safeParse(result.data) : null;
    if (parsed?.success) return parsed.data;
    return failureMessage(result) ?? "The pack list came back in a shape this page does not read. Reload the page.";
  }, [rpc, token]);

  return {
    state,
    offline: failures >= OFFLINE_AFTER_FAILURES,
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
