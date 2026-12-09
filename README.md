# Pit Wall, self-hosted

The page (`site/`) runs on GitHub Pages. Supabase stores the data for 2027 onwards (seasons, results, weather, change log) and handles your admin login. A scheduled GitHub Action (`sync/sync.mjs`) fills in the calendar and session times and the results from Jolpica (which mirrors the official F1 calendar), and weather from Open-Meteo.

Seasons 1950 to 2026 are baked into the page and need no database.

## Setup (about 20 minutes)

1. **Supabase**: done for the project "F1 Pit Wall" (schema applied, `site/config.js` filled in). For a new project: create it, paste `supabase/schema.sql` in the SQL Editor and run it.
2. **Your admin user**: Authentication, Users, Add user (email and password). In Authentication settings, switch off public sign-ups. Then run in the SQL editor, with your email:
   `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
3. **Page config**: `site/config.js` already holds your project URL and anon key. For a new project, copy them from Project settings, API. The anon key is public by design; the rules in `schema.sql` decide who can write.
4. **GitHub**: create a repository, push this folder to the `main` branch. Settings, Pages, Source: GitHub Actions. The page is then live at `https://<you>.github.io/<repo>/`.
5. **Sync secrets**: repository Settings, Secrets and variables, Actions: add `SUPABASE_URL` (same URL) and `SUPABASE_SERVICE_KEY` (the `service_role` key from Project settings, API). This key can bypass the database rules, so it goes only in GitHub secrets, never in the page. Then run the "Sync calendar, weather and results" workflow once by hand (Actions tab) and look at its log.
6. **First use**: open the page, click Admin (top right), sign in, then Admin, Season: Start 2027 from 2026. The races, session times, countries and circuit coordinates are filled in by the sync (run the workflow once by hand to get them straight away). From 2028 on, the next season is started by the sync too, as soon as its calendar is published.

## What the sync does

- **Calendar**: for every season you manage, fetches the rounds and session times (practice, sprint qualifying, sprint, qualifying, race) and writes them to the season. Official times overwrite the stored ones, so a rescheduled session follows automatically. Race names, laps and circuit details you edited are kept. New rounds are added with country, coordinates and time zone. Rounds that disappear from the official calendar are left in place and named in the log. When the calendar for the next year is published, that season is started from the latest one you manage (teams, drivers and rules copied).

- **Weather**: for every upcoming session within 16 days (needs circuit latitude and longitude on the race), writes temperature and rain chance to the weather snapshot. The model then uses Rain % for Qualifying and Race.
- **Results**: after a session should have finished, fetches qualifying, race and sprint results and fills in sessions that have no result yet. It never overwrites something you entered (add `--overwrite` to do that). Race round numbers in the app must match the real calendar round.
- Drivers are matched by 3-letter code, then surname. A driver missing from your Admin, Drivers list is skipped and named in the log.
- Every sync write is in the change log with an undo.
- Not covered: results of sprint qualifying and practice sessions, penalties on the starting grid (use the Starting grid screen).

## Things to know

- Not tested against the live Supabase, Open-Meteo or Jolpica services (only against stand-ins). Check the first sync log.
- Jolpica asks for light use (a few requests per second). The sync waits between calls.
- Free Supabase projects can pause after a week without activity, and GitHub switches off scheduled workflows after 60 days without repository activity. Both can be restarted by hand.
- Credits: F1DB (CC BY 4.0), Open-Meteo (CC BY 4.0), Jolpica, flag-icons (MIT). Keep the credits if you publish it.
