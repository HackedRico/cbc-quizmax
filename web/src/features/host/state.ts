import { z } from "zod";
import { parseInstant } from "../../lib/clock.ts";

const instant = z.string().transform(parseInstant).pipe(z.number().finite());
const leader = z.object({ nickname: z.string(), total: z.int() });

const hostedGame = z.object({
  status: z.literal("ok"),
  server_now: z.string(),
  code: z.string(),
  title: z.string(),
  phase: z.enum(["lobby", "question", "reveal", "final"]),
  position: z.int(),
  question_count: z.int(),
  opens_at: instant.nullable(),
  closes_at: instant.nullable(),
  join_locked: z.boolean(),
  player_count: z.int(),
  lobby: z.array(z.object({ id: z.string(), nickname: z.string() })).nullable(),
  prompt: z.string().nullable(),
  choices: z.array(z.string()).nullable(),
  seconds: z.int().nullable(),
  answered: z.int().nullable(),
  answer: z.int().nullable(),
  distribution: z.array(z.int()).nullable(),
  leaders: z.array(leader).nullable(),
});

export const hostStateSchema = z.discriminatedUnion("status", [
  hostedGame,
  z.object({ status: z.literal("gone"), server_now: z.string() }),
]);

export type HostState = z.infer<typeof hostStateSchema>;
export type HostedGame = z.infer<typeof hostedGame>;
export type Leader = z.infer<typeof leader>;
