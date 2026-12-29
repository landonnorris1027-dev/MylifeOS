# MyLifeOS User Guide

[简体中文](USER_GUIDE.md) | **English** | [Project overview](README.md)

This guide applies to **`v0.2.2`** (Android `versionCode 14`, Windows x64 `0.2.2`). MyLifeOS runs offline without an account. Windows, Android, and the browser preview store data independently — **changes on one device never sync automatically to another**. Move data manually with JSON backups after explicit preview and confirmation.

---

## 1. Download, install, and run

### Windows x64 desktop

- **Installer**: Download `MyLifeOS-Setup-0.2.2.exe` (`121,674,027` bytes, SHA-256 `8556449e50df7d4a22d085336c2b9c0ec2ac0dfa4e9892bfe2c250eb3780937a`) from the [v0.2.2 Release](https://github.com/landonnorris1027-dev/MylifeOS/releases/tag/v0.2.2). The installer is unsigned; SmartScreen may show an unknown-publisher warning. Verify the source and checksum before installing.
- **Upgrade tip**: Finish any active or paused timer and export a full JSON backup before upgrading in place. Keep the previous installer and backup in case you need to roll back.
- **Run or build from source** (Node.js 22.12.0+ required):

```powershell
npm ci
npm run build
npm run build:main
npm run prod
```

Use `npm run electron:dev` for desktop development mode, or `npm run electron:build` to run the full quality gate and package the NSIS installer under `out/windows/0.2.2/`. Rebuild after pulling or switching branches so stale outputs are never reused.

By default, closing the window hides MyLifeOS in the system tray while timing continues. Click the tray icon or choose **Show window** from its menu to return; clicking a timer toast banner or Notification Center entry also restores the window. Choose **Exit MyLifeOS** to quit fully, or disable **Minimize to tray** under **Settings → Desktop**.

### Android 7+ (adaptive phones & tablets)

- **APK**: Download `MyLifeOS-0.2.2.apk` (`4,208,044` bytes, `versionCode 14`, SHA-256 `7da5e93390ecea464e8a0334957b60f8b6523d9ca32610c32d14421428a9bc7c`) from the [v0.2.2 Release](https://github.com/landonnorris1027-dev/MylifeOS/releases/tag/v0.2.2).
- **Requirements & signing**: Supports Android 7 (API 24) and later, target SDK 36, `debuggable=false`, signed with the preserved personal Android Debug upgrade certificate (`281b25848eaa36031a406022f3f76fa998ef57761d0832c0fe5d62afa8e69b88`). One APK adapts across phones and tablets (`smallestScreenWidthDp >= 600` unlocks rotation and uses 3-column landscape / 2-column portrait layouts).
- **Upgrade tip**: Export the highest full backup format supported by your installed older version (e.g., v8 / v7 / v6) first, then install in place with the **same certificate** and a higher `versionCode`. **If signatures differ, stop immediately — do not uninstall or clear data.** Export a fresh v8 backup after verifying the upgrade.
- **Validation boundary**: `0.2.2` passed 31/31 JVM unit tests, `lintRelease`, and pinned-certificate checks. In-place upgrade was previously verified on an API 33 emulator (`0.2.0 → 0.2.1`). Physical phone validation (haptics, vendor battery limits, notifications) remains pending.

### Browser preview

```powershell
npm ci
npm start
```

Keep the terminal running and open [http://127.0.0.1:3000](http://127.0.0.1:3000). `index.html` is a source template; double-clicking it renders a blank page.

Browser storage is scoped to the browser and origin (`localhost` and `127.0.0.1` are separate). Stick to one address and back up before clearing site data. The web preview does not provide native background timers.

---

## 2. First-run onboarding & data guide

- **Auto-opened once on empty libraries**: When there are no habits, goals, focus sessions, or non-deleted tasks — and the tour has not yet been seen — the **6-step interactive Quick Tour** opens automatically (Overview → Add tasks → Schedule → Focus → Read data → Backup & Replay). **Existing users upgrading are never interrupted.**
- **Zero fake seed data**: Illustrative numbers inside the guide are never saved to your library. The final step provides real buttons (**Add first habit** and **New one-time task**) to help you begin cleanly.
- **Replay anytime**:
  - Full 6-step tour: **Settings → Help & guide → Quick tour**.
  - Chart guide only: **Settings → Help & guide → How to read your data**, or **Profile → Guide**.
- **Zero backup impact**: Onboarding state lives in a separate local key (`mylifeos_onboarding_v1`) and leaves backup schemas `v1–v8` unchanged.

---

## 3. Daily planning, habit management & themed date picker

### Split New Habit & Manage Habits

Starting in `v0.2.2`, creation and management are cleanly separated:

- **New Habit**: Powered by a shared full `HabitForm` — name, linked goal, semantic priority colours (`P1` purple / `P2` blue / `P3` orange), daily count stepper, `DurationPicker`, effective mode/date range, and repeat schedule (daily, weekdays Mon–Fri, or custom weekdays; public holidays and make-up workdays are not automatically detected). Reachable from:
  - Desktop: **Settings → New Habit**, bottom-right `+` menu, or `Ctrl+K` → **New Habit**;
  - Mobile/tablet: fixed add button (`QuickNewSheet` → Habit tab) or **Settings → New Habit**.
- **Manage Habits**: Clean list + delete + standalone edit dialog with a pinned `Dialog` footer so floating controls never overlap inputs. Active habit rows in desktop Settings also click straight into management.
- Editing or deleting a habit **never rewrites or removes** historical completed tasks or focus minutes.

### One-time tasks, scheduling precision & timeline

1. **One-time tasks**: Quick-add inline in the left Inbox (`15m / 25m / 45m / 60m`, default priority `none`), or open the full modal for duration and notes.
2. **Unified 30-minute grid**: Scheduling precision is unified to **30 minutes**. Legacy 5/15-minute preferences normalize to 30 minutes on import, while existing off-grid tasks (such as `09:07`) keep their exact start time.
3. **Plan A proportional timeline (desktop)**: `60 px/h` layout with automatic lane splitting (`packTimelineLanes`) for overlapping tasks. Compact blocks keep start time and duration visible (e.g. `· 09:07 · 25m`). Jump quickly with **AM / PM / Eve / Now**.
4. **Unified themed `DatePicker`**: All native `<input type="date">` inputs have been replaced across habit forms, search filters, single/bulk rescheduling, and planner date triggers. The calendar follows Light, Dark, and System themes across desktop, Android, and Web.
5. **Search & bulk rescheduling**: `Ctrl+K` searches names, notes, and reviews with date, goal, priority, and status filters, and launches **New task**, **New Habit**, **Manage Habits**, or **Settings**. Unfinished one-time tasks can be moved individually or in bulk (atomic validation cancels the batch if any task is ineligible). Tasks with an unfinished session cannot be moved. Deleting today’s task offers 10-second Undo delete.

---

## 4. Focus timing, side-panel mode & session recovery

- **Live `MM:SS` countdown**: Synchronized in real time across the focus modal and the desktop side panel.
- **Focus display mode (desktop)**: Under **Settings → Focus display mode**, pick **Full modal** (`modal`) or **Side panel** (`panel`). The optional `focusDisplayMode` field is persisted and included in v8 backups only when explicitly set.
- **Closing the modal keeps timing alive**: Closing the modal leaves the session running in the background. On Android, a top **live countdown pill** displays remaining `MM:SS` and jumps back into the timer on tap.
- **Save before break**: Windows and Android confirm persistence of the completed record before showing **Focus saved / Start break / Back to planner**. Early completion credits actual elapsed time; delayed handling credits up to the original deadline, with stable session IDs preventing double counting.
- **Completing active or paused tasks**: Marking an active or paused task complete settles the current session immediately with no leftover timer.
- **Native background boundaries**: Windows runs timers in Electron’s main process (`pomodoro-state.json`) and recovers across offline gaps, lock screen, and sleep/wake. Android uses a native snapshot and system alarms and reconciles after reboot. Browser preview runs in-page only.

---

## 5. Read your Focus Profile

1. **Top 4 KPI tiles**: Separate **Measured** focus (saved timer seconds only) from **Historical est.** (manually completed tasks without a timer plus retained history), alongside **Completed** count and **Plan attainment** (capped at 100%).
2. **Focus dot matrix (`30d / 60d`)**: One column per day, roughly 30 minutes per cell. Coloured blocks show measured focus; gray blocks show unfinished planned time. Select a column to update the readout bar, then tap it again (or click **Details ›**) for task-level time windows and completion status (manual completions are tagged `est.`).
3. **Completion & focus mix (`Day / 7d / 30d`)**: **Purple P1**, **Blue P2**, **Orange P3**, and **Green One-time**. Mix shares use measured timer seconds only, with unassigned and deleted-task sessions reconciled cleanly.
4. **Annual focus**: Toggle between the 5-level **Heatmap** (measured only) and **Months** (12-month bar overview). Open **Basis** anytime for exact formulas, or **Guide** to replay the interactive chart walkthrough.

---

## 6. Android reminders & permissions

Under **Settings → Lock-screen and background reminders**, check:

- **Notification settings**: Verify app notifications and reminder channels are enabled. If denied, in-app timing still completes and persists normally without a visible system alert.
- **Alarms and reminders**: Without exact-alarm permission, **Reminders may arrive late** is shown.
- Sound and **Vibrate when ringing** are separate settings. System silent mode, Do Not Disturb, channel settings, and vendor battery policies all affect delivery and haptics. Returning from system settings rechecks permissions and active sessions.

---

## 7. Save status, fault exports & unreadable data

Windows and Android display **Saving / Saved / Save failed** at the top. **Saved** means native storage acknowledged the write. Editing and session controls lock temporarily during whole-data import and retries.

If a save fails, the app displays durable data, freezes editing, and keeps pending changes in memory:

1. Fix free-space or permission issues and choose **Retry saving**.
2. Or choose **Export pending data** and complete the save dialog (marked `exportKind: "fault-pending"` — **a fault recovery export, not a regular full backup**).
3. Resume only after **Saved** appears. Windows timers paused by a storage failure must be resumed manually; Android retries unacknowledged timer operations and reconciles state.

Normal Windows exits attempt to save; on failure, return, retry, or explicitly discard. Forced termination or power loss may still lose in-memory changes or edits within the 300 ms batching window.

If both main data and valid copy are unreadable, a recovery screen appears: choose **Stop current timers** first (Android binds confirmation to the damaged-file fingerprint), pick a valid JSON backup, verify counts/filter reasons/fault labels, and confirm recovery. Damaged originals are archived before replacement.

---

## 8. Manual backups, imports & compatibility

Open **Settings → Data Management**. The default full backup is **schema v8**, including goals, habits, daily logs, measured `focusSessions`, and five preference groups (language, focus, planning, profile, desktop; optional `focusDisplayMode` only when explicitly set). Running sessions, OS permissions, window position, and internal recovery-point lists are not transferred by normal backups.

| Format | Scope and field differences |
| --- | --- |
| Full v8 | Default export and restore; preserves sessions, 30-min precision, retained historical minutes, vibration, and optional `focusDisplayMode` |
| Android 0.1.4 compatible v7 | **Saves a full v8 backup first.** Omits sessions, precision, retained historical minutes, and `focusDisplayMode`; maps manual priority `none` to `P3`. Keeps vibration |
| Windows 0.1.3 compatible v6 | **Saves a full v8 backup first.** Same losses as v7, and **also omits vibration** |
| Legacy v1–v7 | Imported and migrated to v8; missing weekdays mean daily, missing preferences keep receiving-device settings, and 5/15-min precision normalizes to 30 min |
| Corrupt / future / conflicting sessions | Unrecognizable payloads are rejected wholesale. Bad dates, duplicate IDs, and wrong types are filtered with bilingual reason counts; canceling causes zero overwrite |

Backup and restore steps:

1. Choose **Backup Data (JSON)** and complete the save dialog. **Share full backup** on Android only opens the share sheet — returning does not confirm a saved file.
2. Choose **Restore Data**, pick a JSON file, and review counts, filter reasons, and fault-export labels in the preview.
3. End or explicitly discard any active, paused, or pending focus/break session first.
4. Confirm to save an external pre-restore backup and create an internal recovery point (up to 7 kept). Canceling or failure aborts immediately without overwriting.

---

## 9. Data locations

| Platform | Location and contents |
| --- | --- |
| Windows | Usually `%APPDATA%\MyLifeOS\`: `app-data.json`, `recovery-points.json`, `pomodoro-state.json`, `window-state.json` (plus `.bak` copies) |
| Android | App-private `noBackupFilesDir/mylifeos/`: `app-data.json` and `app-data.previous.json` (recovery points live inside the business snapshot) |
| Browser | Local storage for the current browser and origin, isolated from native apps |

Do not edit data files while the app is running. Exit fully and copy the entire folder before troubleshooting on Windows; use in-app export on Android.

---

## 10. Keyboard shortcuts (Windows / browser)

`Ctrl+1` Planner · `Ctrl+2` Profile · `Ctrl+K` Search & quick actions (New task / New Habit / Manage Habits / Settings) · `Ctrl+J` Open current session · `Ctrl+Z` Undo recent task action in this run · `N` Add one-time task (disabled inside inputs/dialogs) · `Escape` Close current overlay.

---

## 11. Troubleshooting

- **Blank page after double-clicking `index.html`**: Run `npm start` and open `http://127.0.0.1:3000`.
- **Cannot find the active timer after closing a modal or window**: Check the Windows tray or desktop side panel; on Android, check the top live countdown pill or return via recent apps.
- **Devices show different data**: There is no automatic sync. Export and import a JSON backup (default `v8`) manually.
- **Dark native date picker in Android light mode**: Update to **`0.2.2`**, which replaces all native `<input type="date">` fields with the themed `DatePicker`.
- **Android alarm did not ring**: Check notifications, channels, and exact alarms under Lock-screen and background reminders, plus silent mode, Do Not Disturb, and battery policies. Return and verify the saved record rather than completing the task twice.
- **Pre-restore backup canceled or import failed**: Replacement aborts immediately and leaves existing data untouched.

---

## 12. Related docs & historical notes

- Project overview: [README.md](README.md) · [README.zh-CN.md](README.zh-CN.md) · [中文使用指南](USER_GUIDE.md)
- Specs & progress: [Execution plan](docs/执行计划.md) · [Product spec](docs/产品规格.md) · [Data & compatibility spec](docs/数据与兼容性规范.md) · [UI design spec](docs/UI设计规范.md) · [Release log](docs/发布记录.md)
- Historical records: Earlier `0.1.x` notes remain in [RELEASE_CHECKS.md](RELEASE_CHECKS.md), [docs/android/IMPLEMENTATION.md](docs/android/IMPLEMENTATION.md), and [docs/android/VALIDATION.md](docs/android/VALIDATION.md). Local `experiments/` records are preserved untouched.
