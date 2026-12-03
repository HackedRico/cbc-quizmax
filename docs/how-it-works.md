# How it works

## Game flow

- The organizer opens `/host` on the projector laptop and clicks **Next** to move the game forward.
- Players open `/` on their phones, enter the 6-digit game code and a nickname, and play at `/play`.
- Phones and the projector call Postgres functions in Supabase over its REST API. They poll on a timer. The app uses no Supabase Realtime and no accounts.
- Each question opens after a 6 second countdown. A correct answer scores between 500 and 1000 points. Faster answers score more.
- Joining closes on its own when the second question starts. The organizer can also close it from the lobby.
- The **Create a game** button under the join form on `/` opens `/host`. A join link with a code hides it, so players who scan the projector QR code don't see it.
- With no game on the screen, `/host` shows **Start a game**. The organizer types the passcode, picks a loaded pack and an optional reserved code, and the projector opens on the lobby. After **End game and delete data**, **Start a new game** opens that screen again.
- The **Host menu** on the projector restarts the game with the same questions or switches it to another loaded pack. The podium offers the same two actions. A restart keeps the code, the projector link and the players, and sets every score to 0.

## Polling

Phones poll every 3 to 8 seconds, depending on the phase, and once more right after a question closes. The server sends the question text from the start of the countdown, so the poll that first sees the countdown also brings the question. The phone keeps it hidden until the countdown ends and does not poll again until the question is open. On the final screen they poll every 15 seconds. Each poll waits a random extra amount, so 300 phones do not poll at once. The projector polls every second. Each answer is one write.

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
