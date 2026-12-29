# MyLifeOS

**English** · [简体中文](README.zh-CN.md)

**Plan what to do today. See where the time actually went.**

MyLifeOS is an offline-first productivity app for exam prep, research, and long-running personal projects. Define a habit rule once and let it generate daily task cards automatically. Place tasks on a proportional timeline, run a live focus session from any card, and review planned versus measured time in one place. Available for **Windows**, **Android**, and **browser preview** — latest release **`v0.2.2`**.

[Downloads (`v0.2.2`)](#quick-start--downloads) · [What’s new](#whats-new-in-v02) · [Focus Profile](#read-your-focus-profile) · [Quick tour](#built-in-onboarding-and-data-guide) · [Full user guide](USER_GUIDE.en.md)

![MyLifeOS v0.2.2 desktop planner with the Inbox, Plan A proportional timeline, overlapping lanes, and day-sky Focus Hero](docs/profile-ui/planner-desktop-en.png)

*Desktop planner running `v0.2.2` with synthetic sample data — unified 30-minute proportional timeline, automatic lane packing (`14:00` + `14:30`), compact off-grid task (`13:07 · 25m`), day-sky Focus Hero, and rounded launcher icon.*

<details>
<summary>See the dark theme planner (tonal dark task blocks) and New Habit form</summary>

![MyLifeOS v0.2.2 dark mode desktop planner with tonal dark task blocks and night-sky Focus Hero](docs/profile-ui/planner-dark-desktop-en.png)

![MyLifeOS v0.2.2 split New Habit creation form with P1 semantic colour and pinned footer](docs/profile-ui/habit-form-desktop-en.png)

</details>

## What’s new in v0.2

MyLifeOS `v0.2.2` brings together the full `0.2.x` desktop, mobile, and tablet overhaul:

- **Split New Habit & Manage Habits (`0.2.2`)**: A shared full-featured `HabitForm` (name, goal, semantic P1/P2/P3 priorities, daily count stepper, `DurationPicker`, date range, and repeat weekdays) powers creation everywhere — mobile `QuickNewSheet`, desktop `+` menu, `Ctrl+K` command palette, and onboarding. **Manage Habits** is now a clean list with delete and a standalone edit dialog featuring a pinned footer so floating controls never overlap form fields.
- **Unified themed `DatePicker` (`0.2.2`)**: Every native `<input type="date">` across the app (`HabitForm`, `CommandPalette`, `RescheduleModal`, `BatchRescheduleModal`, and planner date triggers) has been replaced by a custom calendar picker that follows Light, Dark, and System themes seamlessly on Windows, Android, and Web. Android fallback theme colours were updated to `#0B57D0` / `#7EA7F0` with `values-night/styles.xml`.
- **Desktop entry & label alignment (`0.2.2`)**: `Ctrl+K` now offers both **New Habit** and **Manage Habits**; active habit rows on the desktop Settings page jump straight to management.
- **6-step interactive Quick Tour & Data Guide (`0.2.1`)**: Opens automatically once on a brand-new empty library (never interrupts existing users upgrading), writes zero fake seed data, and stores its state independently from business backups (`v1–v8`). Replay anytime from **Settings → Help & guide** or **Profile → Guide**.
- **Tonal dark task blocks & adaptive tablet layout (`0.2.1`)**: Softer tonal dark-mode task cards, plus unlocked orientation on tablets (`smallestScreenWidthDp >= 600`) adapting smoothly between 3-column landscape and 2-column portrait layouts.
- **W5C workbench, Plan A timeline & live focus sync (`0.2.0`)**: `60 px/h` proportional timeline with automatic lane splitting for overlapping tasks, live `MM:SS` countdown sync across full modal / desktop side panel / Android top countdown pill, rounded-corner launcher icons across platforms, and Windows banner + Notification Center click-to-restore.

## Follow one task through your day

Create a weekday habit called “Read papers” with two 30-minute sessions per day and priority **P1**. Open the planner on a weekday and two reading cards appear in the Inbox.

| What you want to do | How it works in MyLifeOS |
| --- | --- |
| **Create habits or one-time tasks** | Use **New Habit** (from Settings, the desktop `+` menu, or `Ctrl+K`) for recurring work, or quick-add one-time tasks inline (`15m / 25m / 45m / 60m`) in the left Inbox. Edit existing rules cleanly in **Manage Habits**. |
| **Make time for it** | Drag a task onto the unified **30-minute grid** or click it to pick a time with the themed calendar/slot picker. On desktop, the **Plan A proportional timeline** (`60 px/h`) splits overlapping tasks into side-by-side lanes while preserving start time and duration on compact blocks (e.g. `· 09:07 · 25m`). Legacy off-grid tasks keep their exact start time. |
| **Start when you are ready** | Tap **Start focus** on any unfinished task for today, in the Inbox or on the Timeline. Scheduled times stay intact. On desktop, choose **Settings → Focus display mode** to open the **Full modal** or run in the **Side panel**. |
| **Stay synced in real time** | Both the focus modal and the desktop side panel display a synchronized live **`MM:SS` countdown**. Closing the modal leaves the timer running in the background; on Android, a top **live countdown pill** keeps remaining `MM:SS` visible and reopens the session on tap. Completing a running or paused task settles it immediately with no leftover timer. |
| **Record measured time** | Finishing after 24 minutes of a planned 30 records the actual measured time. Once saved, start a break or return to the planner. |
| **Review & adjust** | Open **Profile** to inspect measured focus, gaps to the plan, session history, and task notes. Bulk-reschedule unfinished one-time tasks when plans shift. |

### Desktop keyboard shortcuts

`Ctrl+1` Planner · `Ctrl+2` Profile · `Ctrl+K` Search tasks & quick actions (**New task**, **New Habit**, **Manage Habits**, **Settings**) · `Ctrl+J` Open current session · `Ctrl+Z` Undo recent task action · `N` Add one-time task · `Escape` Close current overlay.

## Built-in onboarding and data guide

- **6-step Quick Tour**: Overview → Add tasks → Schedule → Focus → Read data → Backup & Replay. Step 5 automatically switches the background view to **Profile** so every chart matches what you see.
- **Interactive Data Reading Guide (1–5)**: Explains the 4 KPI tiles (**Measured** vs **Historical est.**), dot matrix blocks, four-colour focus mix, annual heatmap / monthly bars, and the day-details popup.
- **Zero data pollution**: Preview numbers inside the guide are never written to your database. Onboarding state lives in a separate local preference key (`mylifeos_onboarding_v1`), leaving backup schemas `v1–v8` completely unchanged.
- **On-demand replay**: Open either guide anytime from **Settings → Help & guide**, or jump straight to chart explanations via **Profile → Guide**.

![MyLifeOS v0.2.2 interactive 1-to-5 data reading guide over the Focus Profile](docs/profile-ui/data-guide-desktop-en.png)

## Read your Focus Profile

![Light theme Focus Profile with KPIs, 30-day dot matrix, focus mix bar, and annual heatmap](docs/profile-ui/profile-dot-matrix-desktop-en.png)

*Focus Profile (`v0.2.2`) showing 4 KPI tiles, 30-day dot matrix with gray plan-gap cells, completion ring + sparkline, four-colour capsule mix bar, and the 2026 annual heatmap.*

- **Top 4 KPIs**: Distinguish **Measured** focus (saved timer seconds only) from **Historical est.** (manually completed tasks without a timer plus retained history), alongside **Completed** count and **Plan attainment** (capped at 100%).
- **Focus dot matrix (`30d / 60d`)**: Each column is one day. Coloured blocks summarize measured focus in roughly 30-minute units, and gray blocks show unfinished planned time. Select a day to update the readout bar; click it again (or click **Details ›**) for task-level start/end times and completion state.
- **Focus mix & completion (`Day / 7d / 30d`)**: The planner and Profile share four semantic colours — **Purple P1**, **Blue P2**, **Orange P3**, and **Green One-time**. Mix percentages use measured focus time only, and unassigned or deleted-task sessions stay reconciled.
- **Annual focus**: Switch between the 5-level **Heatmap** and **Months** (12-month bar chart) to inspect longer-term rhythm. Open **Basis** in the top-right corner anytime to verify calculation rules.

Blocks are rounded for visual clarity; totals and details sum exact underlying seconds before display rounding. Completed and manually stopped focus sessions both count, while pauses and breaks are excluded.

<details>
<summary>See the dark theme Profile and annual monthly bars</summary>

![Dark theme Focus Profile with the color-coded time breakdown](docs/profile-ui/profile-dot-matrix-dark-desktop-en.png)

![Focus Profile switched to the 12-month bar overview](docs/profile-ui/compact-heatmap-desktop-en.png)

</details>

## How it compares

MyLifeOS is built for people who want to **connect recurring habits, daily scheduling, and measured focus time** without cloud lock-in.

| What you need | Comparable approach | Where MyLifeOS differs |
| --- | --- | --- |
| Turn a habit into daily work | Todoist supports natural-language recurring dates in its calendar. [Todoist recurring dates](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | One habit rule generates multiple daily task cards from a date range, weekdays, daily quota, and duration. Each card can be scheduled and timed independently. |
| Plan and focus in one app | TickTick offers a calendar, habits, task focus, and statistics. [TickTick help](https://help.ticktick.com/articles/7055792921664028672) | The Focus Profile combines task categories, the gap to the plan, and measured time in one matrix. Select any day to drill down to exact tasks and time windows. |
| Track where time went | Toggl Track lets you view, add, and edit entries in a calendar. [Toggl Track calendar tracking](https://support.toggl.com/en-us/article/tracking-time-in-the-calendar-view-1fftm9r/) | MyLifeOS starts from personal habits and daily task cards, feeding measured focus straight back into task reviews alongside the original plan. |

## Local-first privacy & backups

- **No account or automatic sync**: Planning, timing, and history work completely offline. Windows, Android, and browser preview store data independently — editing one device never changes another automatically.
- **Full `schema v8` JSON backup**: Export under **Settings → Data Management** to include goals, habits, daily logs, measured `focusSessions`, and five preference groups (including optional `focusDisplayMode` when explicitly set).
- **Safe restore & fault recovery**: Importing requires ending or discarding active sessions, validates records with bilingual filter reasons, saves an external pre-restore backup first, and keeps up to 7 internal recovery points. If a write fails, recovery controls let you retry or export pending changes (tagged `exportKind: "fault-pending"`, not a regular full backup).

<details>
<summary>Exchange backups with older versions</summary>

Current builds import **v1–v8** (legacy 5/15-minute scheduling preferences normalize to 30 minutes without moving existing off-grid tasks such as `09:07`). Exporting a compatible backup **always saves a full v8 backup first**, then writes **v7** (for Android 0.1.4) or **v6** (for Windows 0.1.3). Compatible exports omit measured focus sessions, scheduling precision, retained historical minutes, and `focusDisplayMode`, and map manual priority `none` to `P3`; v6 also omits vibration. See the [backup implementation](src/services/storage/backupService.ts) and [data compatibility spec](docs/数据与兼容性规范.md).

</details>

## Quick start & downloads

Latest release: **[MyLifeOS v0.2.2](https://github.com/landonnorris1027-dev/MylifeOS/releases/tag/v0.2.2)** (published `2026-12-29`).

| Platform | Download / start | Notes |
| --- | --- | --- |
| **Windows x64** | [MyLifeOS-Setup-0.2.2.exe](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/MyLifeOS-Setup-0.2.2.exe) (`121,674,027` B) | Unsigned NSIS installer; SmartScreen warning expected. SHA-256: `8556449e50df7d4a22d085336c2b9c0ec2ac0dfa4e9892bfe2c250eb3780937a`. Build locally via `npm run electron:build`. |
| **Android 7+ (phones & tablets)** | [MyLifeOS-0.2.2.apk](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/MyLifeOS-0.2.2.apk) (`4,208,044` B) | `versionCode 14`, personal Android Debug certificate (`281b2584…88`). SHA-256: `7da5e93390ecea464e8a0334957b60f8b6523d9ca32610c32d14421428a9bc7c`. Adaptive phone/tablet layout in one APK. |
| **Checksums & notices** | [SHA256SUMS.txt](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/SHA256SUMS.txt) · [THIRD_PARTY_NOTICES.md](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/THIRD_PARTY_NOTICES.md) | Verify downloads before upgrading in place. Always finish active timers and export a private JSON backup first. |
| **Browser preview** | Run `npm ci && npm start` (Node.js 22.12+) | Opens at [http://127.0.0.1:3000](http://127.0.0.1:3000). Uses isolated browser storage; native apps are required for background timers. |

## Verification & known limits

- **Windows `0.2.2`**: Built and verified via [Windows CI #52508267876](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/52508267876) (includes `verify:release`, packaged smoke/regression checks covering first-run onboarding, split habit management, themed `DatePicker`, and `verify:p0-native`). Earlier `0.2.0` physical PC checks confirmed tray, lock screen, sleep/wake, and banner/Notification Center click-to-restore. Installer remains unsigned.
- **Android `0.2.2` (`versionCode 14`)**: Passed 31/31 JVM unit tests, `lintRelease`, and pinned certificate verification (`281b25848eaa36031a406022f3f76fa998ef57761d0832c0fe5d62afa8e69b88`). In-place upgrade was verified on API 33 emulator in `0.2.0 → 0.2.1`; physical phone validation (haptics, vendor battery policies, notifications) remains pending. If signatures differ during upgrade, **stop — do not uninstall or clear data**.
- **Other open limits**: Some light-theme focus card text has low contrast; physical power loss and full-disk exhaustion have not been tested; in-app auto-update is not yet implemented.

## Development & documentation

Built with **React 18**, **TypeScript**, **Vite**, **Electron**, and **Capacitor**.

- `npm start` — start local web preview on `http://127.0.0.1:3000`.
- `npm run electron:dev` — start Windows desktop development mode.
- `npm run verify:release` — run typecheck, `eslint` a11y lint, DOM contract check, contrast check, Vitest suite, web/main builds, and Electron typecheck.
- `npm run electron:build` — run `verify:release`, clean build, and package Windows x64 NSIS installer.
- `npm run android:sync` — build web bundle and sync Capacitor Android assets.
- `npm run android:verify:compile` — compile-only Android verification.
- `npm run android:verify` — build and verify the signed Release APK and instrumentation APK (never installs on a connected phone).

### Guides & active specs

- [User guide (EN)](USER_GUIDE.en.md) · [使用指南 (中文)](USER_GUIDE.md) · [简体中文 README](README.zh-CN.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
- [Execution plan (single progress index)](docs/执行计划.md) · [Product spec](docs/产品规格.md) · [Data & compatibility spec](docs/数据与兼容性规范.md) · [UI design spec](docs/UI设计规范.md)
- [Testing & acceptance spec](docs/测试与验收规范.md) · [Release spec](docs/发布规范.md) · [Release log](docs/发布记录.md) · [Architecture](docs/ARCHITECTURE.md) · [DOM contract](docs/dom-contract.md)

### Historical documentation (earlier baselines)

- [Profile design (pre-W5C baseline)](docs/PROFILE_FOCUS_INTERACTION_PLAN.md) · [Release checks (0.1.2–0.1.10 notes)](RELEASE_CHECKS.md)
- [Android 0.1.4 implementation notes](docs/android/IMPLEMENTATION.md) · [Android validation log](docs/android/VALIDATION.md)
- All English desktop screenshots under `docs/profile-ui/` (`planner-desktop-en.png`, `planner-dark-desktop-en.png`, `profile-dot-matrix-desktop-en.png`, `profile-dot-matrix-dark-desktop-en.png`, `compact-heatmap-desktop-en.png`, `data-guide-desktop-en.png`, `habit-form-desktop-en.png`) were captured directly from **`v0.2.2`** with synthetic sample data (Chinese counterparts without the `-en` suffix are used by `README.zh-CN.md`). Local `experiments/` records are preserved unedited.
