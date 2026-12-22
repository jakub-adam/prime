# Handoff: Prime 3.0

State as of 22 Dec 2026. Rules for working on it are in [CLAUDE.md](../CLAUDE.md).

## Stage 4: iPhone app

| Area | Files |
|---|---|
| Files, Keychain, theme, text size, haptics, share sheet, swipe back | `ios/App/App/Prime.swift` |
| The web side of it, and web updates without a new install | `src/app/ios.ts` |
| Storage of both apps: read into memory before `engine.load()`, written through | `src/app/native.ts` |
| The files an installed app updates from: `prime.jakubadam.com/ios/latest.json` and a zip | `scripts/ios-web.mjs`, run by `deploy.yml` |
| Build and simulator tests; the release | `.github/workflows/ios.yml`, called by `windows.yml` |
| The tests, and the stand-in for GitHub | `ios/UITests/UITests.swift`, `tests/ios/server.mjs` |

- Everything for the iPhone sits behind `__IOS__`, and what both apps share behind `__APP__`. The website bundle has none of it.
- **Installed apps keep their old Swift code and get new web code.** So a new call to Swift has to cope with an app that doesn't know it yet, and existing methods have to stay.
- The IPA is built on the `xcode-27` Macs, but the simulator tests run on `macos-26`: a booted simulator overloads the Xcode 27 Macs ([runner-images#15553](https://github.com/actions/runner-images/issues/15553)). "The job was not acquired by Runner" only means that GitHub had no free Mac for 15 minutes: run the failed jobs again.
- The updater plugin (`@capgo/capacitor-updater`) reports to its maker by default. The empty URLs in `capacitor.config.json` turn that off, and the simulator test fails if it calls anyone.
- Apple Health would go into `Prime.swift`, once there is a paid developer account.
- `npx cap` needs Node 24, and `npx cap sync` needs a Mac or Windows developer mode (it makes links). GitHub runs it for every build.

## Stage 3: Windows app

| Area | Files |
|---|---|
| Window, tray, startup, updates, file storage, token in Credential Manager | `src-tauri/src/main.rs` |
| The web side of it: storage read into memory before `engine.load()`, refresh on focus and every 15 minutes, update message | `src/app/desktop.ts` |
| The switch between the two builds: `__DESKTOP__`, true in `vite build --mode desktop` | `vite.config.ts` |
| Today fills the window height, so all three graphs show at once | `useFit()` in `src/features/today/TodayPage.tsx` |
| Build, test of the installed app, release of both apps | `.github/workflows/windows.yml`, `tests/e2e/desktop.spec.ts` |

- Everything for Windows sits behind `__DESKTOP__`, so the website bundle has none of it.
- The app is not signed with a paid certificate. Smart App Control blocks it when that is on; see `docs/WINDOWS.md`.
- The startup entry is set once, on the first run. `startup-set` in the store folder remembers that, so turning it off lasts.

## Stage 2: graphs first

| Area | Files |
|---|---|
| Everything Today says: ranges, sentences, phase verdict, weekly food, maintenance estimate, recovery, "Back to prime" | `src/core/home.ts` (tested in `home.test.ts`) |
| The first screen | `src/features/today/TodayPage.tsx` |
| Its graphs: plain SVG panels on one shared timeline, in the first bundle so Today never waits for Recharts | `src/components/plot.tsx` |
| Phase switch and maintenance estimate | `src/features/settings/SettingsPage.tsx` |
| Removed: workout logger, manual activity logging, routines, goal weight, week strip. `#/train/log` redirects to Train | |

- Weight and waist have different units, so they are two panels, never two axes in one.
- Averages of food leave today out until it is over. Rates start at the first full 7-day average, not at one early reading.
- An unfinished workout from the old logger stays in `localStorage` as `prime.draft`; nothing reads it any more.

## Stage 1: true numbers

| Area | Files |
|---|---|
| Saving Shortcut exports: `foldExport()`, all nights, larger source, partial days, averages without them | `src/core/live.ts` |
| Script the data repo's workflow (`fold-inbox.yml`) runs; `--all` backfills from the git history | `tools/fold-inbox.mjs` |
| A full import keeps what only the Shortcut had | `src/core/ops.ts`, `tools/import_health.py` |
| `useSettledDays()`: use it for every average, best or lowest day; `useHealthDays()` is for showing values | `src/app/store.ts` |
| "Since start" from the first logged weigh-in, honest readiness heading, set tags | `src/core/calc.ts` |
| Taps for the Shortcut | `docs/SHORTCUT.md` |

The workflow in `health-data` checks out `main` of this repo, so `live.ts` must stay free of runtime imports (plain Node loads it) and a change to the fold rules takes effect once it is on `main`.

---

# Earlier handoff: Activity tab and detailed workout import

State as of 28 Oct 2026. What was built, where it lives, what is verified and what is still open.

## What changed

| Area | Files |
|---|---|
| Workout maths (ids in UTC, dedupe, splits, HR series, zones, recovery, best efforts, HR by pace, route downsampling and privacy trim, polyline) | `src/core/workout.ts` |
| Importer: HR and distance samples, workout metadata, GPX routes from the zip | `src/core/health-import.ts`, `src/core/health.worker.ts` |
| Merge by `id` in the `health` operation (fixes the 12 Oct duplicate) | `src/core/ops.ts` |
| `workouts/<id>.json`: read through the contents API, write all files of one import in one commit (Git Data API) | `src/core/github.ts`, `src/core/sync.ts` (`workoutDetail`, `saveWorkoutDetails`) |
| Types for the new fields and settings | `src/core/types.ts` |
| Activity tab: feed, workout page, progress, lazy Leaflet map, preview, charts | `src/features/activity/*` |
| Settings → Activity (max HR, easy pace, hidden route ends, store routes) | `src/features/settings/SettingsPage.tsx` |
| Demo and test data (synthetic, never real GPS) | `src/core/synthetic.ts`, `src/core/sample.ts`, `tests/fixtures/health/synthetic-export.ts` |
| Python CLI: `id`, `endTime`, `durationSec`, `maxHr`, `minHr`, HR from samples, merge by id, UTF-8/LF output | `tools/import_health.py` |
| Removed (replaced by the Activity tab; old URLs redirect) | `src/features/move/WorkoutsPage.tsx`, `src/features/move/ActivityPage.tsx` |

Data shapes are documented in the data repo's README (`health-data/README.md`); the app README has the behaviour.

## Decisions

- **Heavy series live outside `health.json`.** `health.json` is loaded on every start, cached in `localStorage` (about 5 MB limit) and read through the contents API (1 MB limit). A 30-minute run's series are about 20–30 KB, so they go to `workouts/<id>.json` and load only on the workout page. Small things the feed and progress need (splits, zones, best efforts, HR-by-pace buckets, a 48-point route preview) stay in the row, at about 1–2 KB each.
- **`start` keeps the export's original string** for compatibility; the UTC instant is in `id` and `endTime`. Sorting and matching use the instant.
- **Tiles:** OpenStreetMap standard tiles (no key). CARTO basemaps now require an API key. The OSM policy suits a low-traffic personal app; if usage grows or offline maps are wanted, switch to a hosted provider or self-hosted vector tiles.
- **Privacy trim** is applied to the data before drawing, not as a visual mask.

## Verified

- Unit tests (`npm test`): ids and dedupe, merge keeps other writers' keys, the full importer on a synthetic copy of today's run (2.54 km, 17:12, HR 175, 3 splits, zones, recovery, about 260 route points), routes off, treadmill, HR at easy pace, Python/app parity on base fields.
- E2E (`npm run e2e`): UI import makes one commit with `workouts/<id>.json`, the 12 Oct pair collapses, and the run page shows map, splits and chart; feed filter; treadmill fallback; redirects; axe WCAG 2 AA on all pages in both themes; screenshots at 360–1920 px without horizontal overflow.
- Real data, in memory only: the real 24 Oct `export.zip` plus the synthetic 28 Oct run were imported into the real `health.json`. 4 rows → 3 (the duplicate collapses), all 24 days kept, the walk unchanged.

## Not done / next

- **Re-import from the phone** to get the real routes, splits and HR for 28 Oct (the export with that run is on the phone; the PC export is from 24 Oct). After that import, `health.json` loses the duplicate row and `workouts/` appears in the data repo.
- The 12 Oct run has no HR samples during the run (the watch recorded none), so its page shows pace, splits, recovery and route, but no zones.
- The first full import with many workouts writes 40 files per commit; a year of workouts is a handful of commits.
- `health.json` days grow about 300 KB a year; around the 1 MB contents-API limit, `getFile` should switch to the raw media type. This is not urgent.
