import { describe, expect, it } from "vitest";
import { AUTO_REVEAL_AFTER_CLOSE_MS } from "../../lib/timing.ts";
import { autoRevealDelay } from "./autoReveal.ts";

const question = { phase: "question", opens_at: 6000, closes_at: 26_000, answered: 3, player_count: 10 } as const;

describe("autoRevealDelay", () => {
  it("reveals a moment after the timer runs out", () => {
    expect(autoRevealDelay(question, 10_000)).toBe(16_000 + AUTO_REVEAL_AFTER_CLOSE_MS);
    expect(autoRevealDelay(question, 40_000)).toBe(0);
  });

  it("reveals at once when every player has answered", () => {
    expect(autoRevealDelay({ ...question, answered: 10 }, 10_000)).toBe(0);
  });

  it("waits for the countdown even when everyone answered", () => {
    expect(autoRevealDelay({ ...question, answered: 10 }, 2000)).toBe(24_000 + AUTO_REVEAL_AFTER_CLOSE_MS);
  });

  it("does not count an empty game as everyone answered", () => {
    expect(autoRevealDelay({ ...question, answered: 0, player_count: 0 }, 10_000)).toBe(16_000 + AUTO_REVEAL_AFTER_CLOSE_MS);
  });

  it("does nothing outside a question", () => {
    expect(autoRevealDelay({ ...question, phase: "reveal" }, 10_000)).toBeNull();
    expect(autoRevealDelay({ ...question, phase: "lobby", opens_at: null, closes_at: null }, 10_000)).toBeNull();
  });
});
