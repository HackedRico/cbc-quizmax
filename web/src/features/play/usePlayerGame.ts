import { useCallback, useEffect, useRef, useState } from "react";
import { ServerClock } from "../../lib/clock.ts";
import type { Rpc } from "../../lib/rpc.ts";
import { nextPollDelay, retryDelay, sleep } from "../../lib/timing.ts";
import type { PendingAnswer } from "./screen.ts";
import { type PlayerState, playerStateSchema, submitReplySchema } from "../../lib/contract.ts";

const OFFLINE_AFTER_FAILURES = 2;
const SUBMIT_ATTEMPTS = 6;
const SUBMIT_TIMEOUT_MS = 6000;

export type PlayerGame = {
  state: PlayerState | null;
  offline: boolean;
  pending: PendingAnswer | null;
  clock: ServerClock;
  submit: (choice: number) => void;
};

/** Poll the player's game on a phase-aware schedule and send answers with retries. */
export function usePlayerGame(token: string, rpc: Rpc): PlayerGame {
  const [clock] = useState(() => new ServerClock());
  const [state, setState] = useState<PlayerState | null>(null);
  const [failures, setFailures] = useState(0);
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const pollNow = useRef<() => void>(() => {});
  const stateRef = useRef<PlayerState | null>(null);

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    let failureCount = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(poll, ms);
    };

    async function poll(): Promise<void> {
      if (inFlight || stopped) return;
      inFlight = true;
      const sentAt = Date.now();
      const result = await rpc("player_state", { p_token: token });
      inFlight = false;
      if (stopped) return;

      const parsed = result.kind === "ok" ? playerStateSchema.safeParse(result.data) : null;
      if (!parsed?.success) {
        failureCount += 1;
        setFailures(failureCount);
        schedule(retryDelay(failureCount));
        return;
      }
      failureCount = 0;
      setFailures(0);
      const next = parsed.data;
      clock.observe(next.server_now, sentAt, Date.now());
      stateRef.current = next;
      setState(next);
      if (next.status === "ok") {
        schedule(nextPollDelay({ phase: next.phase, nowMs: clock.now(), opensAtMs: next.opens_at, closesAtMs: next.closes_at }));
      }
    }

    const onVisibility = () => {
      if (!document.hidden) void poll();
    };
    pollNow.current = () => void poll();
    document.addEventListener("visibilitychange", onVisibility);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token, rpc, clock]);

  const submit = useCallback(
    (choice: number) => {
      const current = stateRef.current;
      if (current?.status !== "ok" || current.phase !== "question") return;
      const { position, opens_at: opensAt } = current;
      setPending({ opensAt, choice, status: "sending" });

      void (async () => {
        for (let attempt = 1; attempt <= SUBMIT_ATTEMPTS; attempt += 1) {
          const result = await rpc("submit_answer", { p_token: token, p_position: position, p_choice: choice }, SUBMIT_TIMEOUT_MS);
          if (result.kind === "rejected") break;
          const reply = result.kind === "ok" ? submitReplySchema.safeParse(result.data) : null;
          if (!reply?.success) {
            await sleep(retryDelay(attempt));
            continue;
          }
          switch (reply.data.status) {
            case "locked":
              setPending({ opensAt, choice: reply.data.choice, status: "locked" });
              return;
            case "early":
              await sleep(Math.max(250, (opensAt ?? 0) - clock.now()));
              continue;
            case "late":
              setPending({ opensAt, choice, status: "late" });
              pollNow.current();
              return;
            case "closed":
            case "gone":
              pollNow.current();
              return;
            default: {
              const exhaustive: never = reply.data;
              return exhaustive;
            }
          }
        }
        pollNow.current();
      })();
    },
    [rpc, token, clock],
  );

  return { state, offline: failures >= OFFLINE_AFTER_FAILURES, pending, clock, submit };
}
