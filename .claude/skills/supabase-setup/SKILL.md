---
name: supabase-setup
description: Connects a local copy of CBC Quizmax to a Supabase project, from the env values through the migrations to the organizer passcode hash. Use when setting the repo up for the first time, when `npm run doctor` prints FAIL, or when the app asks for `VITE_SUPABASE_URL`.
---

# Supabase setup

`npm run doctor` is the gate. Setup is done when it prints no `FAIL` line. Run it first: it stops at the first missing step and prints the next one. Run it again after each step below.

[docs/setup.md](../../../docs/setup.md) is the human version of these steps. This skill adds the tool paths and the gotchas.

## Ground rules

- The person you work for owns the Supabase account. Ask which project to use. Creating a project can cost money, so get a yes first. The free tier carries a 300 player event, see [load test findings](../../../docs/runbook.md#load-test-findings).
- The organizer passcode lives only in `.env.local`. Read that file one public line at a time, such as `grep '^VITE_SUPABASE_URL=' .env.local`. Only the passcode hash goes to the database, through the statement `npm run passcode` prints.
- Edit `.env.local` in place. It may already hold a passcode the database knows.

## Pick a tool path

| Path | When | Tools |
| --- | --- | --- |
| MCP | Supabase MCP tools are loaded | `list_projects`, `get_project_url`, `get_publishable_keys`, `list_migrations`, `apply_migration`, `execute_sql` |
| CLI | `supabase --version` works and the person is logged in | `supabase link`, `supabase db push`, `supabase db query --remote` |
| Dashboard | Neither | The person pastes values and runs SQL; you give exact text |

CLI flags change between versions. Check `--help` before you run a command from this file.

## Steps

1. Run `npm ci`. If `.env.local` is missing, run `cp .env.example .env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Both are public and ship in the site bundle.
	- MCP: `get_project_url`, then `get_publishable_keys`. Take the `sb_publishable_...` key.
	- Dashboard: ask for the project URL and the publishable key from **Project Settings > API Keys**.
	- The URL must be `https://<ref>.supabase.co`. The CSP in `vercel.json` allows no other host.
3. Apply every file in `supabase/migrations`, in filename order, each exactly once.
	- MCP: call `list_migrations`. For each file not applied, call `apply_migration` with the file's contents verbatim and its filename without the `.sql` as the name.
	- CLI: `supabase link --project-ref <ref>`, then `supabase db push --dry-run`, then `supabase db push`. The CLI writes `supabase/.temp/`, which git ignores.
	- Dashboard: the person pastes each file into the SQL editor and runs it, oldest first.
4. Run `npm run passcode`. It creates a passcode if `.env.local` lacks one and prints an `insert` with the hash. The output holds no passcode. Run that statement once:
	- MCP: `execute_sql` with the printed statement.
	- CLI: `supabase db query --remote "<statement>"`.
	- Dashboard: the person runs it in the SQL editor.

	The statement is an upsert, so running it again is safe.
5. Run `npm run doctor` until it prints no `FAIL`.
6. Offer to load the sample pack with `npm run packs:load -- packs/sample.json`. It writes to the project, so run it only on a yes.
7. Run `npm run dev` and open `http://localhost:5173/host`. **Start a game** asks for the passcode. The person types it, from `.env.local`.

## Gotchas

- **One migration path per project.** The files are not idempotent: `create schema quiz` fails on a second run. The SQL editor and `apply_migration` leave no history that `supabase db push` reads, so a later push reruns every file and fails. If the `quiz` schema exists and the history is empty, ask the person which files they ran.
- **Paused project.** Free projects pause after a week idle, and `doctor` then reports that Supabase did not answer. Restore it with `restore_project` or from the dashboard, then wait a few minutes.
- **Exposed schemas.** Keep `quiz` out of the exposed schemas in the API settings. Clients reach data only through the functions in `public`, see the [security model](../../../docs/how-it-works.md#security-model).
- **Live data.** `packs:load`, `game:create`, `game:delete` and `loadtest` act on the real project. Run them only when asked, and never `loadtest` near an event day.

To put the site online after this, use the `vercel-deploy` skill.
