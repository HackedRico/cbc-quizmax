import { describe, expect, it } from "vitest";
import { AUTO_REVEAL_AFTER_CLOSE_MS, nextPollDelay, POLL_MS, retryDelay } from "./timing.ts";

const always = (value: number) => () => value;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function busiestSecond(timesMs: number[]): number {
  const sorted = timesMs.toSorted((a, b) => a - b);
  let busiest = 0;
  for (let end = 0, start = 0; end < sorted.length; end += 1) {
    while ((sorted[end] ?? 0) - (sorted[start] ?? 0) >= 1000) start += 1;
    busiest = Math.max(busiest, end - start + 1);
  }
  return busiest;
}

const lobby = { phase: "lobby", nowMs: 0, closesAtMs: null, answered: false } as const;
const OPENS_AT_MS = 6000;
const countdown = { phase: "question", nowMs: 0, closesAtMs: 26_000, answered: false } as const;
const open = { phase: "question", nowMs: 10_000, closesAtMs: 26_000, answered: false } as const;

describe("nextPollDelay", () => {
  it("spreads lobby polls around the lobby interval", () => {
    expect(nextPollDelay(lobby, always(0))).toBe(POLL_MS.lobby - 500);
    expect(nextPollDelay(lobby, always(1))).toBe(POLL_MS.lobby + 500);
  });

  it("waits through the countdown once the question has arrived", () => {
    for (const random of [always(0), always(1)]) {
      expect(countdown.nowMs + nextPollDelay(countdown, random)).toBeGreaterThanOrEqual(OPENS_AT_MS);
    }
  });

  it.each(["lobby", "reveal"] as const)("adds no burst of polls when 300 phones go from the %s to a question", (before) => {
    for (const seed of [1, 7, 42]) {
      const random = seeded(seed);
      const polls: number[] = [];
      for (let phone = 0; phone < 300; phone += 1) {
        let nowMs = -12_000 + random() * 4500;
        while (nowMs < OPENS_AT_MS + 2000) {
          polls.push(nowMs);
          const phase = nowMs < 0 ? before : "question";
          nowMs += nextPollDelay({ ...countdown, phase, nowMs }, random);
        }
      }
      const steady = busiestSecond(polls.filter((ms) => ms >= -7000 && ms < 0));
      expect(busiestSecond(polls.filter((ms) => ms >= 0))).toBeLessThanOrEqual(steady);
    }
  });

  it("checks for the reveal often once the player has answered", () => {
    expect(nextPollDelay({ ...open, answered: true }, always(0))).toBe(POLL_MS.answered - 500);
    expect(nextPollDelay(open, always(0))).toBe(POLL_MS.questionCap);
  });

  it("polls just after the projector reveals at the end of the timer", () => {
    const delay = nextPollDelay({ ...open, nowMs: 24_000 }, always(0));
    expect(24_000 + delay).toBeGreaterThan(open.closesAtMs + AUTO_REVEAL_AFTER_CLOSE_MS);
    expect(24_000 + delay).toBeLessThan(open.closesAtMs + AUTO_REVEAL_AFTER_CLOSE_MS + 2000);
  });

  it("drops to the reveal pace once the reveal is due", () => {
    expect(nextPollDelay({ ...open, nowMs: 50_000 }, always(0))).toBe(POLL_MS.reveal - 500);
  });
});

describe("retryDelay", () => {
  it("doubles per failure up to the cap", () => {
    expect(retryDelay(1, always(1))).toBe(1000);
    expect(retryDelay(3, always(1))).toBe(4000);
    expect(retryDelay(20, always(1))).toBe(POLL_MS.retryMax);
  });
});
