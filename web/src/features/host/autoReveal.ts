import type { HostedGame } from "../../lib/contract.ts";
import { AUTO_REVEAL_AFTER_CLOSE_MS } from "../../lib/timing.ts";

type QuestionTiming = Pick<HostedGame, "phase" | "opens_at" | "closes_at" | "answered" | "player_count">;

/** Return how long the projector waits before it reveals the answer on its own, or null outside an open question. */
export function autoRevealDelay(game: QuestionTiming, nowMs: number): number | null {
  if (game.phase !== "question" || game.opens_at === null || game.closes_at === null) return null;
  const everyoneAnswered = game.player_count > 0 && (game.answered ?? 0) >= game.player_count;
  if (everyoneAnswered && nowMs >= game.opens_at) return 0;
  return Math.max(0, game.closes_at + AUTO_REVEAL_AFTER_CLOSE_MS - nowMs);
}
