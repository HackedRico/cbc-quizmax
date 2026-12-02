# CBC Quizmax

CBC Quizmax is a live quiz game for Claude Builder Club workshops at UMD. One projector shows the questions, and about 300 phones answer them. Claude writes the question packs.

## How it works

- The organizer opens `/host` on the projector laptop and clicks **Next** to move the game forward.
- Players open `/` on their phones, enter the 6-digit game code and a nickname, and play at `/play`.
- Phones and the projector call Postgres functions in Supabase over its REST API. They poll on a timer. The app uses no Supabase Realtime and no accounts.
- Each question opens after a 6 second countdown. A correct answer scores between 500 and 1000 points. Faster answers score more.
- Joining closes on its own when the second question starts. The organizer can also close it from the lobby.
- With no game on the screen, `/host` shows **Start a game**. The organizer types the passcode, picks a loaded pack and an optional reserved code, and the projector opens on the lobby. After **End game and delete data**, **Start a new game** opens that screen again.
- The **Host menu** on the projector restarts the game with the same questions or switches it to another loaded pack. The podium offers the same two actions. A restart keeps the code, the projector link and the players, and sets every score to 0.

Phones poll every 3 to 8 seconds, depending on the phase, once more when a question opens, and once more right after it closes. The server sends the question text only when the countdown ends. On the final screen they poll every 15 seconds. Each poll waits a random extra amount, so 300 phones do not poll at once. The projector polls every second. Each answer is one write.

## Requirements

- Node.js 22.18 or later. The scripts run TypeScript files directly with `node`.
- A Supabase project.
- A Vercel account to host the site.

## Set up a local copy

1. Install the dependencies. `npm ci` also points git at the hooks in `.githooks`.

	```bash
	npm ci
	```

2. Copy the example environment file.

	```bash
	cp .env.example .env.local
	```

3. Open `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the Supabase project's API settings.
4. In the Supabase SQL editor, run each file in `supabase/migrations` in filename order.
5. Generate the organizer passcode.

	```bash
	npm run passcode
	```

	The script replaces an `ORGANIZER_PASSCODE` value shorter than 24 characters, such as the placeholder from `.env.example`, with a random passcode. When it writes a new passcode, it makes `.env.local` readable and writable only by your user. It then prints an `insert` statement. The statement holds a SHA-256 hash of the passcode, not the passcode.

6. Run the printed statement once in the Supabase SQL editor.
7. Start the dev server.

	```bash
	npm run dev
	```

	Vite serves the app at `http://localhost:5173`. `APP_URL` in `.env.local` must match the address that players will open, because `npm run game:create` builds its links from it.

## Commands

Start the dev server:

```bash
npm run dev
```

Type-check, check feature import boundaries, and validate every pack. The pre-commit hook runs this command.

```bash
npm run check
```

Run the tests. The database tests run the migration in PGlite, so they need no Supabase project.

```bash
npm test
```

Build the site into `dist`:

```bash
npm run build
```

Validate packs. With no arguments it reads every `.json` file in `packs` and `packs/private`. It prints the answer key as letters, such as `ABDA`, so you can check it at a glance.

```bash
npm run packs:check
```

Load packs into Supabase. It takes the same arguments as `packs:check`. Loading a pack with an existing `id` replaces that pack.

```bash
npm run packs:load -- packs/private/my-pack.json
```

Create a game from a loaded pack. The code argument is optional. Without it, the database picks a free 6-digit code.

```bash
npm run game:create -- <pack-id> [code]
```

The command prints the game code, the join link, and the projector link. The projector link carries the host token. Keep it private. Creating a game also deletes every game older than 72 hours.

**Start a game** on `/host` does the same in the browser, but prints no projector link. The game runs on the browser that started it.

To run the quiz again, or with another pack, use the **Host menu** on the projector instead of a new game. The code and the projector link stay the same.

Delete a game and all its players and answers:

```bash
npm run game:delete -- <code>
```

Print the organizer passcode hash again, or create a passcode if `.env.local` has none or only the placeholder:

```bash
npm run passcode
```

Run a load test against the Supabase project. It creates a game, joins bot players, plays every question, and ends the game. Like `game:create`, it deletes every game older than 72 hours. The pack defaults to `sample`. The environment variables `PLAYERS`, `CODE`, `JOIN_WINDOW_MS`, `LOBBY_MS`, `REVEAL_MS`, and `TALK_MS` change the run. `PLAYERS` defaults to 300.

```bash
npm run loadtest -- [pack-id]
```

Do not run the load test on an event day. See [load test findings](docs/runbook.md#load-test-findings).

## Write a question pack

A pack is one JSON file. Put public packs in `packs`. Put packs for an upcoming event in `packs/private`, which git ignores, so players cannot read the answers in the public repo.

```json
{
	"id": "intro-to-claude",
	"title": "Intro to Claude",
	"questions": [
		{
			"prompt": "Which of these is NOT a Claude model name?",
			"choices": ["Haiku", "Sonnet", "Opus", "Limerick"],
			"answer": 3,
			"seconds": 20
		}
	]
}
```

`scripts/pack-schema.ts` sets these limits:

| Field | Rule |
| --- | --- |
| `id` | 1 to 40 characters. Lowercase letters, digits, and dashes only. |
| `title` | 1 to 80 characters. |
| `questions` | 1 to 50 questions. |
| `prompt` | 1 to 120 characters. |
| `choices` | 2 to 4 strings of 1 to 60 characters each. No two choices can match, ignoring case. |
| `answer` | The index of the correct choice. The first choice is `0`. |
| `seconds` | A whole number from 5 to 120. Defaults to 20. |

The schema rejects any other key. The length limits keep each prompt and choice readable on a phone and on the projector.

`packs/sample.json` is a complete example. Run `npm run packs:check` after every edit.

## Deploy to Vercel

`vercel.json` sets the build command to `npm run build`, serves `dist`, and sends every path to `index.html`.

1. Import the repo into Vercel.
2. Set two environment variables in the Vercel project: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Deploy.
4. Set `APP_URL` in your local `.env.local` to the deployed address, such as `https://your-app.vercel.app`, before you create the event game.

Do not add `ORGANIZER_PASSCODE` to Vercel or to any `VITE_` variable. Vite puts every `VITE_` variable in the public bundle. The organizer scripts read the passcode from `.env.local`, and **Start a game** asks for it.

## Security model

The site has no login. It uses one public key and three secrets.

- **Public.** The Supabase URL and the publishable key are in the site bundle. Anyone can call the functions that the migration grants to `anon`. Game codes are public, because they go on a slide.
- **Organizer passcode.** `ORGANIZER_PASSCODE` lives in `.env.local`, which git ignores. Loading packs, creating games, and deleting games by code all need it. The database stores only its SHA-256 hash. **Start a game** sends the passcode to `organizer_packs` and `create_game`, keeps it in memory until the game starts, and never stores it.

The database does not limit wrong passcodes. A Postgres error rolls back any record of the failed try, so a limit could only lock out everyone at once, the organizer included. `npm run passcode` makes a random passcode of at least 24 characters, which makes guessing impractical. **Start a game** refuses a shorter passcode before it sends anything.
- **Host token.** `create_game` returns a new random host token for each game. The projector link carries it in the URL fragment, after `#token=`. Browsers do not send the fragment to the server. The projector page moves the token into `localStorage` under `quizmax:host` and removes it from the address bar. Anyone with the token controls that game, so keep the projector link private. The token can also restart the game, switch it to any loaded pack, and list the title of every loaded pack.
- **Player token.** `join_game` returns a token that the phone keeps in `localStorage` under `quizmax:player`. The database stores only its hash.

Anyone with the game code can join, including a script. `join_game` accepts at most 120 joins to one game in any 10 seconds. **Remove everyone from the last 30 seconds** in the lobby removes a burst of joins at once.

The tables live in the `quiz` schema. The migration revokes access to that schema from `public` and enables row level security with no policies. The Supabase API cannot read or write the tables. Phones and the projector reach the data only through the `security definer` functions in the `public` schema. Do not add `quiz` to the exposed schemas in the Supabase API settings.

The app stores nicknames and answers. It asks for no email or account. `create_game` deletes every game older than 72 hours, counted from the last restart. Where the project has the `pg_cron` extension, as Supabase projects do, the migration also schedules that purge every hour. **End game and delete data** on the podium screen deletes the current game at once.

## Contribute

Fork the repo, make the change, and open a pull request. [AGENTS.md](AGENTS.md) lists the rules a change must follow, and when a change counts as done. Most coding agents, such as Codex, Cursor and Copilot, read it on their own. Claude Code reads it through `CLAUDE.md`.

## License

MIT. See [LICENSE](LICENSE).
