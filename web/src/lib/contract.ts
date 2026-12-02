import { z } from "zod";
import { parseInstant } from "./clock.ts";

const instant = z.string().transform(parseInstant).pipe(z.number().finite());

const gameView = z.object({
  status: z.literal("ok"),
  server_now: z.string(),
  code: z.string(),
  title: z.string(),
  phase: z.enum(["lobby", "question", "reveal", "final"]),
  position: z.int(),
  question_count: z.int(),
  opens_at: instant.nullable(),
  closes_at: instant.nullable(),
  prompt: z.string().nullable(),
  choices: z.array(z.string()).nullable(),
  answer: z.int().nullable(),
});

const gone = z.object({ status: z.literal("gone"), server_now: z.string() });

const activeGame = gameView.extend({
  nickname: z.string(),
  player_count: z.int().nullable(),
  my_choice: z.int().nullable(),
  my_points: z.int().nullable(),
  total: z.int().nullable(),
  rank: z.int().nullable(),
});

export const playerStateSchema = z.discriminatedUnion("status", [
  activeGame,
  gone,
  z.object({ status: z.literal("kicked"), server_now: z.string() }),
]);

export type PlayerState = z.infer<typeof playerStateSchema>;
export type ActiveGame = z.infer<typeof activeGame>;

export const submitReplySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("locked"), choice: z.int() }),
  z.object({ status: z.enum(["early", "late", "closed", "gone"]) }),
]);
const leader = z.object({ nickname: z.string(), total: z.int() });

const hostedGame = gameView.extend({
  join_locked: z.boolean(),
  player_count: z.int(),
  lobby: z.array(z.object({ id: z.string(), nickname: z.string() })).nullable(),
  seconds: z.int().nullable(),
  answered: z.int().nullable(),
  distribution: z.array(z.int()).nullable(),
  leaders: z.array(leader).nullable(),
});

export const hostStateSchema = z.discriminatedUnion("status", [
  hostedGame,
  gone,
]);

export type HostState = z.infer<typeof hostStateSchema>;
export type HostedGame = z.infer<typeof hostedGame>;
export type Leader = z.infer<typeof leader>;

const pack = z.object({ id: z.string(), title: z.string(), question_count: z.int() });

export const packListSchema = z.array(pack);

export type Pack = z.infer<typeof pack>;

export const createdGameSchema = z.object({ code: z.string(), host_token: z.string() });

export const ORGANIZER_PASSCODE_MIN_LENGTH = 24;
