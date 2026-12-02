import { z } from "zod";
import { ServerClock, parseInstant } from "../web/src/lib/clock.ts";
import { playerStateSchema, submitReplySchema } from "../web/src/lib/contract.ts";
import type { Rpc, RpcResult } from "../web/src/lib/rpc.ts";
import { nextPollDelay, retryDelay, sleep } from "../web/src/lib/timing.ts";
import { fail, organizerRpc } from "./env.ts";

const settings = {
  packId: process.argv[2] ?? "sample",
  code: process.env.CODE ?? null,
  players: Number(process.env.PLAYERS ?? 300),
  joinWindowMs: Number(process.env.JOIN_WINDOW_MS ?? 40_000),
  lobbyMs: Number(process.env.LOBBY_MS ?? 5_000),
  revealMs: Number(process.env.REVEAL_MS ?? 8_000),
  talkMs: Number(process.env.TALK_MS ?? 10_000),
};

const created = z.object({ code: z.string(), host_token: z.string() });
const hostView = z.object({
  phase: z.enum(["lobby", "question", "reveal", "final"]),
  position: z.int(),
  question_count: z.int(),
  closes_at: z.string().nullable(),
  player_count: z.int(),
  answered: z.int().nullable(),
});
const joined = z.object({ token: z.string() });

const latencies = new Map<string, number[]>();
const outcomes = new Map<string, Map<string, number>>();

function timed(rpc: Rpc): Rpc {
  return async (fn, args, timeoutMs) => {
    const started = performance.now();
    const result = await rpc(fn, args, timeoutMs);
    const label = result.kind === "rejected" ? result.code : result.kind;
    const samples = latencies.get(fn) ?? [];
    samples.push(performance.now() - started);
    latencies.set(fn, samples);
    const counts = outcomes.get(fn) ?? new Map<string, number>();
    counts.set(label, (counts.get(label) ?? 0) + 1);
    outcomes.set(fn, counts);
    return result;
  };
}

function okData(result: RpcResult): unknown {
  return result.kind === "ok" ? result.data : undefined;
}

function data<T>(result: RpcResult, schema: z.ZodType<T>, what: string): T {
  if (result.kind !== "ok") fail(`${what}: ${result.kind === "rejected" ? result.message : result.reason}`);
  return schema.parse(result.data);
}

async function bot(rpc: Rpc, code: string, index: number, stop: AbortSignal): Promise<void> {
  await sleep(Math.random() * settings.joinWindowMs);
  const join = await rpc("join_game", { p_code: code, p_nickname: `bot-${index}` });
  if (join.kind !== "ok") return;
  const { token } = joined.parse(join.data);
  const clock = new ServerClock();
  const answered = new Set<number>();
  let failures = 0;

  while (!stop.aborted) {
    const sentAt = Date.now();
    const parsed = playerStateSchema.safeParse(okData(await rpc("player_state", { p_token: token })));
    if (!parsed.success) {
      failures += 1;
      await sleep(retryDelay(failures));
      continue;
    }
    failures = 0;
    const state = parsed.data;
    if (state.status !== "ok") return;
    clock.observe(state.server_now, sentAt, Date.now());

    if (state.phase === "question" && !answered.has(state.position) && state.choices !== null && state.opens_at !== null && state.closes_at !== null) {
      answered.add(state.position);
      const thinkMs = 1500 + Math.random() * (state.closes_at - state.opens_at) * 0.5;
      await sleep(Math.max(0, state.opens_at - clock.now()) + thinkMs);
      await answer(rpc, token, state.position, Math.floor(Math.random() * state.choices.length));
    }
    await sleep(nextPollDelay({ phase: state.phase, nowMs: clock.now(), opensAtMs: state.opens_at, closesAtMs: state.closes_at }));
  }
}

async function answer(rpc: Rpc, token: string, position: number, choice: number): Promise<void> {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const reply = submitReplySchema.safeParse(okData(await rpc("submit_answer", { p_token: token, p_position: position, p_choice: choice }, 6000)));
    if (reply.success && reply.data.status !== "early") return;
    await sleep(retryDelay(attempt));
  }
}

async function host(rpc: Rpc, token: string): Promise<string[]> {
  const report: string[] = [];
  const view = async () => data(await rpc("host_state", { p_host_token: token }), hostView, "host_state");
  const advance = async (phase: string, position: number) =>
    rpc("host_advance", { p_host_token: token, p_phase: phase, p_position: position });

  await sleep(settings.joinWindowMs + settings.lobbyMs);
  let state = await view();
  report.push(`${state.player_count} players joined`);
  await advance("lobby", 0);

  while (state.phase !== "final") {
    state = await view();
    if (state.phase === "question") {
      const closesAt = parseInstant(state.closes_at ?? new Date().toISOString());
      while (Date.now() < closesAt + 2500 && (state.answered ?? 0) < state.player_count) {
        await sleep(1000);
        state = await view();
      }
      report.push(`question ${state.position + 1}: ${state.answered ?? 0} of ${state.player_count} answered`);
      await sleep(settings.talkMs);
      await advance("question", state.position);
    } else if (state.phase === "reveal") {
      await sleep(settings.revealMs);
      await advance("reveal", state.position);
    } else {
      await sleep(1000);
    }
  }
  return report;
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
}

function printStats(seconds: number): void {
  let total = 0;
  console.log("call              count    p50    p95    p99    max  outcomes");
  for (const [fn, values] of latencies) {
    const sorted = values.toSorted((a, b) => a - b);
    total += sorted.length;
    const ms = (v: number) => `${v.toFixed(0)}ms`.padStart(7);
    const counts = JSON.stringify(Object.fromEntries(outcomes.get(fn) ?? []));
    console.log(
      `${fn.padEnd(16)} ${String(sorted.length).padStart(6)} ${ms(percentile(sorted, 50))}${ms(percentile(sorted, 95))}${ms(percentile(sorted, 99))}${ms(sorted.at(-1) ?? 0)}  ${counts}`,
    );
  }
  console.log(`${total} requests in ${seconds.toFixed(0)}s, ${(total / seconds).toFixed(0)} per second`);
}

const { rpc: organizer, passcode } = organizerRpc();
const rpc = timed(organizer);
const game = data(
  await rpc("create_game", { p_passcode: passcode, p_pack_id: settings.packId, p_code: settings.code }),
  created,
  "create_game",
);
console.log(`Game ${game.code} with ${settings.players} bots on pack ${settings.packId}`);

const started = performance.now();
const stop = new AbortController();
const bots = Array.from({ length: settings.players }, (_, i) => bot(rpc, game.code, i, stop.signal));
try {
  const report = await host(rpc, game.host_token);
  console.log(report.join("\n"));
} finally {
  stop.abort();
  await rpc("end_game", { p_host_token: game.host_token });
  await Promise.all(bots);
}
printStats((performance.now() - started) / 1000);
