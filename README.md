# MyLifeOS

**English** · [简体中文](README.zh-CN.md)

**Plan what to do today. See where the time actually went.**

MyLifeOS is an offline productivity app for exam prep, research, and long-running personal projects. Set a habit once and let it create tasks for the right days. Give those tasks time on your schedule, start a focus session from the task, and review planned and measured time together. There are native Windows and Android apps and a browser preview.

[Quick start](#quick-start) · [Focus Profile](#read-your-focus-profile) · [Compare tools](#how-it-compares) · [Full user guide](USER_GUIDE.en.md)

![MyLifeOS desktop planner with the inbox on the left and color-coded tasks on the timeline](docs/profile-ui/planner-desktop.png)

*Desktop planner with sample data. The Inbox holds tasks awaiting a time slot. The Timeline shows tasks you have already scheduled.*

## Follow one task through your day

Create a weekday habit called “Read papers” with two 30-minute sessions per day and set it to P1. Open the planner on a weekday and two reading tasks appear in the Inbox.

| What you want to do | How it works in MyLifeOS |
| --- | --- |
| **Make time for it** | Drag a reading task onto 09:00 on the 30-minute grid or click the card to pick a time. MyLifeOS flags scheduling conflicts so you can pick another slot. |
| **Start when you are ready** | Choose **Start focus** on any unfinished task for today, in the Inbox or on the Timeline. Existing scheduled times stay in place. |
| **Record the time you spent** | If you finish after 24 minutes of a planned 30, the Profile uses the measured time. Once the record is saved, start a break or return to the planner. |
| **Adjust tomorrow’s plan** | Check the Profile for the day’s focus sessions and task notes. Use **New task** to add one-off work separately. |

On Windows, use `Ctrl+K` to search, `Ctrl+J` to open the current session, and `Ctrl+Z` to undo task actions. You can also move multiple unfinished one-time tasks to another day.

## Read your Focus Profile

![Light theme Focus Profile with a 30-day matrix, individual session details and a four-category time breakdown](docs/profile-ui/profile-dot-matrix-desktop.png)

*The sample day shows 300 minutes planned and 210 minutes measured, a gap of 90 minutes. The detail panel shows which tasks account for those 210 minutes.*

- **See the pattern.** Each column is a day. Colored blocks summarize measured focus in roughly 30-minute units, and gray blocks show the gap to the plan. Switch between 30 and 60 days or jump to an earlier month and year.
- **See the sessions.** Hover over or select a day to see task names, start and end times, and focus minutes. The review section also shows linked sessions and notes.
- **See where your time goes.** The planner and Profile share a palette. Purple is P1, blue is P2, orange is P3, and green is for one-time tasks. The breakdown is based on measured focus time, and the yearly heatmap shows longer-term patterns.

Blocks are rounded for display. The session details use the underlying measurements. Both completed and manually stopped focus sessions count. Pauses and breaks are excluded from measured focus, and historical estimates appear separately.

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

**Keep your data on your device.** Planning, timing, and reviewing history work offline without account setup. Export a full JSON backup (v8), including focus sessions, under **Settings → Data Management**. Each device has its own data, and you can move it manually using a backup. The native Windows and Android timers support pause, resume, and session recovery. If a save fails, the recovery controls let you retry or export the pending changes.

<details>
<summary>Exchange backups with older versions</summary>

Current builds import v1–v8. Use v7 for Android 0.1.4 and v6 for Windows 0.1.3. Compatibility exports omit measured focus sessions and newer scheduling precision, so keep a full v8 backup as well. Finish or explicitly discard unresolved sessions before importing or restoring. See the [backup implementation](src/services/storage/backupService.ts).

</details>

## Quick start

| Platform | How to start |
| --- | --- |
| **Browser preview** | Install Node.js 22.12 or later and run the commands below from the project directory. The preview uses its own browser storage. Use a native app for background timing. |
| **Windows x64** | If you already have the installer, run `MyLifeOS Setup 0.1.10.exe`. To build it, install dependencies and run `npm run electron:build`. The installer goes to `out/windows/0.1.10/`. |
| **Android 7 or later** | Follow the [Android build instructions](docs/android/IMPLEMENTATION.md) for the JDK, Android SDK, and signing. Build a fresh APK from current source to use the redesigned Profile on a phone. |

```sh
npm ci
npm start
```

Keep the terminal running and open [http://127.0.0.1:3000](http://127.0.0.1:3000). Create your first rule in **Habits** or add a one-time task with **New task**.

## Recent changes and verification

- **2026-12-03 · `83235af`** refreshes the planner and light and dark Profile screenshots. The features landed in `0b11810`, including the 30/60-day matrix with month and year navigation, the consolidated four-category time breakdown, the new task palette, and updated Settings navigation.
- **Windows 0.1.10** has a locally built installer from `0b11810`. Packaging metadata confirms that packaged startup and functional regression checks passed. See [release checks](RELEASE_CHECKS.md) for coverage.
- **Android 0.1.10** still needs a new APK for the redesigned interface. The personal APK built on 2026-10-26 predates this update. Local Android verification metadata from 2026-11-14 records compile checks for `20539fb`. Installation and in-place upgrades still await device verification. See [Android validation](docs/android/VALIDATION.md).

## Development and docs

The app uses React, TypeScript, and Vite. Windows runs on Electron, and Android uses Capacitor.

- `npm run electron:dev` starts Windows development mode.
- `npm run verify:release` runs type, accessibility, DOM contract, contrast, test, and build checks.
- `npm run android:verify:compile` runs compile-only Android verification.

[Architecture](docs/ARCHITECTURE.md) · [Profile design](docs/PROFILE_FOCUS_INTERACTION_PLAN.md) · [Release checks](RELEASE_CHECKS.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)
