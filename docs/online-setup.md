# How to put Pitch Poll online (about 20 minutes)

Online mode serves the site from Netlify and keeps votes in Supabase. Phones never touch a laptop, so any laptop
can run the projector and host panel, and 500+ phones load the page at once without slowing down.

This page describes the **permanent setup**: one Supabase project and one Netlify site for every event, round and year.
Rounds are kept apart by **Start new event** (it archives the old session). Round 2 on 14 December 2026 uses this setup;
see [round-2.md](round-2.md). If you only run an event on an already working site, you do not need this page: use
[How to run a new event, round or year](howto-run-a-new-event.md).

You need: a Supabase account and a Netlify account (both free), and this folder with `npm install` done once.

## 1. Create the database

1. Sign in at [supabase.com](https://supabase.com) → **New project**. It asks for a database password: that one is
   Supabase's own. Keep it private; it never goes into Pitch Poll.
2. In Supabase → **SQL Editor**, paste the whole of `supabase/schema.sql` **unchanged** and press **Run**.
   Pitch Poll's host password starts as `change-me`. You change it in step 5, so your real password never sits in a
   file or in git.

The schema creates the private `app` schema with 9 tables (event, teams, jurors, audience votes, jury scores, custom
sounds, audit log, archive and `logos`) and the public RPCs the pages call. The branding (round / stage, text lines
and logos) lives in these tables, so a host edits it on the host page and nobody needs to change code.

### Updating the schema (the schema Action)

`supabase/schema.sql` is safe to run again. It only adds what a newer version needs and never deletes data or resets the
password. Fresh databases start with `jury_weight = 100` (audience voting Off); an older database is moved to 100 once
(marker column `jury_only_r2`) and never again, so a weight the host sets later is kept. The logos table is seeded
once with four logos (`logos_seeded`), so logos a host deletes do not come back.

You do not paste the file by hand on the permanent project. When `supabase/schema.sql` changes on `master`, the GitHub
Action `.github/workflows/supabase-schema.yml` runs it on the database (setup below). The app also checks that the
database version (`public.get_version()`, now `2`) matches its own.

## 2. Connect the site to the database

`app/public/config.js` is **already committed**, so builds and `--mirror` work out of the box:

- On `master` (live) it must point to the permanent project, `https://xoxvpdpyxnlggovknqqs.supabase.co`.
- The `next` branch still carries the old Round 2 project, `https://amuumfbvjrjoptonmgja.supabase.co`, from the retired
  separate Round 2 setup. **Check this file at the go-live merge** (see [round-2.md](round-2.md)).

Committing the Supabase **publishable** (`anon`) key in `config.js` is safe because all database tables live in a private `app` schema inaccessible to `anon`/`authenticated`; clients can only invoke the `public.*` RPCs, and host RPCs require the host password (see [ADR-001](decisions/ADR-001-dual-mode-postgres-rpc-architecture.md)). **Only edit `app/public/config.js` if you are setting up a brand-new Supabase project:**

1. Supabase → **Project Settings → API**. Copy the **Project URL** and the **publishable** key (or the legacy
   **anon** key). Never use the secret / `service_role` key.
2. Put both into `app/public/config.js`, **keeping the single quotes** (`local/server.mjs` regex-parses single-quoted `SUPABASE_URL` and `SUPABASE_KEY` from `app/public/config.js` for `--mirror`):

   ```js
   window.PP_CONFIG = {
     SUPABASE_URL: 'https://abcdefgh.supabase.co',
     SUPABASE_KEY: '<publishable-key>',
   };
   ```

   The backup laptop reads the same file, so keep it filled in on every laptop you use.
3. Build: `npm run build`. The finished site is in `dist/` (it includes this `config.js` and `_headers`).

## 3. Publish

- **Permanent site (`master`):** Netlify auto-deploys `master` from GitHub to `https://phic2026-vote.netlify.app`. Pushing `next` deploys nothing.
- **Old Round 2 site (retired after go-live):** it was updated by hand, by building and dragging `dist/` (or the `pitch-poll-round2-site` staging folder) onto that site's **Deploys** page. Its exact source is the git tag `round-2-site`. Do not use it for new events.
- **Brand-new Netlify site (a new college account, for example):** go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `dist` folder onto the page to create a new site. Netlify applies the CSP, HSTS, and security headers in `dist/_headers` (copied from `app/public/_headers`). Then link the repository so it updates itself (below).

## 4. Prove it holds 500 phones

**Prerequisite:** `tests/load.mjs` calls `cast_vote` as simulated audience phones. With audience voting Off (`jury_weight` is `100`) the database rejects every test vote with `'this round is scored by the jury only'`. So run `load.mjs` only with audience voting enabled, that is `jury_weight < 100`: open `host.html` → **Event, branding and scoring** → **Scoring**, set **Audience voting** to **On** (it starts at 75, below 100), and click **Save event settings**.

From this folder (`phones` defaults to `400` and `seconds` defaults to `60` if omitted):

```
node tests/load.mjs https://xoxvpdpyxnlggovknqqs.supabase.co <publishable-key> change-me 600 60
```

(Replace the URL and `<publishable-key>` with your project's URL and publishable key from `app/public/config.js`; `change-me` is still the host password at this point. If you already changed it, use the new one.)

It must print `LOAD TEST PASSED`. Use your expected audience, including Zoom viewers, plus a margin. Afterwards:
1. Open **New event and archives**, type `RESET`, and click **Start new event** (archives the test votes and clears them).
2. Open **Teams** and click **Delete** on `"Load test"` (a team that still has votes can't be deleted, hence this order).
3. For a jury-only round, set **Audience voting** back to **Off** and save.

## 5. Set up the event

Open your Netlify site's `/host.html` (`https://phic2026-vote.netlify.app/host.html`) and log in with `change-me`. **First**, open **New event and archives** and
change the host password (8+ characters, a new one you choose; not your Supabase password). Then follow
[How to run a new event, round or year](howto-run-a-new-event.md): **Event, branding and scoring**, **Logos**, **Teams**, and **Jury**, then **Print jury cards**. The cards keep working because the online address never changes.

Next: [run the event](event-day.md), with a laptop as a live backup.

## Automatic updates from GitHub

The code lives in a private GitHub repo (`DrARaj/pitch-poll`). Auto-deploy and the schema GitHub Action apply **only to `master`**. Pushing `next` does not change the live site or the database.

After the one-time setup below, `git push` to `master` updates the live site:

- **Website:** Netlify builds and publishes `master` (`netlify.toml`) to `https://phic2026-vote.netlify.app`.
- **Database:** when `supabase/schema.sql` changes on `master`, `.github/workflows/supabase-schema.yml` runs `psql "$SUPABASE_DB_URL"` on Supabase. It's safe to re-run; it keeps the password and data.

One-time setup (for `master`):
1. **Netlify:** your site → **Project configuration → Build & deploy → Link repository** → GitHub →
   `DrARaj/pitch-poll`, branch `master`. The build settings come from `netlify.toml`.
2. **Supabase secret:** Supabase → **Connect** → copy the **Session pooler** connection string (not "Direct
   connection": that needs IPv6, which GitHub's machines don't have) and put your database password in it.
   GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**, name
   `SUPABASE_DB_URL`, paste it. It stays encrypted in GitHub; never put it in a file.
3. Test it: GitHub → **Actions → Supabase schema → Run workflow**. It should finish green.

**Don't push to `master` during the event:** every push republishes the site, and a changed `schema.sql` updates the live
database.

## Handover to the college accounts

The code stays on the developer's GitHub. Supabase and Netlify move to accounts made with the college's official email;
the developer stays a member for support. The address and keys do not change, so the website, the desktop app and the
schema Action keep working. The full steps (two-factor login, **Transfer project** on both services, the
`SUPABASE_DB_URL` secret, developer access and a new host password) are in
[desktop-app.md, Handover to the college](desktop-app.md#handover-to-the-college-one-time). The desktop app lists the
same steps under **Setup and handover**, with Check buttons.

## Good to know

- Free Supabase projects pause after a week without use. Open the project the day before the event.
- If the venue has no internet, online mode can't work. Use the laptop on its own (see [event day](event-day.md)).

## See also

- [howto-run-a-new-event.md](howto-run-a-new-event.md): The runbook for any event, round or year
- [round-2.md](round-2.md): Round 2 plan, go-live checklist and teams
- [event-day.md](event-day.md): Event-day operations and backup takeover
- [desktop-app.md](desktop-app.md): The desktop app, health check and handover
- [reference.md](reference.md): Pages, launchers, CLI flags, sounds, archives, and tests
- [reference-api.md](reference-api.md): Full RPC and HTTP API reference
- [ADR-001](decisions/ADR-001-dual-mode-postgres-rpc-architecture.md): Why `app` is isolated behind `public.*` RPCs
