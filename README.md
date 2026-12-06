# CBC Quizmax

Quizmax is a live quiz game built for Claude Builder Club at UMD events. The projector shows each question, and players answer on their phones. Claude writes the question packs.

<p>
	<img src="docs/images/projector.png" alt="The projector showing a question with four colored answers" width="72%">
	<img src="docs/images/phone.png" alt="A phone showing the same question" width="22%">
</p>

## Status

The workshop ran on 2026-12-04. Production is paused. The Supabase project and the Vercel project are both paused, and the deployed site returns `DEPLOYMENT_PAUSED`. The database holds no games, players or answers.

To bring production back:

1. Unpause the Supabase project in the Supabase dashboard.
2. Unpause the Vercel project in its settings.
3. Follow [The day before](docs/runbook.md#the-day-before) in the runbook.

## What it does

- Players scan a code or open the site, type a 6-digit game code and a nickname, and play. No app or account.
- An organizer clicks **Create a game** on the front page, types the passcode, and picks a question pack.
- The organizer runs the game from the projector laptop with one **Next** button.
- Faster correct answers score more points. A podium shows the winners at the end.
- Each game and its data are deleted after 72 hours, or at once from the podium.

## Try it locally

You need Node.js 22.18 or later and a free Supabase project.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Fill in the Supabase values in `.env.local` and run the database migrations first. [docs/setup.md](docs/setup.md) walks through every step, the commands and the Vercel deploy.

## Docs

- [Setup and commands](docs/setup.md): run it locally, deploy it, create and delete games.
- [Write a question pack](docs/packs.md): the JSON format and its limits.
- [How it works](docs/how-it-works.md): the game flow, polling and the security model.
- [Event runbook](docs/runbook.md): run a live event, and what to do when something breaks.

## Contribute

Fork the repo, make the change, and open a pull request. [AGENTS.md](AGENTS.md) lists the rules a change must follow and when it counts as done.

## License

MIT. See [LICENSE](LICENSE).
