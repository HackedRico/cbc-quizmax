---
name: vercel-deploy
description: Deploys CBC Quizmax to Vercel and points the site at the Supabase project. Use when deploying the site, when setting Vercel environment variables, or when the deployed site shows a blank page or cannot reach Supabase.
---

# Vercel deploy

Start once `npm run doctor` prints no `FAIL`. If it does, use the `supabase-setup` skill first. The deploy is done when the production URL loads the join page and `APP_URL` in `.env.local` holds that URL.

[docs/setup.md](../../../docs/setup.md#deploy-to-vercel) is the human version of these steps. This skill adds the tool paths and the gotchas.

## Ground rules

- The person you work for owns the Vercel account. Ask before you create a project, deploy to production, or add a domain.
- The site needs two environment variables, `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, with the values from `.env.local`. Both are public. `ORGANIZER_PASSCODE` stays on the organizer's laptop: Vite ships every `VITE_` variable in the bundle, and the site never needs the passcode.

## Pick a tool path

| Path | When | Tools |
| --- | --- | --- |
| MCP | Vercel MCP tools are loaded | `list_projects`, `create_git_project` or `create_project`, `create_project_env`, `create_deployment`, `get_deployment`, `get_runtime_errors` |
| CLI | `vercel --version` works and the person is logged in | `vercel link`, `vercel env add`, `vercel deploy --prod` |
| Dashboard | Neither | The person imports the repo at vercel.com/new; you give exact values |

CLI flags change between versions. Check `--help` before you run a command from this file.

## Steps

1. Create or link the project from the repo root. `vercel.json` sets the build command, the `dist` output, the SPA rewrite and the security headers, so the defaults need no changes. `vercel link` writes `.vercel/`, which git ignores.
2. Add both variables to Production and Preview. Read each value with `grep '^VITE_SUPABASE_URL=' .env.local` and pass only the part after `=`.
3. Deploy to production: push to the connected branch, `vercel deploy --prod`, or `create_deployment`.
4. Check the build. If it fails, read the build logs with `get_deployment` or in the dashboard. `npm run build` reproduces most failures locally.
5. Open the production URL. The join page should load with no console errors. Then check the headers:

	```bash
	curl -sI https://<app>.vercel.app | grep -i content-security-policy
	```

6. Set `APP_URL` in `.env.local` to the production URL. `npm run game:create` builds the join and projector links from it. Run `npm run doctor` to confirm.

## When the site breaks

| Symptom | Cause | Fix |
| --- | --- | --- |
| Blank page, console says to set `VITE_SUPABASE_URL` | The variables were missing at build time | Add them, then redeploy. Vite inlines them during the build, so a variable added later reaches only the next build |
| Console shows a CSP `connect-src` error | `VITE_SUPABASE_URL` is not `https://<ref>.supabase.co` | Use the project URL, not a custom domain |
| Console shows a CSP `unsafe-eval` error | `web/src/main.tsx` lost its first import of `lib/zod-without-eval.ts` | Restore it as the first line |
| Phones get a Vercel login page | The link points at a preview deployment, which Vercel protects by default | Give players the production URL |
| Supabase variables named `NEXT_PUBLIC_SUPABASE_*` appear | The Vercel Supabase integration added them | The app reads only the two `VITE_` names; add those by hand |
