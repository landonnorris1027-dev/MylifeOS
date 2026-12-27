# MyLifeOS User Guide

[English](USER_GUIDE.en.md) | [简体中文](USER_GUIDE.md) | [Project overview](README.md)

This guide applies to the current `codex/windows-m11` baseline (software version `0.1.10`; M12 targets candidate `0.2.0`). MyLifeOS works offline without an account. Windows, Android, and the browser preview store data independently—**changes on one device never sync automatically to another**. Move data manually with JSON backups after explicit preview and confirmation.

## 1. Choose how to run

### Android

1. Requires Android 7 (API 24) or later (target SDK 36).
2. Build `out/android/MyLifeOS-<version>-personal.apk` with `npm run android:verify` using the preserved personal upgrade signing key, transfer it to the phone, and install through the system installer.
3. If an older version is installed, first export the **highest full backup format supported by that older version** (legacy clients may not export v8, e.g., v7/v6/v5), then update in place with the **same certificate** and a higher `versionCode`. Never uninstall the old app as a shortcut around a signature mismatch or downgrade rejection. After the upgrade is verified, export a fresh full v8 backup.
4. Upgrading from legacy Android builds reads prior business data and unfinished sessions while keeping old sources after migration is verified. If reading fails, follow the recovery steps below.

The personal APK disables debugging (`debuggable=false`) and keeps pinned certificate fingerprint `281b2584…`. Physical phone upgrades still require separate authorization.

### Windows

- Installed app: launch MyLifeOS from the desktop or Start menu (current baseline installer is `MyLifeOS Setup 0.1.10.exe`; M12 will produce `0.2.0`).
- Source app: install Node.js 22.12.0 or later, then run in the project directory:

```powershell
npm ci
npm run build
npm run prod
```

Use `npm run electron:dev` for desktop development mode, or `npm run electron:build` to run the full quality gate and build the Windows x64 NSIS installer under `out/windows/<version>/`. Run `npm run build` and `npm run build:main` after pulling or switching branches to avoid stale outputs.

Closing the window normally hides it in the system tray while timing can continue. Click the tray icon or choose Show window from its menu to return; choose Exit MyLifeOS to exit fully. Disable Minimize to tray in Settings → Desktop if preferred.

### Browser preview

```powershell
npm ci
npm start
```

Keep the terminal running and open [http://127.0.0.1:3000](http://127.0.0.1:3000). `index.html` is a source template; double-clicking it shows a blank page.

Browser data belongs to the browser and origin; `localhost` and `127.0.0.1` are separate. Stick to one address and back up before switching. Clearing site data removes browser records, and closing or refreshing the page does not keep native background timing alive.

## 2. Daily planning and scheduling precision

1. Open Config Habits and choose a name, priority (`P1`/`P2`/`P3`), daily quota, duration, and permanent or date-range schedule. Repeat daily, on weekdays (Monday–Friday), or on selected weekdays. Public holidays and make-up workdays are not automatically detected.
2. Daily tasks are generated from habit rules. Editing or deleting a habit does not rewrite or remove historical completed tasks or minutes.
3. Use Add one-time task for temporary work (priority may be `none`). On phones, use the fixed add entry and switch between Inbox and Timeline.
4. Scheduling precision is unified to **30 minutes**. Legacy 5/15-minute preferences normalize to 30 minutes on import while existing off-grid tasks (such as `09:07`) keep their exact start time.
5. On desktop, the W5C workbench uses the **Plan A proportional timeline** (`60 px/h`), automatically splits overlapping tasks into lanes, and keeps start time and duration visible on compact blocks (e.g. `· 09:07 · 25m`).
6. Find tasks searches names, notes, and reviews with date, goal, priority, and status filters. Click a result to jump to its date.

Unfinished one-time tasks can be moved to another day individually or in bulk (atomic validation cancels the whole batch if any task is ineligible). Tasks with an unfinished timing session cannot be moved. Deleting today’s task offers ten-second Undo delete; if the old slot is occupied, the task returns to the Inbox.

## 3. Focus timing, side-panel mode, and session recovery

- **Live `MM:SS` countdown**: Both the focus modal and the desktop right-hand side panel display a synchronized live `MM:SS` countdown.
- **Focus display mode (desktop)**: Under Settings → Focus display mode, choose **Full modal** (`modal`) or **Side panel** (`panel`). The optional `focusDisplayMode` field is persisted and exported in v8 only when explicitly set, leaving older backups free of field drift.
- **Closing the modal keeps timing alive**: Closing the focus panel leaves the session running in the background. On Android, a top **live countdown pill** displays the remaining `MM:SS` and jumps back into the session on tap.
- **Save before break**: Both Windows and Android persist the completed focus record first and only then show Focus saved / Start break / Back to planner. Early completion records actual elapsed focus; delayed completion credits up to the original deadline, and stable session IDs prevent double counting.
- **Completing a running or paused task**: Marking an active or paused task complete settles the current session immediately with no leftover timer.
- **Background boundaries**: Windows runs timers in Electron’s main process (`pomodoro-state.json`) and recovers sessions across offline gaps, lock screen, or sleep/wake. Android uses a native snapshot and system alarms and reconciles after reboot. Browser preview runs in-page only.

## 4. Android reminder settings and limits

Open Settings and inspect Lock-screen and background reminders:

- Notification settings opens system settings for the app and reminder channels. If notification permission is denied, in-app timing still completes and persists normally, without a visible system notification.
- Alarms and reminders opens exact-alarm settings. Without permission, Reminders may arrive late is shown.
- Sound and Vibrate when ringing are separate preferences. System silent mode, Do Not Disturb, channel settings, and vendor battery policies all affect actual delivery and haptics.

Returning from system settings rechecks permissions and sessions. Emulator checks do not replace testing physical motor haptics and vendor battery limits on a target phone.

## 5. Save status, fault exports, and unreadable data

Windows/Android display Saving / Saved / Save failed at the top. Saved means native storage acknowledged the write. Editing and session controls lock temporarily during whole-data import and its retries.

After a save failure, the app displays durable data, freezes editing, and keeps pending changes in memory:

1. Resolve free-space or permission issues and choose Retry saving.
2. Or choose Export pending data and finish saving in the system dialog. Such files carry `exportKind: "fault-pending"`—they are **fault recovery exports, not regular full backups**.
3. Continue only after Saved appears. Windows timers paused by a storage failure must be resumed manually; Android retries unacknowledged timer operations—verify the resulting state afterward.

A normal Windows exit tries to save; on failure, return, retry, or explicitly discard. Forced termination or power loss can still lose in-memory changes or edits within the 300 ms batching window.

If both the main data and valid copy are unreadable, a recovery screen appears:

1. Choose Stop current timers and wait for success (Android binds the stop confirmation to the damaged-file fingerprint; confirm again if the source changes).
2. Select a valid JSON backup and inspect counts, filter reason details, and any fault-export label in the preview.
3. Confirm recovery. Damaged originals are archived before replacement. A failed stop confirmation, archive, or save prevents overwriting.

## 6. Manual backups, imports, and compatibility losses

Open Settings → Data Management. The default full backup is **schema v8**, containing goals, habits, daily tasks, measured `focusSessions`, and five preference groups (language, focus, planning, profile, desktop). Optional `focusDisplayMode` is included only when explicitly set. Running sessions, OS permissions, window position, and recovery-point lists are not transferred by normal backups.

| Format | Scope and field differences |
| --- | --- |
| Full v8 | Default export and restore; retains sessions, 30-minute precision, retained historical minutes, vibration, and optional `focusDisplayMode` |
| Android 0.1.4 compatible v7 | **Saves a full v8 backup first.** Omits sessions, scheduling precision, retained historical minutes, and `focusDisplayMode`; maps manual priority `none` to `P3`. Keeps vibration |
| Windows 0.1.3 compatible v6 | **Saves a full v8 backup first.** Same losses as v7, and **also omits vibration** |
| Legacy v1–v7 | Current builds import valid files and migrate to v8; missing weekdays mean daily, missing preferences keep receiving-device settings, and legacy 5/15-minute precision normalizes to 30 minutes |
| Corrupt / future / conflicting sessions | Unrecognizable payloads are rejected wholesale. Bad dates, duplicate IDs, and wrong field types are filtered with bilingual reason counts; canceling causes zero overwrite |

Backup and restore steps:

1. Choose Backup Data (JSON) and finish saving in the Windows save dialog or Android file picker.
2. Share full backup on Android only opens the share sheet; **returning does not confirm a saved file**. Use file saving before replacement.
3. Choose Restore Data, pick a JSON file, and review counts, filter reasons, and fault-export labels in the preview.
4. End or explicitly discard any active, paused, or pending focus/break session first (unreadable session state also blocks replacement).
5. After confirmation, save an external pre-restore backup and create an internal protected recovery point. Canceling or write failure aborts replacement immediately.
6. Wait for the whole commit to succeed before inspecting data. Up to 7 recovery points (daily auto, pre-import, pre-restore) stay on the device and do not replace external backups.

## 7. Data locations

| Platform | Location and contents |
| --- | --- |
| Windows | Usually `%APPDATA%\MyLifeOS\`; `app-data.json`, `recovery-points.json`, `pomodoro-state.json`, and `window-state.json` (plus `.bak` copies) |
| Android | App-private `noBackupFilesDir/mylifeos/`; `app-data.json` holds business data and sessions, with `app-data.previous.json` as the previous valid copy; recovery points live inside the business snapshot |
| Browser | Local storage for the current browser and origin; separate from native app data |

Do not edit data files while the app is running. Before investigating Windows data, exit fully and copy the entire folder. Android’s standard file picker cannot directly browse app-private storage; use in-app export.

## 8. Keyboard shortcuts (Windows / browser)

`Ctrl+1` Planner · `Ctrl+2` Profile · `Ctrl+K` task search · `Ctrl+J` open current session · `Ctrl+Z` undo recent task action in this run · `N` add one-time task (disabled in inputs/dialogs) · `Escape` close current overlay.

## 9. Troubleshooting

### Blank page after double-clicking index.html

Run `npm start` in the project directory and visit `http://127.0.0.1:3000`. Do not open `index.html` directly.

### Cannot find the active timer after closing a window or modal

Check the Windows tray or desktop right-hand side panel; on Android, check the top live countdown pill or return via recent apps. Closing the focus panel does not stop the session.

### Devices show different data

There is no automatic sync. Editing plans, profile settings, reviews, goals, or language on one device never affects another. To migrate, export a compatible backup (default v8), end receiving-device sessions, and restore manually after previewing.

### Pre-restore backup was canceled or import validation failed

Import aborts immediately without overwriting current data. Repeat restore and complete the pre-restore backup; if an unsupported version or invalid field is reported, confirm version compatibility.

### Android reminder did not ring

Check notifications, channels, and exact reminders under Lock-screen and background reminders, plus silent mode, Do Not Disturb, and battery policies. Return and check the saved completion record; do not re-complete a task just because the alarm stayed silent.

## 10. Historical notes and acceptance index

- Earlier `0.1.4` (`b2164cb`) Android notes and `0.1.8` Windows candidate notes remain as historical context in [RELEASE_CHECKS.md](RELEASE_CHECKS.md), [docs/android/IMPLEMENTATION.md](docs/android/IMPLEMENTATION.md), and [docs/android/VALIDATION.md](docs/android/VALIDATION.md).
- Current progress and sign-off status live solely in [docs/执行计划.md](docs/执行计划.md) and each module acceptance sheet ([M09](docs/验收/M09.md), [M10](docs/验收/M10.md), [M11](docs/验收/M11.md), [M12](docs/验收/M12.md)).
- Cross-platform backup and statistics contracts live in [docs/数据与兼容性规范.md](docs/数据与兼容性规范.md). Local `experiments/` records are preserved untouched.
