export type Phase = "lobby" | "question" | "reveal" | "final";

export const POLL_MS = {
  lobby: 4000,
  reveal: 3500,
  answered: 3500,
  questionCap: 6000,
  final: 15000,
  host: 1000,
  retryBase: 1000,
  retryMax: 15000,
} as const;

const JITTER_MS = 1000;
const QUESTION_PREFETCH_MS = 1500;
export const AUTO_REVEAL_AFTER_CLOSE_MS = 1000;
const REVEAL_POLL_AFTER_CLOSE_MS = AUTO_REVEAL_AFTER_CLOSE_MS + 500;

type Random = () => number;

function jittered(ms: number, random: Random): number {
  return ms - JITTER_MS / 2 + random() * JITTER_MS;
}

/** Return the wait before the next phone poll, spreading 300 phones so their polls never arrive together. */
export function nextPollDelay(
  {
    phase,
    nowMs,
    opensAtMs,
    closesAtMs,
    hasQuestion,
    answered,
  }: { phase: Phase; nowMs: number; opensAtMs: number | null; closesAtMs: number | null; hasQuestion: boolean; answered: boolean },
  random: Random = Math.random,
): number {
  switch (phase) {
    case "lobby":
      return jittered(POLL_MS.lobby, random);
    case "reveal":
      return jittered(POLL_MS.reveal, random);
    case "final":
      return POLL_MS.final;
    case "question": {
      if (!hasQuestion) {
        const prefetchAt = (opensAtMs ?? nowMs) - QUESTION_PREFETCH_MS;
        return Math.max(0, prefetchAt - nowMs) + random() * JITTER_MS;
      }
      const untilReveal = (closesAtMs ?? nowMs) + REVEAL_POLL_AFTER_CLOSE_MS - nowMs;
      if (untilReveal <= 0) return jittered(POLL_MS.reveal, random);
      const cap = answered ? jittered(POLL_MS.answered, random) : POLL_MS.questionCap + random() * 2 * JITTER_MS;
      return Math.min(untilReveal + random() * JITTER_MS, cap);
    }
    default: {
      const exhaustive: never = phase;
      return exhaustive;
    }
  }
}

/** Return an exponential backoff with full jitter for the given count of consecutive failures. */
export function retryDelay(failures: number, random: Random = Math.random): number {
  const cap = Math.min(POLL_MS.retryMax, POLL_MS.retryBase * 2 ** Math.max(0, failures - 1));
  return cap / 2 + (random() * cap) / 2;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
