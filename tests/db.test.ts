import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = new URL("../supabase/migrations/", import.meta.url);
const MIGRATIONS = readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith(".sql"))
  .toSorted()
  .map((name) => readFileSync(new URL(name, MIGRATIONS_DIR), "utf8"));
const PASSCODE = "test-organizer-passcode-0123456789";

const PACK = {
  id: "sample",
  title: "Sample pack",
  questions: [
    { prompt: "2 + 2?", choices: ["3", "4", "5", "22"], answer: 1, seconds: 20 },
    { prompt: "Sky color?", choices: ["Blue", "Green"], answer: 0, seconds: 10 },
  ],
};

let db: PGlite;

async function rpc<T = unknown>(fn: string, ...args: unknown[]): Promise<T> {
  const placeholders = args.map((_, i) => "$" + (i + 1)).join(", ");
  const { rows } = await db.query<{ result: T }>(`select public.${fn}(${placeholders}) as result`, args);
  const [row] = rows;
  if (!row) throw new Error(`${fn} returned no row`);
  return row.result;
}

async function rpcError(fn: string, ...args: unknown[]): Promise<string> {
  try {
    await rpc(fn, ...args);
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  throw new Error(`${fn} succeeded but was expected to fail`);
}

async function asAdmin(sql: string): Promise<void> {
  await db.exec(`reset role; ${sql}; set role anon;`);
}

async function openCurrentQuestion(): Promise<void> {
  await asAdmin("update quiz.games set opens_at = now() - interval '2 seconds', closes_at = now() + interval '10 seconds'");
}

async function newGame(): Promise<{ code: string; host_token: string }> {
  await rpc("load_pack", PASSCODE, JSON.stringify(PACK));
  return rpc("create_game", PASSCODE, "sample", null);
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated;");
  for (const migration of MIGRATIONS) await db.exec(migration);
  await db.query("insert into quiz.organizer (passcode_hash) values (quiz.hash_token($1))", [PASSCODE]);
  await db.exec("grant usage on schema public to anon; set role anon;");
});

describe("organizer calls", () => {
  it("rejects a wrong passcode", async () => {
    expect(await rpcError("load_pack", "nope", JSON.stringify(PACK))).toBe("QZ401");
  });

  it("rejects a pack whose answer is out of range", async () => {
    const bad = { ...PACK, questions: [{ prompt: "Q", choices: ["a", "b"], answer: 2, seconds: 20 }] };
    expect(await rpcError("load_pack", PASSCODE, JSON.stringify(bad))).toBe("QZ422");
  });

  it("rejects a pack with a missing field", async () => {
    const bad = { ...PACK, questions: [{ prompt: "Q", choices: ["a", "b"], answer: 0 }] };
    expect(await rpcError("load_pack", PASSCODE, JSON.stringify(bad))).toBe("QZ422");
  });

  it.each([
    ["a prompt longer than 120 characters", { prompt: "x".repeat(121), choices: ["a", "b"], answer: 0, seconds: 20 }],
    ["a choice longer than 60 characters", { prompt: "Q", choices: ["a", "b".repeat(61)], answer: 0, seconds: 20 }],
    ["choices that match ignoring case", { prompt: "Q", choices: ["Yes", "yes"], answer: 0, seconds: 20 }],
    ["a prompt that is not a string", { prompt: 42, choices: ["a", "b"], answer: 0, seconds: 20 }],
  ])("rejects a pack with %s", async (_, question) => {
    expect(await rpcError("load_pack", PASSCODE, JSON.stringify({ ...PACK, questions: [question] }))).toBe("QZ422");
  });

  it("creates a game with a reserved code once", async () => {
    await rpc("load_pack", PASSCODE, JSON.stringify(PACK));
    const game = await rpc<{ code: string }>("create_game", PASSCODE, "sample", "482913");
    expect(game.code).toBe("482913");
    expect(await rpcError("create_game", PASSCODE, "sample", "482913")).toBe("QZ409");
  });
});

describe("starting a game from the browser", () => {
  it("lists loaded packs for the organizer, without their questions", async () => {
    await rpc("load_pack", PASSCODE, JSON.stringify(PACK));
    expect(await rpc("organizer_packs", PASSCODE)).toEqual([{ id: "sample", title: "Sample pack", question_count: 2 }]);
  });

  it("rejects a wrong or missing passcode", async () => {
    await rpc("load_pack", PASSCODE, JSON.stringify(PACK));
    expect(await rpcError("organizer_packs", "nope")).toBe("QZ401");
    expect(await rpcError("organizer_packs", null)).toBe("QZ401");
  });
});

describe("joining", () => {
  it("rejects a nickname that differs only by case", async () => {
    const { code } = await newGame();
    await rpc("join_game", code, "Terp");
    expect(await rpcError("join_game", code, " terp ")).toBe("QZ409");
  });

  it("rejects an unknown code and a locked game", async () => {
    const { code, host_token } = await newGame();
    expect(await rpcError("join_game", "000000", "Terp")).toBe("QZ404");
    await rpc("host_set_join_locked", host_token, true);
    expect(await rpcError("join_game", code, "Terp")).toBe("QZ423");
  });

  it.each([
    ["a control character", "Bell\u0007"],
    ["a delete character", "Del\u007f"],
    ["a zero width space", "Ter​p"],
    ["a right to left mark", "Terp‏"],
    ["a right to left override", "\u202eTerp"],
    ["a word joiner", "Te⁠rp"],
    ["an invisible plus", "Terp⁤"],
    ["a right to left isolate", "⁧Terp"],
    ["a pop directional isolate", "Terp⁩"],
    ["a byte order mark", "﻿Terp"],
  ])("rejects a nickname with %s", async (_, nickname) => {
    const { code } = await newGame();
    expect(await rpcError("join_game", code, nickname)).toBe("QZ422");
  });

  it("tells the player how to fix a nickname with hidden characters", async () => {
    const { code } = await newGame();
    await expect(rpc("join_game", code, "Ter​p")).rejects.toMatchObject({
      code: "QZ422",
      message: expect.stringMatching(/hidden characters/),
    });
  });

  it("trims and collapses every kind of whitespace", async () => {
    const { code } = await newGame();
    expect(await rpc("join_game", code, "\tTerp \n  Bot\r\n")).toMatchObject({ nickname: "Terp Bot" });
  });

  it("accepts accents, other scripts and emoji", async () => {
    const { code } = await newGame();
    expect(await rpc("join_game", code, "Zoë 日本 🐢")).toMatchObject({ nickname: "Zoë 日本 🐢" });
  });

  it("keeps nicknames between 1 and 20 characters", async () => {
    const { code } = await newGame();
    expect(await rpcError("join_game", code, "   ")).toBe("QZ422");
    expect(await rpcError("join_game", code, "x".repeat(21))).toBe("QZ422");
    expect(await rpc("join_game", code, "x".repeat(20))).toMatchObject({ nickname: "x".repeat(20) });
  });

  it("rejects oversized input before normalizing it", async () => {
    const { code } = await newGame();
    expect(await rpcError("join_game", code, " ".repeat(10_000) + "Bob")).toBe("QZ422");
  });

  it("slows a burst of joins to one game", async () => {
    const { code } = await newGame();
    await asAdmin("update quiz.games set player_cap = 1000");
    for (let i = 0; i < 120; i++) await rpc("join_game", code, `Bot ${i}`);
    await expect(rpc("join_game", code, "Real player")).rejects.toMatchObject({
      code: "QZ429",
      message: expect.stringMatching(/try again/),
    });
    await asAdmin("update quiz.players set joined_at = now() - interval '11 seconds'");
    expect(await rpc("join_game", code, "Real player")).toMatchObject({ nickname: "Real player" });
  });

  it("keeps the tables out of reach of the API role", async () => {
    await expect(db.query("select * from quiz.players")).rejects.toThrow(/permission denied/);
  });
});

describe("a full game", () => {
  it("scores, ranks and reveals only after the question closes", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    const bob = await rpc<{ token: string }>("join_game", code, "Bob");

    await rpc("host_advance", host_token, "lobby", 0);
    const early = await rpc<{ status: string }>("submit_answer", alice.token, 0, 1);
    expect(early.status).toBe("early");

    await openCurrentQuestion();
    const during = await rpc<Record<string, unknown>>("player_state", alice.token);
    expect(during.phase).toBe("question");
    expect(during.prompt).toBe("2 + 2?");
    expect(during.answer).toBeNull();

    expect(await rpc("submit_answer", alice.token, 0, 1)).toMatchObject({ status: "locked", choice: 1 });
    expect(await rpc("submit_answer", alice.token, 0, 3)).toMatchObject({ status: "locked", choice: 1 });
    await rpc("submit_answer", bob.token, 0, 0);

    await rpc("host_advance", host_token, "question", 0);
    const repeated = await rpc<{ phase: string }>("host_advance", host_token, "question", 0);
    expect(repeated.phase).toBe("reveal");
    expect(await rpc("submit_answer", bob.token, 0, 1)).toMatchObject({ status: "closed" });

    const aliceResult = await rpc<Record<string, number>>("player_state", alice.token);
    expect(aliceResult).toMatchObject({ answer: 1, my_choice: 1, rank: 1 });
    expect(aliceResult.my_points).toBeGreaterThan(900);
    expect(aliceResult.total).toBe(aliceResult.my_points);
    expect(await rpc("player_state", bob.token)).toMatchObject({ my_points: 0, total: 0, rank: 2 });

    const host = await rpc<Record<string, unknown>>("host_state", host_token);
    expect(host.distribution).toEqual([1, 1, 0, 0]);
    expect(host.answered).toBe(2);
    expect((host.leaders as { nickname: string }[]).map((l) => l.nickname)).toEqual(["Alice", "Bob"]);

    await rpc("host_advance", host_token, "reveal", 0);
    expect(await rpcError("join_game", code, "Late")).toBe("QZ423");
    await openCurrentQuestion();
    await rpc("submit_answer", bob.token, 1, 0);
    await rpc("host_advance", host_token, "question", 1);
    expect(await rpc("host_advance", host_token, "reveal", 1)).toMatchObject({ phase: "final" });
    expect(await rpc("player_state", bob.token)).toMatchObject({ phase: "final" });

    expect(await rpc("end_game", host_token)).toBe(true);
    expect(await rpc("player_state", alice.token)).toMatchObject({ status: "gone" });
    expect(await rpc("host_state", host_token)).toMatchObject({ status: "gone" });
  });

  it("shows the projector the top ten scores at the reveal", async () => {
    const { code, host_token } = await newGame();
    const players = [];
    for (let i = 0; i < 12; i++) players.push(await rpc<{ token: string }>("join_game", code, `Player ${i}`));
    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();
    for (const player of players.slice(0, 11)) await rpc("submit_answer", player.token, 0, 1);
    await rpc("host_advance", host_token, "question", 0);

    const { leaders } = await rpc<{ leaders: { nickname: string; total: number }[] }>("host_state", host_token);
    expect(leaders).toHaveLength(10);
    expect(leaders.every((leader) => leader.total > 0)).toBe(true);
    expect(leaders.map((leader) => leader.total)).toEqual(leaders.map((leader) => leader.total).toSorted((a, b) => b - a));
  });

  it("hides the question from phones until two seconds before the countdown ends", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    expect(await rpc("player_state", alice.token)).toMatchObject({ phase: "question", prompt: null, choices: null });
    expect(await rpc("host_state", host_token)).toMatchObject({ prompt: "2 + 2?" });

    await asAdmin("update quiz.games set opens_at = now() + interval '1500 milliseconds'");
    expect(await rpc("player_state", alice.token)).toMatchObject({ prompt: "2 + 2?", answer: null });
    expect(await rpc("submit_answer", alice.token, 0, 1)).toMatchObject({ status: "early" });
  });

  it("ignores a reveal pressed during the countdown", async () => {
    const { code, host_token } = await newGame();
    await rpc("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    expect(await rpc("host_advance", host_token, "question", 0)).toMatchObject({ phase: "question", position: 0 });
  });

  it("confirms a recorded answer even when the retry arrives late", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();
    await rpc("submit_answer", alice.token, 0, 2);
    await asAdmin("update quiz.games set closes_at = now() - interval '10 seconds'");
    expect(await rpc("submit_answer", alice.token, 0, 2)).toMatchObject({ status: "locked", choice: 2 });
  });

  it("commits answers without waiting for a disk flush", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();
    const setting = await db.transaction(async (tx) => {
      await tx.query("select public.submit_answer($1, 0, 1)", [alice.token]);
      const { rows } = await tx.query<{ value: string }>("select current_setting('synchronous_commit') as value");
      return rows[0]?.value;
    });
    expect(setting).toBe("off");
  });

  it("rejects an answer after the grace period", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    await asAdmin("update quiz.games set opens_at = now() - interval '30 seconds', closes_at = now() - interval '3 seconds'");
    expect(await rpc("submit_answer", alice.token, 0, 1)).toMatchObject({ status: "late" });
  });

  it("removes every player who joined in the last few seconds", async () => {
    const { code, host_token } = await newGame();
    const early = await rpc<{ token: string }>("join_game", code, "Early");
    await asAdmin("update quiz.players set joined_at = now() - interval '5 minutes'");
    const bot1 = await rpc<{ token: string }>("join_game", code, "Bot 1");
    await rpc("join_game", code, "Bot 2");

    expect(await rpc("host_kick_recent", host_token, 30)).toBe(2);
    expect(await rpc("player_state", bot1.token)).toMatchObject({ status: "kicked" });
    expect(await rpc("player_state", early.token)).toMatchObject({ status: "ok" });
    expect(await rpcError("host_kick_recent", "wrong", 30)).toBe("QZ401");
  });

  it("hides a kicked player from the leaderboard and tells their phone", async () => {
    const { code, host_token } = await newGame();
    const troll = await rpc<{ token: string }>("join_game", code, "Troll");
    const lobby = await rpc<{ lobby: { id: string }[] }>("host_state", host_token);
    await rpc("host_kick", host_token, lobby.lobby.at(0)?.id);
    expect(await rpc("player_state", troll.token)).toMatchObject({ status: "kicked" });
    expect(await rpc("host_state", host_token)).toMatchObject({ player_count: 0, lobby: [] });
  });
});

describe("authorization", () => {
  it("lets a host kick only players in their own game", async () => {
    const mine = await newGame();
    const other = await rpc<{ code: string; host_token: string }>("create_game", PASSCODE, "sample", null);
    const stranger = await rpc<{ token: string }>("join_game", other.code, "Stranger");
    const lobby = await rpc<{ lobby: { id: string }[] }>("host_state", other.host_token);

    expect(await rpc("host_kick", mine.host_token, lobby.lobby.at(0)?.id)).toBeNull();
    expect(await rpc("player_state", stranger.token)).toMatchObject({ status: "ok" });
  });

  it("changes nothing for a wrong host token", async () => {
    const { code, host_token } = await newGame();
    await rpc("join_game", code, "Alice");

    expect(await rpcError("host_advance", "wrong", "lobby", 0)).toBe("QZ401");
    expect(await rpc("host_set_join_locked", "wrong", true)).toBeNull();
    expect(await rpc("end_game", "wrong")).toBe(false);
    expect(await rpc("host_state", "wrong")).toMatchObject({ status: "gone" });
    expect(await rpc("host_state", host_token)).toMatchObject({ phase: "lobby", join_locked: false, player_count: 1 });
  });

  it("keeps the answer and points from players until the reveal", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();

    expect(await rpc("submit_answer", alice.token, 0, 1)).toEqual({ status: "locked", choice: 1 });
    expect(await rpc("player_state", alice.token)).toMatchObject({ answer: null, my_points: null, total: null, rank: null });
  });
});

describe("restarting a game", () => {
  const OTHER_PACK = {
    id: "other",
    title: "Other pack",
    questions: [{ prompt: "Capital of Maryland?", choices: ["Annapolis", "Baltimore", "College Park"], answer: 0, seconds: 15 }],
  };

  async function playFirstQuestion(code: string, hostToken: string): Promise<{ token: string }> {
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", hostToken, "lobby", 0);
    await openCurrentQuestion();
    await rpc("submit_answer", alice.token, 0, 1);
    await rpc("host_advance", hostToken, "question", 0);
    return alice;
  }

  it("sends everyone back to the lobby with the same code, host token and players", async () => {
    const { code, host_token } = await newGame();
    const alice = await playFirstQuestion(code, host_token);
    await rpc("host_advance", host_token, "reveal", 0);

    expect(await rpc("host_restart", host_token, null)).toEqual({ phase: "lobby", position: 0 });

    expect(await rpc("host_state", host_token)).toMatchObject({
      code,
      phase: "lobby",
      position: 0,
      opens_at: null,
      join_locked: false,
      player_count: 1,
      title: "Sample pack",
      question_count: 2,
    });
    expect(await rpc("player_state", alice.token)).toMatchObject({ status: "ok", phase: "lobby", my_choice: null });
    expect(await rpc("join_game", code, "Bob")).toMatchObject({ code });
  });

  it("clears scores and answers so the next round starts from zero", async () => {
    const { code, host_token } = await newGame();
    const alice = await playFirstQuestion(code, host_token);
    await rpc("host_restart", host_token, null);

    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();
    expect(await rpc("submit_answer", alice.token, 0, 2)).toMatchObject({ status: "locked", choice: 2 });
    await rpc("host_advance", host_token, "question", 0);
    expect(await rpc("player_state", alice.token)).toMatchObject({ my_choice: 2, my_points: 0, total: 0 });
  });

  it("restarts from the middle of a question and closes the old one", async () => {
    const { code, host_token } = await newGame();
    const alice = await rpc<{ token: string }>("join_game", code, "Alice");
    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();

    await rpc("host_restart", host_token, null);
    expect(await rpc("submit_answer", alice.token, 0, 1)).toMatchObject({ status: "closed" });
    expect(await rpc("host_advance", host_token, "question", 0)).toMatchObject({ phase: "lobby", position: 0 });
  });

  it("switches to another pack and keeps the code", async () => {
    const { code, host_token } = await newGame();
    await rpc("load_pack", PASSCODE, JSON.stringify(OTHER_PACK));
    const alice = await playFirstQuestion(code, host_token);

    await rpc("host_restart", host_token, "other");
    expect(await rpc("host_state", host_token)).toMatchObject({ code, title: "Other pack", question_count: 1 });

    await rpc("host_advance", host_token, "lobby", 0);
    await openCurrentQuestion();
    expect(await rpc("player_state", alice.token)).toMatchObject({
      prompt: "Capital of Maryland?",
      choices: ["Annapolis", "Baltimore", "College Park"],
      question_count: 1,
    });
    await rpc("host_advance", host_token, "question", 0);
    expect(await rpc("host_advance", host_token, "reveal", 0)).toMatchObject({ phase: "final" });
  });

  it("keeps removed players out", async () => {
    const { code, host_token } = await newGame();
    const troll = await rpc<{ token: string }>("join_game", code, "Troll");
    const lobby = await rpc<{ lobby: { id: string }[] }>("host_state", host_token);
    await rpc("host_kick", host_token, lobby.lobby.at(0)?.id);

    await rpc("host_restart", host_token, null);
    expect(await rpc("player_state", troll.token)).toMatchObject({ status: "kicked" });
    expect(await rpcError("join_game", code, "troll")).toBe("QZ409");
  });

  it("moves the purge clock so a restarted game survives the next create", async () => {
    const { code, host_token } = await newGame();
    await asAdmin("update quiz.games set created_at = now() - interval '80 hours'");
    await rpc("host_restart", host_token, null);

    await rpc("create_game", PASSCODE, "sample", null);
    expect(await rpc("host_state", host_token)).toMatchObject({ status: "ok", code });
  });

  it("changes nothing for an unknown pack", async () => {
    const { code, host_token } = await newGame();
    await playFirstQuestion(code, host_token);

    expect(await rpcError("host_restart", host_token, "missing")).toBe("QZ404");
    expect(await rpc("host_state", host_token)).toMatchObject({ phase: "reveal", title: "Sample pack", answered: 1 });
  });

  it("rejects a wrong host token", async () => {
    await newGame();
    expect(await rpcError("host_restart", "wrong", null)).toBe("QZ401");
    expect(await rpcError("host_packs", "wrong")).toBe("QZ401");
  });

  it("lists loaded packs without their questions", async () => {
    const { host_token } = await newGame();
    await rpc("load_pack", PASSCODE, JSON.stringify(OTHER_PACK));
    expect(await rpc("host_packs", host_token)).toEqual([
      { id: "other", title: "Other pack", question_count: 1 },
      { id: "sample", title: "Sample pack", question_count: 2 },
    ]);
  });
});
