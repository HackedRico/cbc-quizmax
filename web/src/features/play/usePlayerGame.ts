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

const pollDelay = (state: PlayerState, clock: ServerClock, answered: boolean) =>
  state.status === "ok"
    ? nextPollDelay({
        phase: state.phase,
        nowMs: clock.now(),
        opensAtMs: state.opens_at,
        closesAtMs: state.closes_at,
        hasQuestion: state.choices !== null,
        answered,
      })
    : null;

const playerPollDelay = (state: PlayerState, clock: ServerClock) =>
  pollDelay(state, clock, state.status === "ok" && state.my_choice !== null);

/** Poll the player's game on a phase-aware schedule and send answers with retries. */
export function usePlayerGame(token: string, rpc: Rpc): PlayerGame {
  const load = useCallback(() => rpc("player_state", { p_token: token }), [rpc, token]);
  const { state, latest, offline, clock, pollNow, pollWithin } = usePolledState(load, playerStateSchema, playerPollDelay);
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
            case "locked": {
              setPending({ opensAt, choice: reply.data.choice, status: "locked" });
              const delay = latest.current ? pollDelay(latest.current, clock, true) : null;
              if (delay !== null) pollWithin(delay);
              return;
            }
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
    [rpc, token, clock, latest, pollNow, pollWithin],
  );

  return { state, offline, pending, clock, submit };
}
