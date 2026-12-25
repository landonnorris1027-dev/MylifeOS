# MyLifeOS

**English** · [简体中文](README.zh-CN.md)

**Plan what to do today. See where the time actually went.**

MyLifeOS is an offline productivity app for exam prep, research, and long-running personal projects. Set a habit once and let it create tasks for the right days. Give those tasks time on your schedule, start a focus session from the task, and review planned and measured time together. There are native Windows and Android apps and a browser preview.

[Quick start](#quick-start) · [Focus Profile](#read-your-focus-profile) · [Compare tools](#how-it-compares) · [Full user guide](USER_GUIDE.en.md)

![MyLifeOS desktop planner with the inbox on the left and color-coded tasks on the Timeline](docs/profile-ui/planner-desktop.png)

*Desktop planner with sample data (historical screenshot from `83235af`; see the verification notes below for the latest W5C and Plan A timeline updates).*

## Follow one task through your day

Create a weekday habit called “Read papers” with two 30-minute sessions per day and set it to P1. Open the planner on a weekday and two reading tasks appear in the Inbox.

| What you want to do | How it works in MyLifeOS |
| --- | --- |
| **Make time for it** | Drag a reading task onto 09:00 on the unified **30-minute grid** or click the card to pick a time. On the desktop W5C workbench, the **Plan A proportional timeline** (`60 px/h`) splits overlapping blocks into automatic lanes while keeping start time and duration visible on compact blocks (e.g. `· 09:07 · 25m`). Legacy off-grid tasks keep their exact start time. |
| **Start when you are ready** | Choose **Start focus** on any unfinished task for today, in the Inbox or on the Timeline. Existing scheduled times stay in place. On desktop, choose **Settings → Focus display mode** to open the **Full modal** or run in the **Side panel**. |
| **Stay synced in real time** | Both the focus modal and the desktop side panel show a live **`MM:SS` countdown**. Closing the modal keeps the session running in the background; on Android, a top **live countdown pill** keeps the remaining `MM:SS` visible and lets you jump back in. Completing a running or paused task settles the session immediately with no leftover timer. |
| **Record the time you spent** | If you finish after 24 minutes of a planned 30, the Profile uses the measured time. Once the record is saved, start a break or return to the planner. |
| **Adjust tomorrow’s plan** | Check the Profile for the day’s focus sessions and task notes. Use **New task** to add one-off work separately. |

On Windows, use `Ctrl+1` for Planner, `Ctrl+2` for Profile, `Ctrl+K` to search, `Ctrl+J` to open the current session, `Ctrl+Z` to undo task actions, `N` to add a one-time task, and `Escape` to close the current overlay. You can also move multiple unfinished one-time tasks to another day.

## Read your Focus Profile

![Light theme Focus Profile with a 30-day matrix, individual session details and a four-category time breakdown](docs/profile-ui/profile-dot-matrix-desktop.png)

*The sample day shows 300 minutes planned and 210 minutes measured, a gap of 90 minutes. The detail panel shows which tasks account for those 210 minutes.*

- **See the pattern.** Each column is a day. Colored blocks summarize measured focus in roughly 30-minute units, and gray blocks show the gap to the plan. Switch between 30 and 60 days or jump to an earlier month and year.
- **See the sessions.** Hover over or select a day to see task names, start and end times, and focus minutes. The review section also shows linked sessions and notes.
- **See where your time goes.** The planner and Profile share a palette. Purple is P1, blue is P2, orange is P3, and green is for one-time tasks. The breakdown is based on measured focus time (unassigned and deleted-task sessions stay reconciled), and the yearly heatmap shows longer-term patterns.

Blocks are rounded for display. The session details sum exact underlying seconds before truncating for display. Both completed and manually stopped focus sessions count. Pauses and breaks are excluded from measured focus, and historical estimates appear separately.

<details>
<summary>See the dark theme and yearly heatmap</summary>

![Dark theme Focus Profile with the color-coded time breakdown](docs/profile-ui/profile-dot-matrix-dark-desktop.png)

![Yearly heatmap showing longer-term focus patterns by day](docs/profile-ui/compact-heatmap-desktop.png)

</details>

## How it compares

MyLifeOS fits people who want to **connect recurring work, each day’s schedule, and measured focus**. During exam prep, for example, you can see how much time went into the most important subjects over two months and drill down to the individual sessions.

| What you need | How a comparable tool approaches it | Where MyLifeOS differs |
| --- | --- | --- |
| Turn a habit into daily work | Todoist supports natural-language recurring dates and shows tasks in its calendar. [Todoist recurring dates](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | One habit rule can create multiple daily task cards from a date range, weekdays, a daily quota, and a duration. Each card can be scheduled and timed separately. |
| Plan and focus in one app | TickTick offers a calendar, habits, task focus, and focus statistics. [TickTick help](https://help.ticktick.com/articles/7055792921664028672) | The Focus Profile puts task categories, the gap to the plan, and measured time in the same chart. Select a day to see the tasks and time windows behind it. |
| Track where time went | Toggl Track lets you view, add, and edit time entries in a calendar. [Toggl Track calendar tracking](https://support.toggl.com/en-us/article/tracking-time-in-the-calendar-view-1fftm9r/) | MyLifeOS starts with personal habits and daily task cards. Measured time feeds into the task review alongside the original plan. |

**Keep your data on your device.** Planning, timing, and reviewing history work offline without account setup. Export a full JSON backup (**schema v8**), including focus sessions, under **Settings → Data Management**. Each device stores its data independently—editing plans, profile settings, reviews, goals, or language on one device never changes another automatically. Move data manually using a JSON backup with explicit preview and confirmation. The native Windows and Android timers support pause, resume, and session recovery. If a save fails, the recovery controls let you retry or export the pending changes (marked `exportKind: "fault-pending"`, not a regular full backup).

<details>
<summary>Exchange backups with older versions</summary>

Current builds import **v1–v8** (legacy 5/15-minute scheduling preferences normalize to 30 minutes without moving existing off-grid tasks such as `09:07`). Optional `focusDisplayMode` (`modal` / `panel`) is written only when explicitly set and preserved in v8. Exporting a compatible backup **saves a full v8 backup first**, then exports **v7** for Android 0.1.4 or **v6** for Windows 0.1.3. Compatible exports omit measured focus sessions, scheduling precision, retained historical minutes, and `focusDisplayMode`, and map manual task priority `none` to `P3`; v6 also omits vibration. Finish or explicitly discard unresolved sessions before importing or restoring. See the [backup implementation](src/services/storage/backupService.ts) and [data compatibility spec](docs/数据与兼容性规范.md).

</details>

## Quick start

| Platform | How to start |
| --- | --- |
| **Browser preview** | Install Node.js 22.12 or later and run the commands below from the project directory. The preview uses its own browser storage. Use a native app for background timing. |
| **Windows x64** | Run the packaged NSIS installer `MyLifeOS Setup <version>.exe` (currently `0.1.10` on the `codex/windows-m09` / `m11` baseline; candidate `0.2.0` follows in M12). To build it, install dependencies and run `npm run electron:build`. Output goes to `out/windows/<version>/`. |
| **Android 7 or later** | Follow the [Android build instructions](docs/android/IMPLEMENTATION.md) for JDK 21, Android SDK 36, and signing. Build with `npm run android:verify` using the preserved personal upgrade key (never uninstall to work around a signature mismatch). |

```sh
npm ci
npm start
```

Keep the terminal running and open [http://127.0.0.1:3000](http://127.0.0.1:3000). Create your first rule in **Habits** or add a one-time task with **New task**.

## Current status & verification

- **Cross-platform icons & UI updates.** Rounded-corner launcher icons are applied across Windows (`assets/icon.ico`), Web (`public/assets/icons/*`), and Android legacy/round mipmaps, while keeping full-bleed `ic_launcher_foreground.png` and `app-maskable-512.png`. Desktop uses the W5C workbench with the Plan A proportional timeline, live `MM:SS` countdown sync, and optional side-panel focus mode.
- **Windows (`0.1.10` baseline, pre-`0.2.0` release).** Local manual checks (tray menu, visible system notification, lock-screen and sleep/wake expiry) and hosted GitHub Actions CI (`verify`, `baseline`, `install-upgrade`) passed on `codex/windows-m09`. Code signing and final `0.2.0` candidate checks belong to M12. See [M09 acceptance](docs/验收/M09.md) and [release checks](RELEASE_CHECKS.md).
- **Android (`0.1.10` baseline, `versionCode 11`).** Signed Release APK, in-place upgrade from `0.1.10` and `0.1.2`, F5 summary verification, lock-screen/reboot/denied-notification checks, and emulator visual checks passed on API 33; physical phone upgrade remains pending separate authorization. M11 rebuilds the APK with shared live `MM:SS` countdown, top live session pill, zombie-timer fix, and rounded icons. See [M10 acceptance](docs/验收/M10.md) and [Android validation](docs/android/VALIDATION.md).

## Development and docs

The app uses React, TypeScript, and Vite. Windows runs on Electron, and Android uses Capacitor.

- `npm run electron:dev` starts Windows development mode.
- `npm run verify:release` runs type, accessibility, DOM contract, contrast, test, web/main build, and Electron checks.
- `npm run android:sync` builds the web bundle and syncs Capacitor Android assets.
- `npm run android:verify:compile` runs compile-only Android verification.
- `npm run android:verify` builds and verifies the signed Release APK and instrumentation test APK (never installs on a connected phone).

### Active specifications & acceptance records

- [Execution plan (single progress index)](docs/执行计划.md) · [Product spec](docs/产品规格.md) · [Data & compatibility spec](docs/数据与兼容性规范.md) · [UI design spec](docs/UI设计规范.md)
- [Testing & acceptance spec](docs/测试与验收规范.md) · [Release spec](docs/发布规范.md) · [Release log](docs/发布记录.md) · [Architecture](docs/ARCHITECTURE.md)
- [User guide (EN)](USER_GUIDE.en.md) · [使用指南 (中文)](USER_GUIDE.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

### Historical documentation (scoped to earlier releases)

- [Profile design (pre-W5C baseline)](docs/PROFILE_FOCUS_INTERACTION_PLAN.md) · [Release checks (0.1.2–0.1.10 notes)](RELEASE_CHECKS.md)
- [Android 0.1.4 implementation notes](docs/android/IMPLEMENTATION.md) · [Android validation log](docs/android/VALIDATION.md)
- Screenshots under `docs/profile-ui/` were captured from `83235af` (prior to the W5C Plan A timeline and rounded-icon updates). Local `experiments/` records are preserved unedited.
