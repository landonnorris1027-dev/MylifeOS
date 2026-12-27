import fs from 'fs';
import os from 'os';
import path from 'path';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { AppDataStore } from './main/app-data-store';
import { DurableFocusRuntime, isFocusState } from './main/focus-runtime';
import { FOCUS_SESSIONS_KEY, FocusSession } from './main/focus-session';
import { taskOperations } from './services/taskOperations';
import { setActiveTaskIds } from './services/taskActivity';
import {
  deleteTaskForToday,
  deleteTaskFromDay,
  importDataJSON,
  rescheduleManualTask,
  restoreDeletedTask,
} from './services/storage';
import { getAllDailyLogs, saveAllDailyLogs } from './services/storage/dailyLogRepository';
import { createRecoveryPoint, restoreRecoveryPoint } from './services/storage/recoveryPointService';
import { KEYS, setStorageItem } from './services/storage/localStorageStore';
import { electronIPC } from './services/electronIPC';
import PomodoroTimer from './components/PomodoroTimer';
import { LanguageProvider } from './contexts/LanguageContext';
import type { Task } from './types';

describe('M04 · focus timer reliability', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mylifeos-m04-'));
    localStorage.clear();
    setActiveTaskIds([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setActiveTaskIds([]);
    fs.rmSync(root, { recursive: true, force: true });
  });

  const makeHarness = (opts?: { subDir?: string; startNow?: number; taskDate?: string; habitId?: string; goalId?: string; origin?: 'habit' | 'manual'; priority?: 'P1' | 'P2' | 'P3' | 'none'; durationMinutes?: number }) => {
    const baseDir = opts?.subDir ? path.join(root, opts.subDir) : root;
    fs.mkdirSync(baseDir, { recursive: true });
    const taskDate = opts?.taskDate ?? '2026-12-23';
    const durationMinutes = opts?.durationMinutes ?? 10;
    let now = opts?.startNow ?? new Date(2026, 11, 23, 14, 0, 0).getTime();
    const store = new AppDataStore({ filePath: path.join(baseDir, 'app-data.json'), logger: { error: () => undefined } });
    const task: Record<string, unknown> = {
      id: 'task-m04',
      name: 'M04 Focus',
      date: taskDate,
      durationMinutes,
      priority: opts?.priority ?? 'P1',
      status: 'scheduled',
      startTime: '14:00',
      origin: opts?.origin ?? 'habit',
    };
    if (opts?.habitId !== undefined) task.habitId = opts.habitId;
    else if ((opts?.origin ?? 'habit') === 'habit') task.habitId = 'habit-m04';
    if (opts?.goalId) task.goalId = opts.goalId;
    store.commit({
      mylifeos_daily_logs: JSON.stringify({
        [taskDate]: { date: taskDate, tasks: [task] },
      }),
    });
    const filePath = path.join(baseDir, 'pomodoro-state.json');
    const createRuntime = () => new DurableFocusRuntime({ filePath, store, now: () => now });
    const runtime = createRuntime();
    const timerPayload = {
      timerId: 'm04-focus',
      duration: durationMinutes * 60,
      isFocusMode: true,
      taskId: 'task-m04',
      taskDate,
      taskName: 'M04 Focus',
      taskHabitId: task.habitId as string | undefined,
      taskPriority: (task.priority as 'P1' | 'P2' | 'P3' | 'none'),
      taskDurationMinutes: durationMinutes,
      breakDurationSeconds: 300,
    };
    return {
      store,
      runtime,
      filePath,
      timerPayload,
      getNow: () => now,
      setNow: (next: number) => { now = next; },
      advance: (ms: number) => { now += ms; },
      reload: () => {
        const next = createRuntime();
        next.initialize();
        return next;
      },
      sessions: (): FocusSession[] => JSON.parse(store.get(FOCUS_SESSIONS_KEY) || '[]'),
    };
  };

  it('M04-1: counts 120s focus + 60s pause + 30s resume as exactly 150s and excludes breaks', () => {
    const h = makeHarness({ goalId: 'goal-m04' });
    h.runtime.start(h.timerPayload);
    h.advance(120_000);
    h.runtime.toggle(h.timerPayload.timerId);
    h.advance(60_000);
    h.runtime.toggle(h.timerPayload.timerId);
    h.advance(30_000);
    h.runtime.complete(h.timerPayload.timerId);

    // Start and complete a break timer afterwards; focus history must not increase.
    h.runtime.start({
      ...h.timerPayload,
      timerId: `${h.timerPayload.timerId}_break`,
      duration: 300,
      isFocusMode: false,
    });
    h.advance(300_000);
    h.runtime.complete(`${h.timerPayload.timerId}_break`);

    const sessions = h.sessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      timerId: 'm04-focus',
      taskId: 'task-m04',
      taskDate: '2026-12-23',
      taskHabitId: 'habit-m04',
      goalId: 'goal-m04',
      priority: 'P1',
      plannedSeconds: 600,
      actualFocusSeconds: 150,
      result: 'completed',
      measurement: 'measured',
    });
    expect(sessions[0].id).toBeTruthy();
  });

  it('M04-2: records at most one session under double complete, duplicate callbacks, and uncleared outbox restart', () => {
    const h = makeHarness();
    h.runtime.start(h.timerPayload);
    h.advance(45_000);

    // Simulate cleanup failure after business commit succeeds.
    const realWriteFileSync = fs.writeFileSync;
    vi.spyOn(fs, 'writeFileSync').mockImplementation(((file: fs.PathOrFileDescriptor, data: string, options: unknown) => {
      if (String(file) === h.filePath + '.tmp' && JSON.parse(data).pendingCompletions.length === 0) {
        throw new Error('cleanup failed');
      }
      return realWriteFileSync(file, data, options as fs.WriteFileOptions);
    }) as typeof fs.writeFileSync);

    expect(() => h.runtime.complete(h.timerPayload.timerId)).toThrow('cleanup failed');
    vi.restoreAllMocks();
    expect(h.sessions()).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(h.filePath, 'utf8')).pendingCompletions).toHaveLength(1);

    // Restart with uncleared outbox and fire duplicate complete calls.
    const restored = h.reload();
    restored.complete(h.timerPayload.timerId);
    restored.complete(h.timerPayload.timerId);
    restored.replay();

    expect(h.sessions()).toHaveLength(1);
    expect(h.sessions()[0].actualFocusSeconds).toBe(45);
    expect(restored.pending()).toBeNull();
  });

  it('M04-2: blocks task delete, reschedule, deleted-task restore, and backup/recovery restore while active or paused', async () => {
    const task: Task = {
      id: 'active-task',
      name: 'Active Manual',
      priority: 'none',
      origin: 'manual',
      status: 'scheduled',
      date: '2026-12-23',
      startTime: '10:00',
      durationMinutes: 30,
    };
    saveAllDailyLogs({ '2026-12-23': { date: '2026-12-23', tasks: [task] } });
    const point = createRecoveryPoint('pre-import', { force: true })!;
    expect(point).toBeTruthy();
    const beforeLogs = JSON.stringify(getAllDailyLogs());

    // Test both active and paused IPC states via mock electronAPI.
    for (const isActive of [true, false]) {
      const api = {
        invoke: vi.fn(async (channel: string) => {
          if (channel === 'pomodoro-get-active-timers') {
            return [{ timerId: 't-1', taskId: task.id, isActive, isFocusMode: true, remaining: 60_000, duration: 1800, endTime: Date.now() + 60_000, elapsed: 0, isFinished: false }];
          }
          if (channel === 'pomodoro-get-pending-recoveries' || channel === 'pomodoro-pending-state') {
            return channel === 'pomodoro-pending-state' ? null : [];
          }
          return undefined;
        }),
        on: vi.fn(() => vi.fn()),
      };
      (window as unknown as { electronAPI?: unknown }).electronAPI = api;
      setActiveTaskIds([task.id]);

      expect(() => deleteTaskForToday(task.id, task.date)).toThrow();
      expect(() => deleteTaskFromDay(task.id, task.date)).toThrow();
      expect(() => rescheduleManualTask(task.id, task.date, '2026-12-24')).toThrow();
      expect(() => restoreDeletedTask(task)).toThrow();
      await expect(taskOperations.change(task, { date: task.date, status: 'deleted', startTime: undefined }, 'delete')).rejects.toThrow();
      await expect(taskOperations.reschedule([task], '2026-12-24')).rejects.toThrow();

      const importRes = await importDataJSON(point.backupJson);
      expect(importRes.ok).toBe(false);
      const restoreRes = await restoreRecoveryPoint(point.id);
      expect(restoreRes.ok).toBe(false);
      expect(JSON.stringify(getAllDailyLogs())).toBe(beforeLogs);
    }
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('M04-3: preserves recoverable state on exit before end, cross-midnight, legacy missing startedAt, and clock rollback', () => {
    // 1. Cross-midnight: start at 2026-12-23 23:59:00, pause 60s across midnight, resume 30s, complete on 2026-12-24
    const startMidnight = new Date(2026, 11, 23, 23, 59, 0).getTime();
    const hMidnight = makeHarness({ subDir: 'midnight', startNow: startMidnight, taskDate: '2026-12-23' });
    hMidnight.runtime.start(hMidnight.timerPayload);
    hMidnight.advance(120_000); // 00:01:00 next day
    hMidnight.runtime.toggle(hMidnight.timerPayload.timerId);
    const afterExit = hMidnight.reload(); // Exit before completion while paused
    hMidnight.advance(60_000); // 00:02:00
    afterExit.toggle(hMidnight.timerPayload.timerId);
    hMidnight.advance(30_000); // 00:02:30
    afterExit.complete(hMidnight.timerPayload.timerId);
    expect(hMidnight.sessions()[0]).toMatchObject({
      taskDate: '2026-12-23',
      actualFocusSeconds: 150,
      measurement: 'measured',
      result: 'completed',
    });

    // 2. Exit while running & expire offline -> pending recovery -> estimated (not measured)
    const hExpired = makeHarness({ subDir: 'expired', durationMinutes: 2 });
    hExpired.runtime.start(hExpired.timerPayload);
    hExpired.advance(180_000);
    const reopenedExpired = hExpired.reload();
    expect(reopenedExpired.recoveries()).toHaveLength(1);
    const recoveryId = reopenedExpired.recoveries()[0].recoveryId;
    expect(reopenedExpired.resolve(recoveryId, 'complete').ok).toBe(true);
    expect(hExpired.sessions()[0]).toMatchObject({
      actualFocusSeconds: 120,
      result: 'completed',
      measurement: 'estimated',
    });

    // 3. Legacy timer missing startedAt must not be labeled measured
    const legacyPath = path.join(root, 'legacy-state.json');
    const legacyStore = new AppDataStore({ filePath: path.join(root, 'legacy-app.json'), logger: { error: () => undefined } });
    let legacyNow = 500_000;
    fs.writeFileSync(legacyPath, JSON.stringify([{ timerId: 'legacy', duration: 60, remaining: 40_000, isActive: false }]));
    const legacyRuntime = new DurableFocusRuntime({ filePath: legacyPath, store: legacyStore, now: () => legacyNow });
    legacyRuntime.initialize();
    legacyRuntime.complete('legacy');
    expect(JSON.parse(legacyStore.get(FOCUS_SESSIONS_KEY)!)[0]).toMatchObject({
      actualFocusSeconds: 20,
      measurement: 'estimated',
    });

    // 4. Clock rollback while running (massive jump before startedAt)
    const hRollback = makeHarness({ subDir: 'rollback', durationMinutes: 10 });
    hRollback.runtime.start(hRollback.timerPayload);
    hRollback.advance(120_000);
    hRollback.setNow(hRollback.getNow() - 300_000); // before startedAt!
    const sampled = hRollback.runtime.active()[0];
    expect(sampled.remaining).toBeLessThanOrEqual(600_000);
    expect(sampled.remaining).toBeGreaterThanOrEqual(0);
    hRollback.runtime.toggle(hRollback.timerPayload.timerId);
    const savedState = JSON.parse(fs.readFileSync(hRollback.filePath, 'utf8'));
    expect(isFocusState(savedState)).toBe(true);
    hRollback.runtime.complete(hRollback.timerPayload.timerId);
    expect(hRollback.sessions()[0].measurement).toBe('estimated');

    // 5. Small clock rollback caught on tick() before pause/complete
    const hSmall = makeHarness({ subDir: 'small-rollback', durationMinutes: 10 });
    hSmall.runtime.start(hSmall.timerPayload);
    hSmall.advance(60_000);
    hSmall.runtime.tick();
    hSmall.advance(-10_000);
    hSmall.runtime.tick();
    hSmall.advance(20_000);
    hSmall.runtime.complete(hSmall.timerPayload.timerId);
    expect(hSmall.sessions()[0].measurement).toBe('estimated');
  });

  it('M04-3: rollback during offline exit while running clamps remaining and marks estimated', () => {
    const h = makeHarness({ durationMinutes: 10 });
    h.runtime.start(h.timerPayload);
    h.advance(120_000);
    h.runtime.toggle(h.timerPayload.timerId); // persist remaining = 480s
    h.runtime.toggle(h.timerPayload.timerId); // resume running
    h.setNow(h.getNow() - 240_000); // jump back before startedAt while offline
    const reopened = h.reload();
    expect(reopened.active()).toHaveLength(1);
    expect(reopened.active()[0].remaining).toBeLessThanOrEqual(480_000);
    expect(reopened.active()[0].remaining).toBeGreaterThanOrEqual(0);
    reopened.complete(h.timerPayload.timerId);
    expect(h.sessions()[0].measurement).toBe('estimated');
  });

  it('M04-3: Android start proceeds even when notification permissions are denied or throw', async () => {
    vi.resetModules();
    const checkPermissions = vi.fn().mockRejectedValue(new Error('permission service denied'));
    const requestPermissions = vi.fn().mockResolvedValue({ display: 'denied' });
    const nativeTimerOp = vi.fn(async (_action: string, timerId: string) => [{
      timerId,
      sessionId: `sess-${timerId}`,
      duration: 120,
      remaining: 120_000,
      endTime: Date.now() + 120_000,
      isActive: true,
      isFocusMode: true,
      state: 'running',
      notificationId: 7,
      taskId: 'task-1',
      taskName: 'Focus',
      taskDate: '2026-12-23',
    }]);
    vi.doMock('@capacitor/app', () => ({ App: { addListener: vi.fn(async () => ({ remove: vi.fn() })) } }));
    vi.doMock('@capacitor/local-notifications', () => ({ LocalNotifications: { checkPermissions, requestPermissions } }));
    vi.doMock('./services/nativeRuntime', () => ({
      nativeTimerOperation: nativeTimerOp,
      refreshNativeTimers: vi.fn(async () => []),
      isNativeStorageReady: vi.fn(() => true),
    }));
    const { NativePomodoroManager } = await import('./services/nativePomodoro');
    const manager = new NativePomodoroManager(vi.fn());
    const started = await manager.start({
      timerId: 'android-denied',
      duration: 120,
      isFocusMode: true,
      notificationsEnabled: true,
      taskId: 'task-1',
      taskName: 'Focus',
      taskDate: '2026-12-23',
    });
    expect(checkPermissions).toHaveBeenCalledTimes(1);
    expect(nativeTimerOp).toHaveBeenCalledTimes(1);
    expect(started.isActive).toBe(true);

    // Also cover prompt -> user selects 'denied' path.
    checkPermissions.mockResolvedValueOnce({ display: 'prompt' });
    const startedDenied = await manager.start({
      timerId: 'android-denied-prompt',
      duration: 120,
      isFocusMode: true,
      notificationsEnabled: true,
      taskId: 'task-1',
      taskName: 'Focus',
      taskDate: '2026-12-23',
    });
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(startedDenied.isActive).toBe(true);
    await manager.dispose();
  });

  it('M04-3/4 (review1 fixes): forward jump, restart rollback, offline IDs/timestamps, expired pause, late complete, legacy paused rollback', () => {
    const base = 1_000_000;
    // Forward clock jump +1 day -> estimated, endedAt capped at deadline
    const hFwd = makeHarness({ subDir: 'fwd', startNow: base, durationMinutes: 10 });
    hFwd.runtime.start(hFwd.timerPayload);
    hFwd.advance(1000);
    hFwd.runtime.tick();
    hFwd.advance(86_400_000);
    hFwd.runtime.tick();
    expect(hFwd.sessions()[0]).toMatchObject({ actualFocusSeconds: 600, endedAt: base + 600_000, measurement: 'estimated' });

    // Restart after small rollback (+60s tick persisted -> restart at +50s -> complete)
    const hRestartRoll = makeHarness({ subDir: 'restart-roll', startNow: base, durationMinutes: 10 });
    hRestartRoll.runtime.start(hRestartRoll.timerPayload);
    hRestartRoll.advance(60_000);
    hRestartRoll.runtime.tick();
    hRestartRoll.advance(-10_000);
    const restartedRoll = hRestartRoll.reload();
    restartedRoll.complete(hRestartRoll.timerPayload.timerId);
    expect(hRestartRoll.sessions()[0].measurement).toBe('estimated');

    // Offline recovery preserves original sessionId, startedAt, and deadline endedAt
    const hOffline = makeHarness({ subDir: 'offline-id', startNow: base, durationMinutes: 10 });
    const startedOffline = hOffline.runtime.start(hOffline.timerPayload);
    hOffline.advance(900_000);
    const reopenedOffline = hOffline.reload();
    hOffline.advance(60_000);
    reopenedOffline.resolve(reopenedOffline.recoveries()[0].recoveryId, 'complete');
    expect(hOffline.sessions()[0]).toMatchObject({
      id: startedOffline.sessionId,
      startedAt: base,
      endedAt: base + 600_000,
      actualFocusSeconds: 600,
      measurement: 'estimated',
    });

    // Expired pause completes naturally instead of leaving a 0s paused timer
    const hExpPause = makeHarness({ subDir: 'exp-pause', startNow: base, durationMinutes: 10 });
    hExpPause.runtime.start(hExpPause.timerPayload);
    hExpPause.advance(605_000);
    hExpPause.runtime.toggle(hExpPause.timerPayload.timerId);
    expect(hExpPause.runtime.active()).toHaveLength(0);
    expect(hExpPause.sessions()[0]).toMatchObject({ actualFocusSeconds: 600, endedAt: base + 600_000, measurement: 'measured' });

    // Estimated late complete caps endedAt at rolled-back deadline
    const hEstLate = makeHarness({ subDir: 'est-late', startNow: base, durationMinutes: 10 });
    hEstLate.runtime.start(hEstLate.timerPayload);
    hEstLate.advance(-120_000);
    hEstLate.runtime.tick();
    hEstLate.advance(605_000);
    hEstLate.runtime.tick();
    expect(hEstLate.sessions()[0]).toMatchObject({ endedAt: base + 480_000, measurement: 'estimated' });

    // Legacy paused record without lastObservedAt completed before startedAt -> estimated
    const legDir = path.join(root, 'legacy-paused-roll');
    fs.mkdirSync(legDir, { recursive: true });
    const legStore = new AppDataStore({ filePath: path.join(legDir, 'app-data.json'), logger: { error: () => undefined } });
    const legPath = path.join(legDir, 'pomodoro-state.json');
    fs.writeFileSync(legPath, JSON.stringify([{
      ...hFwd.timerPayload, startedAt: base, isActive: false, endTime: base + 600_000, remaining: 480_000,
    }]));
    const legRt = new DurableFocusRuntime({ filePath: legPath, store: legStore, now: () => base - 60_000 });
    legRt.initialize();
    legRt.complete(hFwd.timerPayload.timerId);
    expect(JSON.parse(legStore.get(FOCUS_SESSIONS_KEY)!)[0].measurement).toBe('estimated');
  });

  it('M04-2/4 (review1 fixes): Android freezeCompletion normalizes deadline race and freezes legacy requestedAt', async () => {
    vi.resetModules();
    vi.doUnmock('./services/nativeRuntime');
    const requests: any[] = [];
    const native = {
      load: vi.fn(),
      timer: vi.fn(async (req: unknown) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        throw new Error('simulated failure');
      }),
    };
    vi.doMock('@capacitor/core', () => ({ registerPlugin: () => native, Capacitor: { isNativePlatform: () => false } }));
    const api = await import('./services/nativeRuntime');
    const base = 1_000_000;
    const entries = { mylifeos_daily_logs: JSON.stringify({ '2026-12-23': { date: '2026-12-23', tasks: [{ id: 't', name: 'T', date: '2026-12-23', status: 'scheduled', priority: 'none', origin: 'manual', durationMinutes: 10 }] } }) };

    // 1ms past deadline -> endedAt capped at exact deadline (matches alarm completion)
    native.load.mockResolvedValue({ revision: 1, entries, sessions: [{ timerId: 'f', sessionId: 's', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, startedAt: base, lastObservedAt: base, measurement: 'measured', endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 600_001);
    await expect(api.nativeTimerOperation('complete', 'f')).rejects.toThrow();
    expect(requests.at(-1).completion).toMatchObject({ endedAt: base + 600_000, actualFocusSeconds: 600, measurement: 'measured' });

    // Legacy missing startedAt still freezes requestedAt and estimated completion
    native.load.mockResolvedValue({ revision: 1, entries, sessions: [{ timerId: 'f', sessionId: 's-leg', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 120_000);
    await expect(api.nativeTimerOperation('complete', 'f')).rejects.toThrow();
    expect(requests.at(-1).requestedAt).toBe(base + 120_000);
    expect(requests.at(-1).completion).toMatchObject({ actualFocusSeconds: 120, measurement: 'estimated' });

    // Legacy missing BOTH startedAt AND sessionId still freezes requestedAt & completion (without id)
    native.load.mockResolvedValue({ revision: 1, entries, sessions: [{ timerId: 'f', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 120_000);
    await expect(api.nativeTimerOperation('complete', 'f')).rejects.toThrow();
    expect(requests.at(-1).requestedAt).toBe(base + 120_000);
    expect(requests.at(-1).completion.id).toBeUndefined();
    expect(requests.at(-1).completion).toMatchObject({ actualFocusSeconds: 120, measurement: 'estimated' });

    // D-1ms manual complete vs authoritative alarm completion at exact deadline D converges cleanly
    const alarmSaved = [{
      id: 's', timerId: 'f', taskId: 't', taskDate: '2026-12-23', taskName: 'T',
      priority: 'none', plannedSeconds: 600, actualFocusSeconds: 600,
      startedAt: base, endedAt: base + 600_000, result: 'completed', measurement: 'measured',
    }];
    native.load.mockResolvedValueOnce({ revision: 1, entries, sessions: [{ timerId: 'f', sessionId: 's', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, startedAt: base, lastObservedAt: base, measurement: 'measured', endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] })
      .mockResolvedValue({ revision: 2, entries: { ...entries, mylifeos_focus_sessions: JSON.stringify(alarmSaved) }, sessions: [{ timerId: 'f', sessionId: 's', state: 'completed', isActive: false, isFocusMode: true, duration: 600, remaining: 0, startedAt: base, endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23', actualFocusMinutes: 10 }] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 599_999);
    await expect(api.nativeTimerOperation('complete', 'f')).rejects.toThrow();
    await api.retryNativeWrites();
    expect(api.getNativeStatus()).toMatchObject({ state: 'saved', hasPending: false });

    // Forward jump >60s stop marks estimated (matches Windows stop parity)
    native.load.mockResolvedValue({ revision: 1, entries, sessions: [{ timerId: 'f', sessionId: 's-stop', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, startedAt: base, lastObservedAt: base, measurement: 'measured', endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 660_001);
    await expect(api.nativeTimerOperation('stop', 'f')).rejects.toThrow();
    expect(requests.at(-1).completion).toMatchObject({ result: 'stopped', measurement: 'estimated' });

    // Late stop at D+1ms after alarm completed at D (and stop removed session) converges cleanly on retry
    native.load.mockResolvedValueOnce({ revision: 1, entries, sessions: [{ timerId: 'f', sessionId: 's', state: 'running', isActive: true, isFocusMode: true, duration: 600, remaining: 600_000, startedAt: base, lastObservedAt: base, measurement: 'measured', endTime: base + 600_000, notificationId: 1, taskId: 't', taskName: 'T', taskDate: '2026-12-23' }] })
      .mockResolvedValue({ revision: 3, entries: { ...entries, mylifeos_focus_sessions: JSON.stringify(alarmSaved) }, sessions: [] });
    await api.bootstrapNativeStorage([]);
    vi.spyOn(Date, 'now').mockReturnValue(base + 600_001);
    await expect(api.nativeTimerOperation('stop', 'f')).rejects.toThrow();
    await api.retryNativeWrites();
    expect(api.getNativeStatus()).toMatchObject({ state: 'saved', hasPending: false });
  });

  it('M04-1/2 (review2 fixes): Web early-complete failure freezes 2 min, expired pause finishes, and StrictMode unmounts cleanly', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot: Root = createRoot(container);
    const task: Task = {
      id: 'web-r2-task', name: 'Web R2', priority: 'none', origin: 'manual',
      status: 'scheduled', date: '2026-12-23', durationMinutes: 10,
    };
    const onComplete = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    try {
      // StrictMode mount -> run 120s -> early complete fails -> wait 490s + focus -> retry still saves 2 min
      await act(async () => {
        reactRoot.render(
          <React.StrictMode>
            <LanguageProvider>
              <PomodoroTimer task={task} onClose={vi.fn()} onComplete={onComplete} onSessionStateChange={vi.fn()} />
            </LanguageProvider>
          </React.StrictMode>,
        );
      });
      const primary = () => container.querySelector('.motion-focus-primary') as HTMLButtonElement;
      const secondary = () => container.querySelector('.motion-secondary') as HTMLButtonElement;
      await act(async () => { primary().click(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      await act(async () => { secondary().click(); });
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onComplete).toHaveBeenNthCalledWith(1, task, 2);
      expect(container.querySelector('[role="alert"]')).not.toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(490_000); });
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(onComplete).toHaveBeenCalledTimes(1); // stale tick must NOT fire break/complete
      await act(async () => { primary().click(); });
      expect(onComplete).toHaveBeenCalledTimes(2);
      expect(onComplete).toHaveBeenNthCalledWith(2, task, 2);
    } finally {
      await act(async () => { reactRoot.unmount(); });
      container.remove();
      vi.useRealTimers();
    }
    // StrictMode unmount must have released active browser registration
    expect((await electronIPC.getActiveTimers()).length).toBe(0);
  });

  it('M04-1/2 (review2 fixes): Web expired pause completes instead of resetting to 600s', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot: Root = createRoot(container);
    const onComplete = vi.fn(async () => true);
    const task: Task = {
      id: 'web-exp-pause', name: 'Web Exp Pause', priority: 'none', origin: 'manual',
      status: 'scheduled', date: '2026-12-23', durationMinutes: 10,
    };
    try {
      await act(async () => {
        reactRoot.render(
          <LanguageProvider>
            <PomodoroTimer task={task} onClose={vi.fn()} onComplete={onComplete} onSessionStateChange={vi.fn()} />
          </LanguageProvider>,
        );
      });
      const primary = () => container.querySelector('.motion-focus-primary') as HTMLButtonElement;
      const startNow = 1_000_000;
      vi.spyOn(Date, 'now').mockReturnValue(startNow);
      await act(async () => { primary().click(); });
      // Wall clock jumps past deadline without local interval firing
      vi.spyOn(Date, 'now').mockReturnValue(startNow + 605_000);
      await act(async () => { primary().click(); });
      // Should advance to break (not reset to 600s focus)
      expect(container.textContent).toContain('休息');
    } finally {
      await act(async () => { reactRoot.unmount(); });
      container.remove();
      vi.useRealTimers();
    }
  });

  it('M04-1/2 (review1 fixes): Web pause stops ticking, resumed focus keeps full duration, and Web guards block mutations', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot: Root = createRoot(container);
    const onComplete = vi.fn(async () => true);
    const task: Task = {
      id: 'web-guard-task',
      name: 'Web Guard',
      priority: 'none',
      origin: 'manual',
      status: 'scheduled',
      date: '2026-12-23',
      durationMinutes: 10,
    };
    try {
      saveAllDailyLogs({ [task.date]: { date: task.date, tasks: [task] } });
      const point = createRecoveryPoint('pre-import', { force: true })!;
      await act(async () => {
        reactRoot.render(
          <LanguageProvider>
            <PomodoroTimer task={task} onClose={vi.fn()} onComplete={onComplete} onSessionStateChange={vi.fn()} />
          </LanguageProvider>,
        );
      });
      const primary = () => container.querySelector('.motion-focus-primary') as HTMLButtonElement;
      const secondary = () => container.querySelector('.motion-secondary') as HTMLButtonElement;

      // Start and run 120s
      await act(async () => { primary().click(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
      expect((await electronIPC.getActiveTimers()).length).toBe(1);
      expect(() => deleteTaskForToday(task.id, task.date)).toThrow();
      expect(() => rescheduleManualTask(task.id, task.date, '2026-12-24')).toThrow();
      expect(() => restoreDeletedTask(task)).toThrow();
      expect((await restoreRecoveryPoint(point.id)).ok).toBe(false);
      expect((await importDataJSON(point.backupJson)).ok).toBe(false);

      // Pause 60s, fire window focus -> must NOT advance elapsed or trigger break
      await act(async () => { primary().click(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      await act(async () => { window.dispatchEvent(new Event('focus')); });
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect((await electronIPC.getActiveTimers()).length).toBe(1);
      expect(() => deleteTaskForToday(task.id, task.date)).toThrow();
      expect(() => rescheduleManualTask(task.id, task.date, '2026-12-24')).toThrow();
      expect((await restoreRecoveryPoint(point.id)).ok).toBe(false);
      expect((await importDataJSON(point.backupJson)).ok).toBe(false);

      // Resume remaining 480s to natural finish + skip break -> total must be full 10 min (not 8)
      await act(async () => { primary().click(); });
      await act(async () => { await vi.advanceTimersByTimeAsync(480_000); });
      await act(async () => { secondary().click(); });
      expect(onComplete).toHaveBeenCalledWith(task, 10);
    } finally {
      vi.useRealTimers();
      act(() => { reactRoot.unmount(); });
      container.remove();
    }
  });

  it('M04-4: matches the Android synthetic sequence contract and documents Web reload boundary', () => {
    // Exact synthetic sequence shared with M04FocusRulesTest.java / M04FocusStoreTest.java
    const h = makeHarness({
      startNow: 1_766_476_800_000, // 2025-12-23T08:00:00Z
      taskDate: '2026-12-23',
      habitId: 'habit-parity',
      goalId: 'goal-parity',
      origin: 'habit',
      priority: 'P1',
      durationMinutes: 10,
    });
    h.runtime.start({
      ...h.timerPayload,
      timerId: 'm04-parity',
      duration: 600,
      taskHabitId: undefined, // verify fallback lookup from task.habitId matches Android
    });
    h.advance(120_000);
    h.runtime.toggle('m04-parity');
    h.advance(60_000);
    h.runtime.toggle('m04-parity');
    h.advance(30_000);
    h.runtime.complete('m04-parity');

    const [session] = h.sessions();
    expect(session).toMatchObject({
      timerId: 'm04-parity',
      taskId: 'task-m04',
      taskDate: '2026-12-23',
      taskHabitId: 'habit-parity',
      goalId: 'goal-parity',
      priority: 'P1',
      plannedSeconds: 600,
      actualFocusSeconds: 150,
      result: 'completed',
      measurement: 'measured',
    });
    expect(typeof session.id).toBe('string');
    expect(session.id.length).toBeGreaterThan(0);

    // Log parity payload for automated cross-platform diff against Android test output.
    console.info('[M04_WINDOWS_PARITY]' + JSON.stringify({
      timerId: session.timerId,
      taskId: session.taskId,
      taskDate: session.taskDate,
      taskHabitId: session.taskHabitId,
      goalId: session.goalId,
      priority: session.priority,
      plannedSeconds: session.plannedSeconds,
      actualFocusSeconds: session.actualFocusSeconds,
      result: session.result,
      measurement: session.measurement,
      uniqueIdPresent: Boolean(session.id),
      breakExcluded: h.sessions().length === 1,
    }));

    // Web boundary: browser timers are memory-only (no native persistence across reload).
    expect(electronIPC.getIsElectron()).toBe(false);
    expect(localStorage.getItem(KEYS.FOCUS_SESSIONS)).toBeNull();
  });

  it('M04-2: Web PomodoroTimer guards double early-complete and cleans up break timeout', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const reactRoot: Root = createRoot(container);
    const onComplete = vi.fn();
    const task: Task = {
      id: 'web-task',
      name: 'Web Focus',
      priority: 'none',
      origin: 'manual',
      status: 'scheduled',
      date: '2026-12-23',
      durationMinutes: 5,
    };
    try {
      await act(async () => {
        reactRoot.render(
          <LanguageProvider>
            <PomodoroTimer
              task={task}
              onClose={vi.fn()}
              onComplete={onComplete}
              onSessionStateChange={vi.fn()}
            />
          </LanguageProvider>,
        );
      });
      const earlyBtn = container.querySelector('[title="提前完成"]') as HTMLButtonElement;
      await act(async () => {
        earlyBtn.click();
        earlyBtn.click();
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
    } finally {
      act(() => { reactRoot.unmount(); });
      container.remove();
    }
  });
});
