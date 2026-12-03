# MyLifeOS

[English](README.md) | [简体中文](README.zh-CN.md)

MyLifeOS is an offline productivity app for Windows and Android, built with React and TypeScript, Electron on desktop, and Capacitor on Android. It combines habit rules, daily tasks, timeline scheduling, focus sessions, and profile statistics. A browser preview is also available, with separate browser-local data.

The shared source and the Windows x64 Electron build (`out/windows/0.1.10/`) are version **0.1.10**, updated with the latest 4-hue priority palette, 30m colored square dot-matrix profile dashboard, and shell polish (packaged and regression-verified on Windows). The earlier Android personal APK (`2026-10-26`) predates these UI changes and has not yet been rebuilt; installed Android apps are not updated automatically.

## What it does

- Define habits with priority, quota, duration, date range, and daily/weekday/custom-day repetition; generate daily tasks from those rules
- Create one-time tasks without a priority; existing and imported one-time tasks use the same emerald-green category
- Schedule by clicking or dragging tasks onto the timeline, with conflict detection; Windows and Android use a **30-minute** scheduling grid
- Start focus directly from today's unfinished Inbox or scheduled tasks while preserving their schedule
- Search tasks; on Windows, move unfinished one-time tasks together to another date and undo up to 20 task operations during the current run
- Switch between Inbox and Timeline in narrow windows and on phones
- Run native focus timers on Windows and Android, with pause, resume, stop, and recovery; display focus/rest countdowns and accumulated durations in **minutes** while keeping measured timing precision internally
- Save completion before offering Start break / Back to planner; retain failed changes for retry or export
- Fill completed task cards with their category color and contrast-verified ink (`>= 4.5:1` WCAG AA) over **800 ms**; completed cards cannot restart focus
- Review measured focus, legacy estimates, the **30-minute square dot matrix** (`30d` / `60d`) with year/month jump navigation, task-level execution windows (`HH:MM–HH:MM`), unified focus mix, task notes, and yearly activity
- Export full **v8** backups, import v1–v8, and explicitly export v7 for the earlier Android 0.1.4 APK or v6 for Windows 0.1.3

## Latest Windows interface

The planner keeps its sticky desktop Inbox and timeline layout, supporting both light and dark themes with rounded panels and consistent typography. Category colors use a high-separation 4-hue ramp: **P1 purple** (`#8b46ff` / `#a97fff`), **P2 blue** (`#236ef2` / `#60a0ff`), **P3 coral orange** (`#ff772e` / `#ff985e`), and **one-time tasks emerald green** (`#1fbf72` / `#45d48a`). Task and habit duration fields can be cleared before entering a new value, the schedule hint lives cleanly once in the Inbox header, and Settings provides a sticky left-hand section nav starting with **Appearance**.

Scheduling uses a 30-minute grid on Windows and Android. Previous 5- or 15-minute preferences become 30 minutes on load or backup import; already scheduled task start times remain unchanged. Ctrl+K opens search, Ctrl+J opens the current session, and Ctrl+Z undoes task operations outside inputs and dialogs. The deletion toast also supports undo for ten seconds.

Completed cards no longer respond to clicks, Enter/Space, or dragging to restart or reschedule them. Notes/reviews and deletion remain available through their own buttons (using a distinct circle-minus delete icon). The 800 ms color transition respects reduced-motion settings. Countdown minutes round up until the timer ends; accumulated time displays whole elapsed minutes. Internal timestamps and measured session records retain their precision.

The current Windows/browser **Profile** page consolidates analytics into a crisp top summary strip, a **Year + 12-Month jump navigator**, a full-width **Focus dot matrix**, a unified **Focus mix** capsule strip, **Period review**, and the **Annual focus heatmap**:

- **Compact summary & Year/Month navigation**: A single 4-item definition summary (`Measured focus time`, `Completed Tasks`, `Historical (est.)`, `Planned / Measured`) sits alongside a **year selector and 12-month pill strip**. Clicking any month jumps the dot matrix, Focus mix, and Period review directly to that month (anchoring the current month on today and past months on month-end).
- **Focus dot matrix (`30d` / `60d`, 30m/block, 10h ceiling)**: Replaces the older 20-period bar chart and duplicate daily/weekly donuts. Switches between **30 days** and **60 days**, stacking **1:1 square 30-minute cells** (`18px` scale on 16:10 desktop, scaling cleanly without clipping on narrower panes) from bottom to top up to a **10-hour (`20`-row)** default ceiling (auto-expanding up to 12 hours when needed). Colored squares represent measured focus by category; neutral grey squares represent uncompleted planned time. Hovering, clicking, or navigating with keyboard arrow keys opens a tooltip listing chronological per-task execution windows (`HH:MM–HH:MM`), durations, and uncompleted plan minutes, alongside a collapsible daily breakdown table.
- **Unified Focus mix card**: Combines priority investment shares into one 4-column capsule card (`P1`, `P2`, `P3`, `One-time`), keeping a single horizontal row down to 720px panes and offering its own `Day | 7 days | 30/60 days` scope switch.
- Measured totals include completed and stopped focus, excluding pauses and breaks; legacy estimates remain separate. Cross-midnight sessions belong to their original task date. The weekly-target setting remains in preferences.
- **Period review** follows the selected `30d` / `60d` window and displays task notes, review notes, and related sessions, with 25 tasks per page.
- **Annual focus heatmap** uses shades of blue and a centered, compact grid, with cells around 16 px and 2 px gaps on desktop. Narrow windows can scroll within the chart. Android shares the same measured-focus data and profile components with a responsive mobile layout.

These presentation changes preserve the native timer interfaces and backup schema. They do not install or update an already-installed system copy automatically unless you run the generated installer or packaged binary.

## Screenshots

The screenshots below are captured from the latest production build (`1440px` desktop viewport with sample study/focus data). Earlier 2026-10 design audit records and the [2026-10-08 planner screenshot](docs/manual-task-priority/planner.png) remain archived in `docs/` as historical references.

### Planner: 4-hue priority cards & sticky Inbox

![Updated desktop planner with sticky inbox and 4-hue P1/P2/P3/one-time task cards](docs/profile-ui/planner-desktop.png)

### Profile (Light): 10h 30m square dot matrix, Year/Month jump & unified Focus mix

![Desktop profile in light mode showing Year/Month jump, 10h/18px square 30m dot matrix, execution-time tooltip, and single-row Focus mix](docs/profile-ui/profile-dot-matrix-desktop.png)

### Profile (Dark): dot matrix & Focus mix

![Desktop profile in dark mode showing luminous 4-hue 30m square dot matrix and Focus mix](docs/profile-ui/profile-dot-matrix-dark-desktop.png)

### Annual focus activity

![Centered compact annual focus heatmap in shades of blue](docs/profile-ui/compact-heatmap-desktop.png)

## Tech stack

- React 18
- TypeScript
- Vite and Vitest
- Electron
- Capacitor 8 for Android
- Local file storage in Electron `userData`
- Atomic JSON snapshots in Android app-private storage, with an independent previous valid copy
- Browser fallback storage for non-Electron runs

## Main app flow

1. Create or update habits in the habit config panel.
2. Open a day and let the app reconcile tasks from current habit rules.
3. Move inbox tasks onto the timeline.
4. Select Start focus on one of today's unfinished tasks in the Inbox or timeline.
5. Wait for the completion to save, then choose Start break or Back to planner. A failed save retains the task and recovery options.
6. Review focus statistics and back up data in Settings → Data Management.

See the [English user guide](USER_GUIDE.en.md) or [中文使用指南](USER_GUIDE.md) for platform-specific steps.

## Key directories

- [src/App.tsx](src/App.tsx): top-level layout and page composition
- [src/hooks/useAppController.ts](src/hooks/useAppController.ts): unified app state and user actions
- [src/components](src/components): UI building blocks
- [src/services/storage.ts](src/services/storage.ts): storage facade and profile stats helpers
- [src/services/storage](src/services/storage): repositories, task planning, backup import/export
- [src/services/electronIPC.ts](src/services/electronIPC.ts): renderer-side Electron bridge wrapper
- [src/services/platform.ts](src/services/platform.ts): platform selection
- [src/services/nativeRuntime.ts](src/services/nativeRuntime.ts): Android snapshot queue, save status, recovery, and timer operations
- [android/app/src/main/java/com/mylifeos/app](android/app/src/main/java/com/mylifeos/app): Android storage, reminders, and background completion
- [src/services/scheduling.ts](src/services/scheduling.ts): timeline slots and overlap detection
- [src/main/electron.ts](src/main/electron.ts): main process, secure IPC, timer runtime, desktop storage, tray, and window lifecycle
- [src/main/preload.ts](src/main/preload.ts): whitelisted bridge exposed to the renderer

## Development

Use Node.js 22.12.0 or newer. Desktop release builds target Windows x64 with
Electron 44.4.2 and electron-builder 26.16.1.

Install dependencies:

```bash
npm ci
```

Start the browser preview:

```bash
npm start
```

Keep the process running and open [http://127.0.0.1:3000](http://127.0.0.1:3000). Do not double-click `index.html`: Vite resolves its source entry through the development server. Browser data is separate from Windows and Android data, and browser timing does not provide native background guarantees.

Start web + Electron in development:

```bash
npm run electron:dev
```

Run the desktop app from a production web build:

```bash
npm run build
npm run prod
```

Windows launcher and shortcut instructions are in the user guides. The launcher checks source fingerprints and commits for both frontend/main builds and rebuilds both when missing or stale.

Run the quality gate:

```bash
npm run verify:release
```

Build the Windows desktop app:

```bash
npm run electron:build
```

Windows candidates are written to `out/windows/<version>/`; existing executables and shortcuts are untouched. Packaging also runs the startup and
functional packaged-app regression checks; see the release checklist for coverage
and network mirror setup.

## Release checks

See [RELEASE_CHECKS.md](RELEASE_CHECKS.md). To validate shared code and Android compilation without signing a personal release or installing on a device, use JDK 21 and the Android SDK with:

```bash
npm run android:verify:compile
```

Latest shared-source & Windows verification (2026-12-03, code commit `0b11810`): `npm run verify:release` and `npm run electron:build` passed: **353 tests across 54 files**, frontend and Electron type checks, JSX a11y lint, DOM contract check (`96` selectors across `22` test files), theme contrast check, production Vite/Electron builds, and packaged Electron startup & functional regression checks (`smoke-packaged.js` and `regression-packaged.js`, covering the 30d/60d dot matrix and Profile view). Android APK rebuild for these latest UI changes remains pending.

Earlier source verification (2026-10-27, application source commit `037ace2`): `npm run verify:release` passed **304 tests across 45 files**.

Earlier Android release validation (2026-10-26, 0.1.10): **299 shared tests across 45 files**, frontend and Electron type checks, production build, Capacitor sync, **25 native JVM tests**, Release Lint (**0 errors, 32 warnings**), signed release APK and instrumentation-test APK compilation passed. The certificate matches the 0.1.9 APK. Browser checks used a simulated Android bridge at 360, 412 and 480 CSS pixels. Instrumentation tests and installed upgrades have not been executed on a phone or emulator for this release.

Earlier source validation (2026-10-11):

- The Windows UI changes were merged into main in [PR #5](https://github.com/landonnorris1027-dev/MylifeOS/pull/5), merge commit `3dee7d3`. Its [main Windows candidate run](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/38121511322) passed.
- Android compile-only verification of integration commit `43948b3` (the same application source tree as `3dee7d3`) passed: **273 shared tests across 40 files**, frontend and Electron type checks, production build, Capacitor sync, **13 native JVM tests**, Debug Lint, and compilation of the debug APK and instrumentation-test APK.
- Instrumentation tests were compiled, not executed. Phone acceptance and a new personal APK release remain pending. Source validation does not update an installed Windows or Android app.

These results describe those commits; use the Actions run and verification metadata for the checkout being tested. The earlier personal APK's results are listed separately below.

## Android personal APK

The Android app requires **Android 7 or later** (min SDK 24; target SDK 36). The locally generated `out/android/MyLifeOS-0.1.10-personal.apk` is the 2026-10-26 build and predates the latest source changes described above. To use those changes on a phone, build a new APK first. Back up the old app before an in-place update and use the same signing identity; installed-upgrade data preservation has not yet been verified on a device.

Windows source, Android, and the browser share business code through a platform adapter. New source builds export v8 with focus sessions and scheduling precision. The earlier personal Android 0.1.4 APK uses v7; export v7 explicitly when exchanging with that build. In Android Settings → Data Management, use **Export for desktop 0.1.3 (v6)** to exchange files with desktop 0.1.3; vibration is omitted. Compatibility exports omit measured focus-session records and scheduling precision; one-time tasks are represented as P3 for older clients. Keep a full v8 backup as well. **Share full backup** does not confirm a saved backup file. Active, paused or pending focus sessions must be ended or explicitly abandoned before import/restore, which also creates a pre-operation backup.

Build with Node.js 22.12+, JDK 21, SDK/Build Tools 36, and the preserved personal signing key:

```bash
npm run android:verify
```

Set `JAVA_HOME`, `ANDROID_HOME`, and, when needed, `MYLIFEOS_KEYSTORE` as described in [Android implementation](docs/android/IMPLEMENTATION.md). The entry checks types, shared tests, production build, native JVM tests, Lint, APK signature/manifest, and compiles instrumentation tests. It does not install on a phone.

Outputs are `out/android/MyLifeOS-0.1.10-personal.apk` and `out/android/verification.json`. The APK uses the old certificate identity with debugging disabled; metadata records its source commit, version, certificate, SHA-256, and checks. Generated APKs and the private signing key are not committed to Git.

The `b2164cb` build passed **143 shared tests and 10 native JVM tests**; Release Lint reported **0 errors and 19 warnings**. Instrumentation tests were compiled but not executed. Android 7/13/16, installed upgrade, lock-screen/reboot/battery behavior, and full phone interaction remain pending; see [validation and device acceptance](docs/android/VALIDATION.md). These results are tied to that build, rather than a guarantee for every later checkout.

## Extra docs

Duration Picker and Delete Button are adapted from [Rare UI](https://rareui.com), by Swami Malode. See [third-party notices](THIRD_PARTY_NOTICES.md) for the license and source details.

- [English user guide](USER_GUIDE.en.md)
- [中文使用指南](USER_GUIDE.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data flow](docs/DATA_FLOW.md)
- [Dependency upgrade research](docs/DEPENDENCY_UPGRADE_RESEARCH.md)
- [Windows implementation and acceptance](docs/WINDOWS_IMPROVEMENTS.md)
- [Minute display and legacy scheduling compatibility](docs/MINUTE_DISPLAY.md)
- [One-time task priority compatibility](docs/MANUAL_TASK_PRIORITY.md)
- [Completion motion and interaction evidence](docs/TASK_COMPLETION_MOTION.md)
- [Profile chart design and validation evidence](docs/PROFILE_UI.md)
- [Profile focus dot-matrix & interaction plan](docs/PROFILE_FOCUS_INTERACTION_PLAN.md)

Implementation records include historical stage results; the current behavior and source validation are summarized above.
