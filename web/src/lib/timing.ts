export type Phase = "lobby" | "question" | "reveal" | "final";

export const POLL_MS = {
  lobby: 4000,
  reveal: 3500,
  questionCap: 6000,
  final: 15000,
  host: 1000,
  retryBase: 1000,
  retryMax: 15000,
} as const;

const JITTER_MS = 1000;
const AFTER_CLOSE_MS = 1000;

type Random = () => number;

function jittered(ms: number, random: Random): number {
  return ms - JITTER_MS / 2 + random() * JITTER_MS;
}

/** Return the wait before the next phone poll, spreading 300 phones so their polls never arrive together. */
export function nextPollDelay(
  { phase, nowMs, opensAtMs, closesAtMs }: { phase: Phase; nowMs: number; opensAtMs: number | null; closesAtMs: number | null },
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
      if (opensAtMs !== null && nowMs < opensAtMs) return opensAtMs - nowMs + random() * JITTER_MS;
      const untilClose = (closesAtMs ?? nowMs) - nowMs;
      if (untilClose <= 0) return jittered(POLL_MS.reveal, random);
      const spread = random() * 2 * JITTER_MS;
      return Math.min(untilClose + AFTER_CLOSE_MS + spread, POLL_MS.questionCap + spread);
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
