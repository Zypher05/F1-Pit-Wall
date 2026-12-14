# Pit Wall, self-hosted

The page (`site/`) runs on GitHub Pages. Supabase stores the data for 2027 onwards (seasons, results, weather, change log) and handles your admin login. A scheduled GitHub Action (`sync/sync.mjs`) keeps everything up to date by itself: calendar and session times, teams and drivers, pre-season testing, results and weather. The same code (`site/sync-core.mjs`) runs from the **Admin** tab (Update now) with your own login, so you never need the service key for a manual refresh.

Seasons 1950 to 2026 are baked into the page and need no database.

## Setup (about 20 minutes)

1. **Supabase**: done for the project "F1 Pit Wall" (schema applied, `site/config.js` filled in). For a new project: create it, paste `supabase/schema.sql` in the SQL Editor and run it.
2. **Your admin user**: Authentication, Users, Add user (email and password). In Authentication settings, switch off public sign-ups. Then run in the SQL editor, with your email:
   `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
3. **Page config**: `site/config.js` already holds your project URL and anon key. For a new project, copy them from Project settings, API. The anon key is public by design; the rules in `schema.sql` decide who can write.
4. **GitHub**: create a repository, push this folder to the `main` branch. Settings, Pages, Source: GitHub Actions. The page is then live at `https://<you>.github.io/<repo>/`.
5. **Sync secrets**: repository Settings, Secrets and variables, Actions: add `SUPABASE_URL` (same URL) and `SUPABASE_SERVICE_KEY` (the `service_role` key from Project settings, API). This key can bypass the database rules, so it goes only in GitHub secrets, never in the page. Then run the "Sync calendar, teams, testing, results and weather" workflow once by hand (Actions tab) and look at its log.
6. **First use**: open the page, click Admin (top right), sign in, then Admin, Season: Start 2027 from 2026. The races, session times, countries and circuit coordinates are filled in by the sync (run the workflow once by hand to get them straight away). From 2028 on, the next season is started by the sync too, as soon as its calendar is published.

## What the sync does

Sources: Jolpica (Ergast successor; calendar, session times, entries, results), OpenF1 (pre-season testing, entry lists before the first race), Open-Meteo (weather). All of them mirror what the official F1 timing and calendar publish; formula1.com itself has no public data feed.

- **Calendar**: rounds and session times (practice, sprint qualifying, sprint, qualifying, race) for every season you manage. Jolpica is used when it has the season; until then OpenF1's published schedule is used (coordinates and time zone come from the Open-Meteo geocoder), and Jolpica takes over automatically once it lists the season. If the round order changes, a round that has not been raced yet is replaced, so check the log after the switch. Official times overwrite stored ones, so a rescheduled session follows. Race names, laps and circuit details you edited are kept. New rounds come with country, coordinates and time zone. Rounds that disappear from the official calendar stay and are named in the log. When the next year's calendar is published, that season is started from the latest one (teams, drivers and rules copied).
- **Teams and drivers**: after each race the entry list of the latest race is applied: new drivers and teams are added, team changes and numbers are updated, and a driver who lost a seat to a replacement is switched off. Before the first race the OpenF1 entry list is used, carefully (it never adds a third driver to a team). A new team gets the colour `#888888` until you set the real one under Admin, Teams.
- **Pre-season testing**: every testing day is added with date, time and place, and shows in the Season tab and on Now. After a day ends, each driver's best lap and lap count are filled in. You can edit or add days under Admin, Pre-season testing. Testing laps feed the round 1 forecast at a small weight.
- **Results**: after a session should have finished, qualifying, race and sprint results are filled in where there is none yet. It never overwrites something you entered (`--overwrite` does). Drivers are matched by 3-letter code, then surname.
- **Weather**: for every upcoming session within 16 days (needs circuit latitude and longitude), temperature and rain chance go in the weather snapshot.
- Every write is in the change log with an undo. The last run is stored (`w/_status`) and shown in Admin and at the bottom of the Now tab.
- Not covered: sprint qualifying and practice results, penalties on the starting grid (use the Starting grid screen).

Run one step by hand: `node sync/sync.mjs --calendar` (or `--roster`, `--testing`, `--results`, `--weather`; `--dry` to only print).

## Insights (version 1.2)

- **Title scenarios** (Forecast and Season): exact margins needed to clinch at the next round, who can still win, eliminations, and a position table for the leader.
- **Forecast accuracy** (Season): the current model re-run before every finished race using only earlier results, before the weekend and with the grid. Runs in the browser worker.
- **Data freshness**: the Now tab warns when the automatic update is late, a sync step failed, or a race result is missing 5 hours after the start; the footer of every tab shows the same line.
- **Form, last 5 races** and **other points systems** (Season).
- **Race page**: places gained or lost per driver, a grid-to-flag card, and on request a lap chart and tyre strategy from OpenF1 (2023 onwards, fetched by the browser).
- **Team profile**: season-long teammate head-to-head.
- **Calendar**: Download .ics on the Season tab, and for database seasons a subscription that follows schedule changes. The feed is the Supabase edge function `supabase/functions/calendar` (deployed with JWT verification off, because calendar apps cannot send a key): `webcal://<project>.supabase.co/functions/v1/calendar?year=2027`. Redeploy after changes with `supabase functions deploy calendar --no-verify-jwt`.

## Things to know

- Tested against stand-ins for Supabase, Jolpica, OpenF1 and Open-Meteo, not against the live services. Check the first sync log (Actions tab, or the output in Admin after Update now).
- Jolpica asks for light use (a few requests per second). The sync waits between calls.
- Free Supabase projects can pause after a week without activity, and GitHub switches off scheduled workflows after 60 days without repository activity. Both can be restarted by hand.
- Credits: F1DB (CC BY 4.0), Open-Meteo (CC BY 4.0), Jolpica, OpenF1, flag-icons (MIT). Keep the credits if you publish it.

## Code layout

- `site/index.html`: only the page shell; it loads the scripts below in this order.
- `site/app.css`: styles. `site/params.js`: fitted model weights. `site/model.js`: prediction model and backtest (also runs in the web worker and in Node tests).
- `site/js/core.js` (helpers, time zones), `data.js` (built-in history, database layer, seasons, entities), `predict.js` (worker, forecast store), `ui-now.js` (shell, Now, Forecast), `ui-season.js` (Season, Profiles, settings), `insights.js`, `admin.js`, `boot.js`. Plain scripts, loaded in order, sharing one global scope.
- `site/data/`: built-in history (`core.txt`, `d*.txt` by decade). `site/circuits.json`: circuit coordinates and time zones.
- `site/sync-core.mjs`: the sync, shared by the GitHub Action (`sync/sync.mjs`) and the Admin buttons.
- `tests/`: `node --test tests/*.test.mjs`.
