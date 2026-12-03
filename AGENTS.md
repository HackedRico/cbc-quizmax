# Agent guide

Rules for any coding agent that works in this repo. [docs/setup.md](docs/setup.md) covers setup and commands, [docs/packs.md](docs/packs.md) the pack format, and [docs/how-it-works.md](docs/how-it-works.md) the game flow and the security model. [docs/runbook.md](docs/runbook.md) covers running a live event. Read the [security model](docs/how-it-works.md#security-model) before you change SQL or code that calls an RPC.

To set up a local copy, start with `npm run doctor`: it names the first missing setup step. Follow [.claude/skills/supabase-setup](.claude/skills/supabase-setup/SKILL.md) to connect Supabase, and [.claude/skills/vercel-deploy](.claude/skills/vercel-deploy/SKILL.md) to deploy.

## Done

A change is done when all three hold:

- `npm run check` passes. It type-checks, checks feature import boundaries and validates every pack. The pre-commit hook runs it.
- `npm test` passes. It runs the migrations in PGlite, so it needs no Supabase project and no credentials.
- The README and the docs in `docs` still match the code. They quote numbers from it: poll intervals, join limits, pack limits, the 72 hour purge. Update the doc in the same commit as the number.

## Code

- A feature in `web/src/features/<name>` imports another feature only through its `index.ts`. Shared code goes in `web/src/lib`, which has no React, or in `web/src/ui`.
- Import local files with the extension, such as `./rpc.ts`. The scripts run TypeScript directly with Node and import from `web/src/lib`, and Node resolves only full paths.
- Parse every RPC response with a schema from `web/src/lib/contract.ts`.
- `web/src/main.tsx` imports `lib/zod-without-eval.ts` on its first line. The CSP in `vercel.json` blocks eval, and zod uses eval unless that file runs first.

## Database

- Change the schema with a new file in `supabase/migrations`, named `YYYYMMDDHHMMSS_<change>.sql`. Deployed projects have already run the existing files, so an edit to one never reaches them.
- Tables live in the `quiz` schema, with row level security on and no policies. Clients reach data only through `security definer` functions in `public`. Each one sets `search_path = ''` and has its own `grant execute ... to anon, authenticated`. Give a new function the same shape.
- A function that `anon` can call returns only what its caller may see. A player gets the question text when the countdown starts, and the answer in the reveal phase. Tokens and the passcode are stored as hashes from `quiz.hash_token`.
- Cover each new or changed function in `tests/db.test.ts`, the rejected calls included.
- Keep one write per answer, and keep polling phase-aware through `nextPollDelay` in `web/src/lib/timing.ts`. The free Supabase tier stalls under more load. See [load test findings](docs/runbook.md#load-test-findings).

## Secrets and live data

- `.env.local` holds `ORGANIZER_PASSCODE`. Keep its values out of output, commits and logs. Vite puts every `VITE_` variable in the public bundle, so a secret never gets that prefix.
- `packs/private` holds the answers for upcoming events, and git ignores it. Keep its content out of tracked files, commits, pull requests and logs.
- `packs:load`, `game:create`, `game:delete` and `loadtest` act on a real Supabase project. Run them only when the person you work for asks. Never run `loadtest` on or near an event day.

## Commits

Use Conventional Commits, as the history does: `feat: ...`, `fix: ...`, `docs: ...`.
