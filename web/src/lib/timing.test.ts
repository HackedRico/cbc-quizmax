import { describe, expect, it } from "vitest";
import { AUTO_REVEAL_AFTER_CLOSE_MS, nextPollDelay, POLL_MS, retryDelay } from "./timing.ts";

const always = (value: number) => () => value;

const lobby = { phase: "lobby", nowMs: 0, opensAtMs: null, closesAtMs: null, hasQuestion: false, answered: false } as const;
const countdown = { phase: "question", nowMs: 0, opensAtMs: 6000, closesAtMs: 26_000, hasQuestion: false, answered: false } as const;
const open = { phase: "question", nowMs: 10_000, opensAtMs: 6000, closesAtMs: 26_000, hasQuestion: true, answered: false } as const;

describe("nextPollDelay", () => {
  it("spreads lobby polls around the lobby interval", () => {
    expect(nextPollDelay(lobby, always(0))).toBe(POLL_MS.lobby - 500);
    expect(nextPollDelay(lobby, always(1))).toBe(POLL_MS.lobby + 500);
  });

  it("fetches the question before the countdown ends, so it appears on time", () => {
    for (const random of [always(0), always(1)]) {
      const pollAt = countdown.nowMs + nextPollDelay(countdown, random);
      expect(pollAt).toBeLessThan(countdown.opensAtMs);
      expect(pollAt).toBeGreaterThan(countdown.opensAtMs - 2000);
    }
  });

  it("asks again within a second when the question has not arrived in time", () => {
    expect(nextPollDelay({ ...countdown, nowMs: 5800 }, always(1))).toBeLessThanOrEqual(1000);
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
