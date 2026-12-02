# Event runbook

Follow these steps to run a CBC Quizmax game at a workshop. The steps assume a finished setup from the [README](../README.md) and a deployed site on Vercel.

## The day before

Do these steps in order on the laptop that has `.env.local`.

`game:create` and `loadtest` delete every game older than 12 hours. After you create the event game, do not create another game and do not run the load test until the event ends.

1. Validate the event pack. Fix every error it prints, and check the answer key letters.

	```bash
	npm run packs:check
	```

2. Load the pack into Supabase.

	```bash
	npm run packs:load -- packs/private/<pack-file>.json
	```

3. Set `APP_URL` in `.env.local` to the deployed address, such as `https://your-app.vercel.app`. `game:create` builds its links from `APP_URL`.
4. Create the game with the reserved code.

	```bash
	npm run game:create -- <pack-id> <code>
	```

5. Save the three printed lines in a private place, such as a password manager. You need the projector link again if the projector laptop changes.
6. Put the game code and the join link on a slide. The join link has the form `https://your-app.vercel.app/?code=123456`. The projector lobby also shows the code and a QR code.
7. Open the projector link on the presenting laptop in a normal browser window. A private window deletes the host token when it closes.
8. Check that the projector shows the lobby with the code and the QR code.
9. Join from one phone with the join link. Check that the nickname appears in the lobby.
10. On the projector, click the test nickname and confirm, to remove the test player.

The game copies the pack questions when you create it. If you change the pack after step 4, load the pack again, delete the game, and create it again with the same code.

```bash
npm run game:delete -- <code>
```

Then open the new projector link that `game:create` prints.

## Before the doors open

1. Open `/host` on the presenting laptop. The page reads the host token from `localStorage`.
2. Check that the projector shows the lobby.
3. If the projector shows **This game is over**, create the game again with the reserved code and open the new projector link. The code and the join link stay the same.

	```bash
	npm run game:create -- <pack-id> <code>
	```

Do not run the load test on the event day.

## During the game

**Next** moves the game forward. Space, the right arrow key, and Enter do the same on the projector, so a presentation clicker works. One round goes through these screens:

1. **Start quiz** in the lobby starts a 6 second countdown on the projector and on every phone.
2. The question opens. Players answer on their phones.
3. **Show answer** closes the question and shows the correct choice, the vote counts, and the top 5.
4. **Next question** starts the next countdown. After the last question the button says **Final results** and opens the podium.

Joining closes on its own when the second question starts.

### Phones say Reconnecting

A phone shows "Reconnecting. Your answers are saved." after two failed polls. It keeps retrying and waits up to 15 seconds between tries.

1. Tell players to stay on the page. A reload is safe, because the phone keeps its player token in `localStorage`. The join link also takes a phone back to its game.
2. Tell players not to join again with a new nickname. A new nickname makes a new player with 0 points.
3. Stay on the answer screen until most banners clear, then click **Next question**. The server rejects an answer that arrives more than 2 seconds after the timer ends.
4. If every phone fails, check the venue Wi-Fi first, then the Supabase project dashboard.

Do not run any script against the Supabase project while the game runs.

### The projector freezes

Reload the page. The host token is in `localStorage`, and the game state is in the database, so a reload loses nothing. The question timer keeps running on the server during the reload.

If you move to another laptop or browser, open the saved projector link from `game:create`.

### Someone picks an offensive nickname

1. In the lobby, click the nickname and confirm. The player leaves the game and the name disappears.
2. Tick **Close joining**, so the person cannot join again under another name. Untick it to let latecomers in.

You can remove players only from the lobby screen. The lobby list shows the 80 newest players, so remove a name soon after it appears.

### A question has a typo

You cannot edit a question during a game. Loading the pack again does not change a game that exists. Skip the question with **Next**:

- To skip before anyone answers, press Space during the 6 second countdown. The question closes and nobody scores on it. Then click **Next question**.
- After the question opens, click **Show answer** and then **Next question**. Players who already answered keep their points.

Fix the pack file after the event.

## After the game

1. On the podium, click **End game and delete data** and confirm. The database deletes every player and answer for the game. Phones show "This game has ended".
2. If the projector is closed, delete the game from the laptop instead.

	```bash
	npm run game:delete -- <code>
	```

3. If the pack should become public, move it out of `packs/private`. Git ignores `packs/private`, so the pack enters the repo only after the move.

	```bash
	mv packs/private/<pack-file>.json packs/
	```

4. Validate the moved pack, then commit it.

	```bash
	npm run packs:check
	```

## Load test findings

These runs used `npm run loadtest` against the Supabase Free plan on the Nano compute size.

- 300 simulated players that polled every 2 seconds ran clean. The p99 latency stayed under 250 ms.
- Repeated back-to-back runs with 600 players made requests stall for 10 to 200 seconds. The time went outside SQL execution. The project recovered after the load stopped.

The game follows three rules from these runs:

- Do not load test on the event day.
- Keep phone polling phase-aware. `nextPollDelay` in `web/src/lib/timing.ts` sets the delay for each phase.
- Keep one write per answer. `submit_answer` inserts one row and changes nothing else.
