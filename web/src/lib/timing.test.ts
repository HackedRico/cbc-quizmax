import { describe, expect, it } from "vitest";
import { nextPollDelay, POLL_MS, retryDelay } from "./timing.ts";

const always = (value: number) => () => value;

describe("nextPollDelay", () => {
  it("spreads lobby polls around the lobby interval", () => {
    expect(nextPollDelay({ phase: "lobby", nowMs: 0, opensAtMs: null, closesAtMs: null }, always(0))).toBe(POLL_MS.lobby - 500);
    expect(nextPollDelay({ phase: "lobby", nowMs: 0, opensAtMs: null, closesAtMs: null }, always(1))).toBe(POLL_MS.lobby + 500);
  });

  it("waits for the question to close, but never longer than the cap", () => {
    expect(nextPollDelay({ phase: "question", nowMs: 0, opensAtMs: null, closesAtMs: 3000 }, always(0))).toBe(4000);
    expect(nextPollDelay({ phase: "question", nowMs: 0, opensAtMs: null, closesAtMs: 20_000 }, always(0))).toBe(POLL_MS.questionCap);
  });

  it("polls once the countdown ends, since the server hides the question until then", () => {
    expect(nextPollDelay({ phase: "question", nowMs: 0, opensAtMs: 6000, closesAtMs: 26_000 }, always(0))).toBe(6000);
    expect(nextPollDelay({ phase: "question", nowMs: 0, opensAtMs: 6000, closesAtMs: 26_000 }, always(1))).toBe(7000);
  });

  it("drops to the reveal pace once the question has closed", () => {
    expect(nextPollDelay({ phase: "question", nowMs: 50_000, opensAtMs: null, closesAtMs: 20_000 }, always(0))).toBe(POLL_MS.reveal - 500);
  });
});

describe("retryDelay", () => {
  it("doubles per failure up to the cap", () => {
    expect(retryDelay(1, always(1))).toBe(1000);
    expect(retryDelay(3, always(1))).toBe(4000);
    expect(retryDelay(20, always(1))).toBe(POLL_MS.retryMax);
  });
});
