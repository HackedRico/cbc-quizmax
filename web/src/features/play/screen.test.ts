import { describe, expect, it } from "vitest";
import { deriveScreen } from "./screen.ts";
import type { ActiveGame } from "../../lib/contract.ts";

const OPENS = 10_000;
const CLOSES = 30_000;

function question(overrides: Partial<ActiveGame> = {}): ActiveGame {
  return {
    status: "ok",
    server_now: "2026-12-04T18:00:00Z",
    nickname: "Terp",
    code: "482913",
    title: "AI and tokens",
    phase: "question",
    position: 2,
    question_count: 8,
    opens_at: OPENS,
    closes_at: CLOSES,
    player_count: null,
    prompt: "What does a token maxer do?",
    choices: ["A", "B", "C", "D"],
    my_choice: null,
    answer: null,
    my_points: null,
    total: null,
    rank: null,
    ...overrides,
  };
}

describe("deriveScreen", () => {
  it("holds the question back until it opens", () => {
    expect(deriveScreen(question(), OPENS - 2500, null)).toMatchObject({ kind: "getReady", secondsLeft: 3 });
  });

  it("keeps showing get ready until a poll brings the question text", () => {
    expect(deriveScreen(question({ prompt: null, choices: null }), OPENS + 300, null)).toMatchObject({ kind: "getReady", secondsLeft: 0 });
  });

  it("shows the choices while the question is open", () => {
    expect(deriveScreen(question(), OPENS + 5000, null)).toMatchObject({ kind: "question", secondsLeft: 15 });
  });

  it("shows a tapped answer as sending until the server confirms it", () => {
    const pending = { opensAt: OPENS, choice: 1, status: "sending" } as const;
    expect(deriveScreen(question(), OPENS + 5000, pending)).toMatchObject({ kind: "sent", choice: 1, confirmed: false });
    expect(deriveScreen(question({ my_choice: 1 }), OPENS + 5000, null)).toMatchObject({ kind: "sent", confirmed: true });
  });

  it("ignores an answer left over from an earlier question", () => {
    const stale = { opensAt: OPENS - 40_000, choice: 3, status: "locked" } as const;
    expect(deriveScreen(question(), OPENS + 5000, stale)).toMatchObject({ kind: "question" });
  });

  it("ignores an answer from the same question number before the host restarted the game", () => {
    const beforeRestart = { opensAt: OPENS - 90_000, choice: 3, status: "locked" } as const;
    expect(deriveScreen(question({ position: 0 }), OPENS + 5000, beforeRestart)).toMatchObject({ kind: "question" });
  });

  it("reports time up, and too late when the server refused the answer", () => {
    expect(deriveScreen(question(), CLOSES + 1, null)).toMatchObject({ kind: "timeUp", tooLate: false });
    const late = { opensAt: OPENS, choice: 0, status: "late" } as const;
    expect(deriveScreen(question(), CLOSES + 1, late)).toMatchObject({ kind: "timeUp", tooLate: true });
  });

  it("shows the result with the correct answer text after the reveal", () => {
    const reveal = question({ phase: "reveal", answer: 1, my_choice: 0, my_points: 0, total: 1800, rank: 4 });
    expect(deriveScreen(reveal, CLOSES + 5000, null)).toMatchObject({ kind: "result", answerText: "B", rank: 4, total: 1800 });
  });
});
