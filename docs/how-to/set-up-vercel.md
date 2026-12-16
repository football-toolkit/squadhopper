# How to set up Vercel

Vercel builds the app from GitHub. Every merge to `main` deploys to production, and every other branch gets a preview. The owner does this setup once, by hand, because an agent can't create accounts. Why Vercel: [ADR 0011](../explanation/decisions/0011-host-the-app-on-vercel.md).

## Before you start

- You need to be the owner of the GitHub organization, and use the owner's GitHub account.
- Vercel Hobby is free, for personal, non-commercial use only.

## Steps

1. **Sign up.** Sign up for Vercel Hobby with the owner's GitHub account, and turn on two-factor authentication.
2. **Install the GitHub app.** Install the Vercel GitHub app on the organization. Under repository access, pick only this repository.
3. **Import the repository.** Vercel detects Next.js. Keep the default settings. The repo's `vercel.json` runs the functions in Frankfurt (`fra1`), as decided in [ADR 0017](../explanation/decisions/0017-run-in-the-eu-in-frankfurt.md). Importing deploys the current `main` to production.
4. **Add the environment variable.** Add `NEXT_TELEMETRY_DISABLED` with the value `1`, type Config (it isn't secret), for all environments. You can add it on the import screen, under Environment Variables, before the first deploy. If you add it later, in the project's Settings → Environment Variables, redeploy production, because a change only applies to new deployments.
5. **Pick the auth backend for each environment.** Add `APP_ENV`, type Config (it isn't secret): the value `preview` for Preview only, and the value `production` for Production only. Do this before the first preview review. The app uses a mock login on a preview, and the real Supabase in production, as decided in [ADR 0018](../explanation/decisions/0018-pick-the-auth-service-with-app-env.md). Without it, a preview picks Supabase, which has no variables there, so logging in shows "Can't log in right now". The mock's test user is in `src/lib/auth/test-user.ts`, so nothing else is needed. Leave "Automatically expose System Environment Variables" on in Settings → Environment Variables (it is on by default): the mock's safety stop reads `VERCEL_ENV` ([system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)). A change only applies to new deployments, so redeploy after adding it.
6. **Protect the previews.** In Settings → Deployment Protection, pick Standard Protection with Vercel Authentication. Previews then need a Vercel login, and production stays public, because the app's login page will live there.
7. **Pick the Node.js version.** In Settings → Build and Deployment → Node.js Version, pick 26.x, to match `engines` in `package.json`. If the two differ, `engines` wins, so production runs on Node 26 either way. The setting just keeps the dashboard in line with it.

## Check it works

- Open the production URL in a private browser window. It shows the login screen.
- In Settings → Environment Variables, `APP_ENV` is `preview` for Preview and `production` for Production.
- On a pull request, open the preview link the Vercel bot comments in a private browser window. It asks for a Vercel login.

## What deploys

Every push to `main` deploys to production, and every other branch gets a preview. Vercel's docs say only the account owner can trigger deployments on Hobby, and describe the commit-author check for private repositories.

What we've seen so far:

- The import deployed a `main` commit that carries a `Co-authored-by` trailer.
- Squash-merged Dependabot pull requests, authored by `dependabot[bot]`, deployed to production too.

The commits behind each result are in [ADR 0011](../explanation/decisions/0011-host-the-app-on-vercel.md).

## Releases wait for the migrations

Once the migration gate is set up, a merge to `main` builds production, but the build goes live only when the `Database migrations (production)` check passes. The `Migrate` workflow reports it after applying the database migrations. Until then, Vercel holds the build, and the old version keeps serving. In an emergency, **Force Promote** on the deployment skips the check. See [Change the database](database-migrations.md), and its [recovery steps](database-migrations.md#recovery).

## Roll back production

1. On the project's overview, find the Production Deployment tile and choose **Instant Rollback**. You can also use the ⋮ menu next to a deployment on the Deployments page.
2. Check the details in the dialog, and confirm.

On Hobby you can only go back to the production deployment just before the current one.

> **After a rollback, merges to `main` still build, but don't go live.** Vercel turns off automatic production deploys until you undo the rollback. Fix the problem through the normal [workflow](development-workflow.md), then click **Undo Rollback** on the Production Deployment tile and pick the fixed deployment. That promotes it and turns automatic production deploys back on.

## Where next

- 💡 Why Vercel: [ADR 0011](../explanation/decisions/0011-host-the-app-on-vercel.md)
- 🛠️ From idea to merge: [Development workflow](development-workflow.md)
- 🛠️ The login's users and passwords: [Set up Supabase](set-up-supabase.md)
- 🛠️ Migrations and how they're released: [Change the database](database-migrations.md)
- ⬆️ [How-to guides](README.md)
- 🏠 [Docs home](../README.md)
