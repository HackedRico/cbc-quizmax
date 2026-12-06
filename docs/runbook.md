# Event runbook

Follow these steps to run a CBC Quizmax game at a workshop. The steps assume a finished [setup](setup.md) and a deployed site on Vercel.

## The day before

Do these steps in order on the laptop that has `.env.local`.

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

	You can also click **Create a game** on the site's front page, or open `/host`, on the presenting laptop and use **Start a game**. That game has no projector link, so it runs only on that browser. Use `game:create` if the projector laptop might change. On a laptop that isn't yours, don't let the browser save the passcode.

5. Save the three printed lines in a private place, such as a password manager. You need the projector link again if the projector laptop changes.
6. Put the game code and the join link on a slide. The join link has the form `https://your-app.vercel.app/?code=123456`. The projector lobby also shows the code and a QR code.
7. Open the projector link on the presenting laptop in a normal browser window. A private window deletes the host token when it closes.
8. Check that the projector shows the lobby with the code and the QR code.
9. Join from one phone with the join link. Check that the nickname appears in the lobby.
10. On the projector, click the test nickname and confirm, to remove the test player.

The game copies the pack questions when you create it. If you change the pack after step 4, load the pack again, then copy the new questions into the game:

1. On the projector, click **Host menu** in the top right corner.
2. Click **Switch pack**, pick the pack, and confirm.

The code and the projector link stay the same.

## Before the doors open

1. Open `/host` on the presenting laptop. The page reads the host token from `localStorage`.
2. Check that the projector shows the lobby.
3. If the projector shows **This game is over**, click **Start a new game**, type the organizer passcode, and start the game again with the reserved code. The code and the join link stay the same. You can also create it with `game:create` and open the new projector link.

	```bash
	npm run game:create -- <pack-id> <code>
	```

4. About 15 minutes before players arrive, join from your own phone and remove yourself from the lobby. After an idle period, the first requests to the Supabase project can take several seconds. Your join wakes the project before 300 phones join at once.
5. To warm up the room as well, load a short pack and run it as its own game first. End it, then open the projector link for the main game.

Do not run the load test on the event day.

## During the game

**Next** moves the game forward. Space, the right arrow key, and Enter do the same on the projector, so a presentation clicker works. Holding a key down advances the game once. One round goes through these screens:

1. **Start quiz** in the lobby starts a 6 second countdown on the projector and on every phone.
2. The question opens. Players answer on their phones.
3. The projector shows the answer by itself 1 second after the timer ends, or as soon as every player has answered. It shows the correct choice, the vote counts, and the top 10. **Show answer** shows it sooner.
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

If you move to another laptop or browser, open the saved projector link from `game:create`. A game from **Start a game** has no projector link and stays on the browser that started it.

### Someone picks an offensive nickname

1. In the lobby, click the nickname and confirm. The player leaves the game and the name disappears.
2. Switch on **Close joining**, so the person cannot join again under another name. Switch it off to let latecomers in.

If many junk names arrive at once, switch on **Close joining** first, then click **Remove everyone from the last 30 seconds** and confirm. Players who joined in those 30 seconds must join again with a new nickname.

You can remove players only from the lobby screen. The lobby list shows the 80 newest players, so remove a name soon after it appears.

### A question has a typo

You cannot edit a question during a game. Loading the pack again does not change a game that exists. Skip the question with **Next**.

1. Wait for the question to open. A key press during the 6 second countdown does nothing.
2. Click **Show answer**. Players who already answered keep their points.
3. Click **Next question**.

Fix the pack file after the event.

### Run the quiz again

You can play the same questions again, or switch to another loaded pack, without a new game. The code, the QR code, the join link, and the projector link stay the same.

1. On the podium, click **Play again** for the same questions, or **Switch pack** to pick another pack. During a question or a reveal, click **Host menu** in the top right corner, or press Escape, then click **Restart this quiz** or **Switch pack**.
2. Confirm. The projector and every phone go back to the lobby.
3. Wait about 15 seconds before you click **Start quiz**. Phones on the final screen check for changes every 15 seconds.

A restart sets every score to 0 and deletes the answers. Players stay in the game, removed players stay removed, and joining opens again. **Switch pack** lists every pack in Supabase. To add a pack to the list, load it with `npm run packs:load`.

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
- A 300-player run on 2026-12-02 started while the project was still slow from earlier runs. For the first 3 minutes, while bots joined and waited in the lobby, the p95 time at the database was 3 to 5 seconds, and 7 joins timed out. Every question after that ran with a p95 under 20 ms.
- Repeated back-to-back runs with 600 players made requests stall for 10 to 200 seconds. The time went outside SQL execution. The project recovered after the load stopped.
- A 300-player run later on 2026-12-02 used phones that fetched the question 1.5 seconds before it opened. Each question start sent about 270 polls in one second. On 2 of 6 question starts those polls waited 1 to 6 seconds at the Supabase API while SQL took under a millisecond. Seconds with the normal 75 to 95 polls stayed under 200 ms.

The game follows four rules from these runs:

- Do not load test on the event day.
- Keep phone polling phase-aware. `nextPollDelay` in `web/src/lib/timing.ts` sets the delay for each phase.
- Never time every phone's poll to one moment, such as a question opening. The test in `web/src/lib/timing.test.ts` checks that a question start adds no burst.
- Keep one write per answer. `submit_answer` inserts one row and changes nothing else.
