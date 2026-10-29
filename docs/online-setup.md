# How to put Pitch Poll online (about 20 minutes)

Online mode serves the site from Netlify and keeps votes in Supabase. Phones never touch a laptop, so any laptop
can run the projector and host panel, and 500+ phones load the page at once without slowing down.

You need: a Supabase account and a Netlify account (both free), and this folder with `npm install` done once.

## 1. Create the database

1. Sign in at [supabase.com](https://supabase.com) → **New project**. It asks for a database password: that one is
   Supabase's own. Keep it private; it never goes into Pitch Poll.
2. In Supabase → **SQL Editor**, paste the whole of `supabase/schema.sql` **unchanged** and press **Run**.
   Pitch Poll's host password starts as `change-me`. You change it in step 5, so your real password never sits in a
   file or in git.

The file is safe to run again later: it only adds what a newer version needs and never deletes data or resets the
password. Re-run it after every Pitch Poll update, so the online database matches the laptop.

## 2. Connect the site to the database

1. Supabase → **Project Settings → API**. Copy the **Project URL** and the **publishable** key (or the legacy
   **anon** key). Never use the secret / service_role key.
2. Put both into `app/public/config.js`, keeping the single quotes:

   ```js
   window.PP_CONFIG = {
     SUPABASE_URL: 'https://abcdefgh.supabase.co',
     SUPABASE_KEY: 'your-publishable-key',
   };
   ```

   The backup laptop reads the same file, so keep it filled in on every laptop you use.
3. Build: `npm run build`. The finished site is in `dist/` (it includes this config).

## 3. Publish

Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `dist` folder onto the page. Netlify gives
the site a permanent `https://phic2026-vote.netlify.app` address. It also applies the security headers in `dist/_headers`.

To update the site later, see [Automatic updates from GitHub](#automatic-updates-from-github) (or, without GitHub,
run `npm run build` and drag `dist` onto the site's **Deploys** page).

## 4. Prove it holds 500 phones

From this folder:

```
node tests/load.mjs https://abcdefgh.supabase.co <publishable-key> change-me 600 60
```

(`change-me` is still the host password at this point. If you already changed it, use the new one.)

It must print `LOAD TEST PASSED`. Use your expected audience, including Zoom viewers, plus a margin. Afterwards,
in the host panel, press **Start new event** (it archives the test votes and clears them), then delete the team
called "Load test". (A team that still has votes can't be deleted, hence this order.)

## 5. Set up the event

Open `https://phic2026-vote.netlify.app/host.html` and log in with `change-me`. **First**, open **New event and archives** and
change the host password (8+ characters, a new one you choose; not your Supabase password). Then fill in the event
settings, **Teams** and **Jury**, and **Print jury cards**. The cards keep working because the online address never
changes.

Next: [run the event](event-day.md), with a laptop as a live backup.

## Automatic updates from GitHub

The code lives in a private GitHub repo (`DrARaj/pitch-poll`). After the one-time setup below, `git push` to
`master` is all it takes:

- **Website:** Netlify builds and publishes it (`netlify.toml`), at the same address.
- **Database:** when `supabase/schema.sql` changed, a GitHub Action re-runs it on Supabase
  (`.github/workflows/supabase-schema.yml`). It's safe to re-run; it keeps the password and data.

One-time setup:
1. **Netlify:** your site → **Project configuration → Build & deploy → Link repository** → GitHub →
   `DrARaj/pitch-poll`, branch `master`. The build settings come from `netlify.toml`.
2. **Supabase secret:** Supabase → **Connect** → copy the **Session pooler** connection string (not "Direct
   connection": that needs IPv6, which GitHub's machines don't have) and put your database password in it.
   GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**, name
   `SUPABASE_DB_URL`, paste it. It stays encrypted in GitHub; never put it in a file.
3. Test it: GitHub → **Actions → Supabase schema → Run workflow**. It should finish green.

**Don't push during the event:** every push republishes the site, and a changed `schema.sql` updates the live
database.

## Good to know

- Free Supabase projects pause after a week without use. Open the project the day before the event.
- If the venue has no internet, online mode can't work. Use the laptop on its own (see [event day](event-day.md)).
