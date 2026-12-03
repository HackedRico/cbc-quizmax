# Setup and commands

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

8. Check the setup.

	```bash
	npm run doctor
	```

	It checks the Node version, the dependencies, and each value in `.env.local`. It then asks the Supabase project for the loaded packs, which shows whether the migrations ran and whether the database knows the passcode. It stops at the first problem and prints the step that fixes it. It prints no secret.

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

Check the setup and print the next step that is missing:

```bash
npm run doctor
```

Print the organizer passcode hash again, or create a passcode if `.env.local` has none or only the placeholder:

```bash
npm run passcode
```

Run a load test against the Supabase project. It creates a game, joins bot players, plays every question, and ends the game. Like `game:create`, it deletes every game older than 72 hours. The pack defaults to `sample`. The environment variables `PLAYERS`, `CODE`, `JOIN_WINDOW_MS`, `LOBBY_MS`, and `REVEAL_MS` change the run. `PLAYERS` defaults to 300.

```bash
npm run loadtest -- [pack-id]
```

Do not run the load test on an event day. See [load test findings](runbook.md#load-test-findings).

## Deploy to Vercel

`vercel.json` sets the build command to `npm run build`, serves `dist`, and sends every path to `index.html`.

1. Import the repo into Vercel.
2. Set two environment variables in the Vercel project: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Deploy.
4. Set `APP_URL` in your local `.env.local` to the deployed address, such as `https://your-app.vercel.app`, before you create the event game.

Do not add `ORGANIZER_PASSCODE` to Vercel or to any `VITE_` variable. Vite puts every `VITE_` variable in the public bundle. The organizer scripts read the passcode from `.env.local`, and **Start a game** asks for it.
