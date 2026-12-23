import { createAutomaticRecoveryPoint, createRecoveryPoint, getRecoveryPoints, restoreRecoveryPoint } from './recoveryPointService';
import { KEYS, getStorageItem, setStorageItem } from './localStorageStore';
import { importDataJSON, getAllDataJSON, getProfileStats, searchTasks, updateTask } from '../storage';
import { taskOperations } from '../taskOperations';
import type { Habit, Task } from '../../types';

const habit: Habit = {
  id: 'habit-1', name: '数学', priority: 'P1', dailyQuota: 1, defaultDurationMinutes: 30,
  effectiveType: 'permanent',
};
const taskA: Task = {
  id: 'task-a', habitId: 'habit-1', origin: 'habit', name: 'Version A', priority: 'P1',
  status: 'inbox', date: '2026-12-23', durationMinutes: 30, note: 'A note',
};

const seedState = async (data?: { task?: Task; habits?: Habit[] }) => {
  await setStorageItem(KEYS.HABITS, JSON.stringify(data?.habits ?? [habit]));
  await setStorageItem(KEYS.GOALS, JSON.stringify([]));
  await setStorageItem(KEYS.DAILY_LOGS, JSON.stringify({
    '2026-12-23': { date: '2026-12-23', tasks: [data?.task ?? taskA] },
  }));
  window.dispatchEvent(new Event('mylifeos-storage-restored'));
};

describe('M03 recovery points, local-day dedupe, retention and restore invalidation', () => {
  beforeEach(() => {
    localStorage.clear();
    taskOperations.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('deduplicates automatic points by local calendar day across both local and UTC midnight boundaries', async () => {
    await seedState();
    vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 0));
    const beforeMidnight = createAutomaticRecoveryPoint();
    expect(beforeMidnight).not.toBeNull();
    expect(beforeMidnight!.reason).toBe('auto-daily');
    expect(createAutomaticRecoveryPoint()).toBeNull();

    vi.setSystemTime(new Date(2026, 11, 24, 0, 1, 0));
    const afterMidnight = createAutomaticRecoveryPoint();
    expect(afterMidnight).not.toBeNull();
    expect(getRecoveryPoints().map(point => point.id)).toEqual([afterMidnight!.id, beforeMidnight!.id]);
    // In non-UTC zones the two local midnights share a UTC date; the dedupe must use local dates.
    if (new Date(2026, 11, 23, 23, 59, 0).getTimezoneOffset() !== 0) {
      expect(beforeMidnight!.createdAt.slice(0, 10)).toBe(afterMidnight!.createdAt.slice(0, 10));
    }

    vi.setSystemTime(new Date(2026, 11, 25, 7, 59, 0));
    const beforeUtcMidnight = createAutomaticRecoveryPoint();
    expect(beforeUtcMidnight).not.toBeNull();
    vi.setSystemTime(new Date(2026, 11, 25, 8, 1, 0));
    expect(createAutomaticRecoveryPoint()).toBeNull();
    if (new Date(2026, 11, 25, 7, 59, 0).getTimezoneOffset() === -480) {
      expect(beforeUtcMidnight!.createdAt.slice(0, 10)).not.toBe(new Date(2026, 11, 25, 8, 1, 0).toISOString().slice(0, 10));
    }
    expect(getRecoveryPoints()).toHaveLength(3);
  });

  it('keeps at most seven newest points in order and counts manual pre-operation points separately from daily dedupe', async () => {
    await seedState();
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
    const auto = createAutomaticRecoveryPoint()!;
    expect(auto).not.toBeNull();
    expect(createAutomaticRecoveryPoint()).toBeNull();

    vi.setSystemTime(new Date(2026, 11, 10, 12, 5, 0));
    const preImport = createRecoveryPoint('pre-import', { force: true })!;
    expect(preImport.reason).toBe('pre-import');
    vi.setSystemTime(new Date(2026, 11, 10, 12, 10, 0));
    const preRestore = createRecoveryPoint('pre-recovery-restore', { force: true })!;
    expect(preRestore.reason).toBe('pre-recovery-restore');
    expect(createAutomaticRecoveryPoint()).toBeNull();
    expect(getRecoveryPoints().map(point => point.id)).toEqual([preRestore.id, preImport.id, auto.id]);

    const created: string[] = [];
    for (let day = 11; day <= 17; day++) {
      vi.setSystemTime(new Date(2026, 11, day, 12, 0, 0));
      const point = createAutomaticRecoveryPoint();
      expect(point).not.toBeNull();
      created.push(point!.id);
    }
    const points = getRecoveryPoints();
    expect(points).toHaveLength(7);
    expect(points.map(point => point.id)).toEqual([...created].reverse());
    expect(points.some(point => point.id === auto.id)).toBe(false);
    expect(points.every(point => point.reason === 'auto-daily')).toBe(true);
    expect(points.map(point => point.createdAt)).toEqual([...points.map(point => point.createdAt)].sort().reverse());

    vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
    const newest = createAutomaticRecoveryPoint()!;
    expect(getRecoveryPoints().map(point => point.id)).toEqual([newest.id, ...created.slice(1).reverse()]);
  });

  it('restores an old point, clears the undo stack and refreshes search and profile caches', async () => {
    await seedState();
    vi.setSystemTime(new Date(2026, 11, 23, 9, 0, 0));
    const oldPoint = createAutomaticRecoveryPoint()!;
    expect(oldPoint).not.toBeNull();

    await taskOperations.change(taskA, { date: '2026-12-23', status: 'scheduled', startTime: '10:00' }, 'schedule');
    expect(taskOperations.count).toBe(1);
    const scheduled = searchTasks({ query: 'Version A' })[0];
    expect(scheduled).toMatchObject({ status: 'scheduled', startTime: '10:00' });
    await updateTask({ ...scheduled, name: 'Version B', status: 'completed', actualFocusMinutes: 30 });
    expect(taskOperations.count).toBe(1);
    expect(searchTasks({ query: 'Version B' })).toHaveLength(1);
    expect(getProfileStats()).toMatchObject({ totalFocusMinutes: 30, completedTasks: 1 });
    expect(JSON.parse(getStorageItem(KEYS.DAILY_LOGS)!)).toMatchObject({
      '2026-12-23': { tasks: [expect.objectContaining({ name: 'Version B', status: 'completed' })] },
    });

    vi.setSystemTime(new Date(2026, 11, 23, 10, 0, 0));
    const result = await restoreRecoveryPoint(oldPoint.id);
    expect(result.ok).toBe(true);
    expect(taskOperations.count).toBe(0);
    await expect(taskOperations.undo()).rejects.toThrow('No operation to undo');
    expect(searchTasks({ query: 'Version B' })).toHaveLength(0);
    expect(searchTasks({ query: 'Version A' })[0]).toMatchObject({ status: 'inbox', name: 'Version A' });
    expect(getProfileStats()).toMatchObject({ totalFocusMinutes: 0, completedTasks: 0 });
    expect(JSON.parse(getStorageItem(KEYS.DAILY_LOGS)!)).toEqual({
      '2026-12-23': { date: '2026-12-23', tasks: [taskA] },
    });

    const points = getRecoveryPoints();
    const preRestore = points.find(point => point.reason === 'pre-recovery-restore');
    expect(preRestore).toBeDefined();
    expect(JSON.parse(preRestore!.backupJson).dailyLogs['2026-12-23'].tasks[0]).toMatchObject({
      name: 'Version B', status: 'completed', actualFocusMinutes: 30,
    });
    expect(points.some(point => point.id === oldPoint.id)).toBe(true);
    expect(JSON.parse(getAllDataJSON()).dailyLogs['2026-12-23'].tasks[0].name).toBe('Version A');
  });

  it('rejects a missing recovery point without modifying data or points', async () => {
    await seedState();
    vi.setSystemTime(new Date(2026, 11, 23, 9, 0, 0));
    const before = JSON.stringify({
      logs: getStorageItem(KEYS.DAILY_LOGS), points: getStorageItem(KEYS.RECOVERY_POINTS),
    });
    const result = await restoreRecoveryPoint('auto-daily_missing');
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Recovery point not found');
    expect(JSON.stringify({
      logs: getStorageItem(KEYS.DAILY_LOGS), points: getStorageItem(KEYS.RECOVERY_POINTS),
    })).toBe(before);
  });

  it('assigns unique addressable ids when creating multiple recovery points in the same millisecond', async () => {
    vi.setSystemTime(new Date(2026, 11, 1, 0, 0, 0));
    await seedState({ habits: [{ ...habit, id: 'A', name: 'A' }] });
    const first = createRecoveryPoint('pre-import', { force: true })!;
    await seedState({ habits: [{ ...habit, id: 'B', name: 'B' }] });
    const second = createRecoveryPoint('pre-import', { force: true })!;
    await seedState({ habits: [{ ...habit, id: 'C', name: 'C' }] });
    const third = createRecoveryPoint('pre-import', { force: true })!;

    const points = getRecoveryPoints();
    expect(points).toHaveLength(3);
    expect(new Set(points.map(point => point.id)).size).toBe(3);
    expect(new Set([first.id, second.id, third.id]).size).toBe(3);

    const restoredFirst = await restoreRecoveryPoint(first.id);
    expect(restoredFirst.ok).toBe(true);
    expect(JSON.parse(getStorageItem(KEYS.HABITS)!)[0].id).toBe('A');
    const restoredSecond = await restoreRecoveryPoint(second.id);
    expect(restoredSecond.ok).toBe(true);
    expect(JSON.parse(getStorageItem(KEYS.HABITS)!)[0].id).toBe('B');
  });

  it.each(['import', 'restore-newest', 'restore-oldest'] as const)(
    'retains forced pre-operation protection point under the 7-point cap on clock rollback (%s)',
    async mode => {
      await seedState({ habits: [{ ...habit, id: 'A', name: 'A' }] });
      for (let day = 1; day <= 7; day++) {
        vi.setSystemTime(new Date(2026, 11, day, 12, 0, 0));
        expect(createAutomaticRecoveryPoint()).not.toBeNull();
      }
      const initialPoints = getRecoveryPoints();
      expect(initialPoints).toHaveLength(7);
      const target = mode === 'restore-oldest' ? initialPoints[6] : initialPoints[0];

      await seedState({ habits: [{ ...habit, id: 'B', name: 'B' }] });
      vi.setSystemTime(new Date(2026, 10, 1, 0, 0, 0));
      const result = mode === 'import'
        ? await importDataJSON(target.backupJson)
        : await restoreRecoveryPoint(target.id);

      expect(result.ok).toBe(true);
      expect(JSON.parse(getStorageItem(KEYS.HABITS)!)[0].id).toBe('A');
      const points = getRecoveryPoints();
      expect(points).toHaveLength(7);
      expect(new Set(points.map(point => point.id)).size).toBe(7);
      const expectedReason = mode === 'import' ? 'pre-import' : 'pre-recovery-restore';
      expect(points.some(point => point.reason === expectedReason && JSON.parse(point.backupJson).habits[0].id === 'B')).toBe(true);
      if (mode === 'restore-oldest') {
        expect(points.some(point => point.id === target.id)).toBe(true);
      }
    },
  );

  it('refuses import and restore when forced recovery point is not retained on readback', async () => {
    await seedState({ habits: [{ ...habit, id: 'A', name: 'A' }] });
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0));
    const oldPoint = createAutomaticRecoveryPoint()!;
    await seedState({ habits: [{ ...habit, id: 'B', name: 'B' }] });

    const originalGetItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key === KEYS.RECOVERY_POINTS) {
        const raw = originalGetItem.call(this, key);
        if (!raw) return raw;
        const parsed = JSON.parse(raw) as Array<{ id: string }>;
        return JSON.stringify(parsed.filter(point => point.id === oldPoint.id));
      }
      return originalGetItem.call(this, key);
    });

    const importResult = await importDataJSON(oldPoint.backupJson);
    expect(importResult.ok).toBe(false);
    expect(importResult.message).toMatch(/not retained/i);
    expect(JSON.parse(getStorageItem(KEYS.HABITS)!)[0].id).toBe('B');

    const restoreResult = await restoreRecoveryPoint(oldPoint.id);
    expect(restoreResult.ok).toBe(false);
    expect(restoreResult.message).toMatch(/not retained/i);
    expect(JSON.parse(getStorageItem(KEYS.HABITS)!)[0].id).toBe('B');
  });
});
