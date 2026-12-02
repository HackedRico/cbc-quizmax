import { useCallback, useState } from "react";
import type { ServerClock } from "../../lib/clock.ts";
import type { Rpc } from "../../lib/rpc.ts";
import { nextPollDelay, retryDelay, sleep } from "../../lib/timing.ts";
import { usePolledState } from "../../ui/usePolledState.ts";
import type { PendingAnswer } from "./screen.ts";
import { type PlayerState, playerStateSchema, submitReplySchema } from "../../lib/contract.ts";

const SUBMIT_ATTEMPTS = 6;
const SUBMIT_TIMEOUT_MS = 6000;

export type PlayerGame = {
  state: PlayerState | null;
  offline: boolean;
  pending: PendingAnswer | null;
  clock: ServerClock;
  submit: (choice: number) => void;
};

const playerPollDelay = (state: PlayerState, clock: ServerClock) =>
  state.status === "ok"
    ? nextPollDelay({ phase: state.phase, nowMs: clock.now(), opensAtMs: state.opens_at, closesAtMs: state.closes_at })
    : null;

/** Poll the player's game on a phase-aware schedule and send answers with retries. */
export function usePlayerGame(token: string, rpc: Rpc): PlayerGame {
  const load = useCallback(() => rpc("player_state", { p_token: token }), [rpc, token]);
  const { state, latest, offline, clock, pollNow } = usePolledState(load, playerStateSchema, playerPollDelay);
  const [pending, setPending] = useState<PendingAnswer | null>(null);

  const submit = useCallback(
    (choice: number) => {
      const current = latest.current;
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
              pollNow();
              return;
            case "closed":
            case "gone":
              pollNow();
              return;
            default: {
              const exhaustive: never = reply.data;
              return exhaustive;
            }
          }
        }
        pollNow();
      })();
    },
    [rpc, token, clock, latest, pollNow],
  );

  return { state, offline, pending, clock, submit };
}
