import type { PlayerState } from "../../lib/contract.ts";

export type PendingAnswer = { opensAt: number | null; choice: number; status: "sending" | "locked" | "late" };

type Progress = { position: number; questionCount: number };

export type Screen =
  | { kind: "lobby"; nickname: string; code: string; playerCount: number }
  | ({ kind: "getReady"; secondsLeft: number } & Progress)
  | ({ kind: "question"; prompt: string; choices: string[]; secondsLeft: number } & Progress)
  | ({ kind: "sent"; choice: number; choiceText: string; confirmed: boolean } & Progress)
  | ({ kind: "timeUp"; tooLate: boolean } & Progress)
  | ({ kind: "result"; choice: number | null; answer: number; answerText: string; points: number; total: number; rank: number } & Progress)
  | { kind: "final"; nickname: string; total: number; rank: number }
  | { kind: "gone" }
  | { kind: "kicked" };

function secondsUntil(targetMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
}

/** Decide what the phone shows from the last server state, the server-adjusted time and any answer in flight. */
export function deriveScreen(state: PlayerState, nowMs: number, pending: PendingAnswer | null): Screen {
  if (state.status === "gone") return { kind: "gone" };
  if (state.status === "kicked") return { kind: "kicked" };

  const progress = { position: state.position, questionCount: state.question_count };
  const choices = state.choices ?? [];
  const pendingHere = pending?.opensAt === state.opens_at ? pending : null;

  switch (state.phase) {
    case "lobby":
      return { kind: "lobby", nickname: state.nickname, code: state.code, playerCount: state.player_count ?? 0 };
    case "final":
      return { kind: "final", nickname: state.nickname, total: state.total ?? 0, rank: state.rank ?? 0 };
    case "reveal": {
      const answer = state.answer ?? 0;
      return {
        kind: "result",
        ...progress,
        choice: state.my_choice,
        answer,
        answerText: choices[answer] ?? "",
        points: state.my_points ?? 0,
        total: state.total ?? 0,
        rank: state.rank ?? 0,
      };
    }
    case "question": {
      const opensAt = state.opens_at ?? nowMs;
      const closesAt = state.closes_at ?? nowMs;
      if (nowMs < opensAt) {
        return { kind: "getReady", ...progress, secondsLeft: secondsUntil(opensAt, nowMs) };
      }
      if (pendingHere?.status === "late") {
        return { kind: "timeUp", ...progress, tooLate: true };
      }
      const choice = state.my_choice ?? pendingHere?.choice ?? null;
      if (choice !== null) {
        const confirmed = state.my_choice !== null || pendingHere?.status === "locked";
        return { kind: "sent", ...progress, choice, choiceText: choices[choice] ?? "", confirmed };
      }
      if (nowMs >= closesAt) {
        return { kind: "timeUp", ...progress, tooLate: false };
      }
      if (state.choices === null) {
        return { kind: "getReady", ...progress, secondsLeft: 0 };
      }
      return { kind: "question", ...progress, prompt: state.prompt ?? "", choices, secondsLeft: secondsUntil(closesAt, nowMs) };
    }
    default: {
      const exhaustive: never = state.phase;
      return exhaustive;
    }
  }
}
