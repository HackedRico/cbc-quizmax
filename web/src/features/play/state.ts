import { z } from "zod";
import { parseInstant } from "../../lib/clock.ts";

const instant = z.string().transform(parseInstant).pipe(z.number().finite());

const activeGame = z.object({
  status: z.literal("ok"),
  server_now: z.string(),
  nickname: z.string(),
  code: z.string(),
  title: z.string(),
  phase: z.enum(["lobby", "question", "reveal", "final"]),
  position: z.int(),
  question_count: z.int(),
  opens_at: instant.nullable(),
  closes_at: instant.nullable(),
  player_count: z.int().nullable(),
  prompt: z.string().nullable(),
  choices: z.array(z.string()).nullable(),
  my_choice: z.int().nullable(),
  answer: z.int().nullable(),
  my_points: z.int().nullable(),
  total: z.int().nullable(),
  rank: z.int().nullable(),
});

export const playerStateSchema = z.discriminatedUnion("status", [
  activeGame,
  z.object({ status: z.literal("gone"), server_now: z.string() }),
  z.object({ status: z.literal("kicked"), server_now: z.string() }),
]);

export type PlayerState = z.infer<typeof playerStateSchema>;
export type ActiveGame = z.infer<typeof activeGame>;

export const submitReplySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("locked"), choice: z.int() }),
  z.object({ status: z.enum(["early", "late", "closed", "gone"]) }),
]);
