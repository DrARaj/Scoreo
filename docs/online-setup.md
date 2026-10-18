# How to put Pitch Poll online (about 20 minutes)

Online mode serves the site from Netlify and keeps votes in Supabase. Phones never touch a laptop, so any laptop
can run the projector and host panel, and 500+ phones load the page at once without slowing down.

You need: a Supabase account and a Netlify account (both free), and this folder with `npm install` done once.

## 1. Create the database

1. Sign in at [supabase.com](https://supabase.com) → **New project**. Note the database password it asks for
   (that is Supabase's, not Pitch Poll's).
2. Open `supabase/schema.sql`. Find the line marked `CHANGE THIS PASSWORD` and replace `change-me` with the host
   password you want for the event.
3. In Supabase → **SQL Editor**, paste the whole file and press **Run**.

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
the site a permanent `https://….netlify.app` address. It also applies the security headers in `dist/_headers`.

To update the site later: change the code, run `npm run build`, and drag `dist` onto the same Netlify site.

## 4. Prove it holds 500 phones

From this folder:

```
node tests/load.mjs https://abcdefgh.supabase.co <publishable-key> <host-password> 600 60
```

It must print `LOAD TEST PASSED`. Use your expected audience, including Zoom viewers, plus a margin. Afterwards,
in the host panel, press **Start new event** (it archives the test votes and clears them), then delete the team
called "Load test". (A team that still has votes can't be deleted, hence this order.)

## 5. Set up the event

Open `https://….netlify.app/host.html` and log in. Fill in the event settings, **Teams** and **Jury**, then
**Print jury cards**. The cards keep working because the online address never changes.

Next: [run the event](event-day.md), with a laptop as a live backup.

## Good to know

- Free Supabase projects pause after a week without use. Open the project the day before the event.
- If the venue has no internet, online mode can't work. Use the laptop on its own (see [event day](event-day.md)).
