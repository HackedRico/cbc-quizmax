import { z } from "zod";

export const SCREEN_LIMITS = { prompt: 120, choice: 60 } as const;

const question = z
  .object({
    prompt: z.string().trim().min(1).max(SCREEN_LIMITS.prompt),
    choices: z.array(z.string().trim().min(1).max(SCREEN_LIMITS.choice)).min(2).max(4),
    answer: z.int().min(0),
    seconds: z.int().min(5).max(120).default(20),
  })
  .strict()
  .refine((q) => q.answer < q.choices.length, { message: "answer must index into choices", path: ["answer"] })
  .refine((q) => new Set(q.choices.map((c) => c.toLowerCase())).size === q.choices.length, {
    message: "choices must be distinct",
    path: ["choices"],
  });

export const packSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/, "id must be lowercase letters, digits and dashes"),
    title: z.string().trim().min(1).max(80),
    questions: z.array(question).min(1).max(50),
  })
  .strict();

export type Pack = z.infer<typeof packSchema>;
