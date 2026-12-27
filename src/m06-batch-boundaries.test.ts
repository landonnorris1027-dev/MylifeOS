import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { TaskOperations } from './services/taskOperations';
import { setActiveTaskIds } from './services/taskActivity';
import { getAllDailyLogs, getDailyLogsSnapshot, saveAllDailyLogs } from './services/storage/dailyLogRepository';
import { KEYS, getStorageItem, setStorageItem } from './services/storage/localStorageStore';
import { createRecoveryPoint, getRecoveryPoints } from './services/storage/recoveryPointService';
import { normalizeTaskPriorities } from './services/taskPriority';
import * as localStorageStore from './services/storage/localStorageStore';
import type { DailyData, Task, TaskPriority } from './types';

const SOURCE_DATE = '2026-12-23';
const TARGET_DATE = '2026-12-24';

const mulberry32 = (seed: number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const storageDigest = (key: string): string =>
  createHash('sha256').update(getStorageItem(key) ?? 'null').digest('hex');

const autoDailyPoint = () => ({
  id: 'm06-auto-daily',
  createdAt: new Date(2026, 11, 23, 12, 0, 0).toISOString(),
  reason: 'auto-daily' as const,
  habitCount: 1,
  dayCount: 2,
  backupJson: '{}',
});

const preImportPoint = () => ({
  id: 'm06-pre-import',
  createdAt: new Date(2026, 11, 22, 12, 0, 0).toISOString(),
  reason: 'pre-import' as const,
  habitCount: 1,
  dayCount: 2,
  backupJson: '{}',
});

interface Fixture {
  reschedulable: Task[];
  sourceIds: string[];
  targetIds: string[];
  completedTask: Task;
  habitTask: Task;
  activeTask: Task;
  targetHabit: Task;
  fixedBlocker: Task;
}

const buildFixture = (): Fixture => {
  const rand = mulberry32(20261223);
  const logs: Record<string, DailyData> = {};
  const ensureDay = (date: string) => {
    if (!logs[date]) logs[date] = { date, tasks: [] };
    return logs[date];
  };
  const priorities: TaskPriority[] = ['P1', 'P2', 'P3', 'none'];
  const source = ensureDay(SOURCE_DATE);

  for (let i = 0; i < 500; i += 1) {
    source.tasks.push({
      id: `m06-resched-${i}`,
      name: `M06 reschedulable ${i}`,
      origin: 'manual',
      priority: priorities[Math.floor(rand() * priorities.length)],
      status: i === 0 || i === 1 ? 'scheduled' : 'inbox',
      date: SOURCE_DATE,
      startTime: i === 0 ? '07:00' : i === 1 ? '10:30' : undefined,
      durationMinutes: 15 + (i % 4) * 5,
      goalId: i % 2 === 0 ? 'goal-a' : 'goal-b',
      note: `m06-note-${i}`,
    });
  }
  source.tasks.push({
    id: 'm06-fixed-blocker',
    name: 'M06 fixed blocker',
    origin: 'habit',
    habitId: 'habit-1',
    priority: 'P2',
    status: 'scheduled',
    date: SOURCE_DATE,
    startTime: '10:00',
    durationMinutes: 60,
    goalId: 'goal-a',
  });
  source.tasks.push({
    id: 'm06-source-completed',
    name: 'M06 completed task',
    origin: 'manual',
    priority: 'P1',
    status: 'completed',
    date: SOURCE_DATE,
    durationMinutes: 20,
  });
  source.tasks.push({
    id: 'm06-source-habit',
    name: 'M06 habit task',
    origin: 'habit',
    habitId: 'habit-1',
    priority: 'P1',
    status: 'inbox',
    date: SOURCE_DATE,
    durationMinutes: 25,
  });
  source.tasks.push({
    id: 'm06-source-active',
    name: 'M06 active task',
    origin: 'manual',
    priority: 'none',
    status: 'inbox',
    date: SOURCE_DATE,
    durationMinutes: 25,
  });

  const target = ensureDay(TARGET_DATE);
  target.tasks.push({
    id: 'm06-target-existing-0',
    name: 'M06 target existing',
    origin: 'manual',
    priority: 'P3',
    status: 'inbox',
    date: TARGET_DATE,
    durationMinutes: 30,
  });
  target.tasks.push({
    id: 'm06-target-habit',
    name: 'M06 target habit',
    origin: 'habit',
    habitId: 'habit-1',
    priority: 'P2',
    status: 'inbox',
    date: TARGET_DATE,
    durationMinutes: 25,
    goalId: 'goal-b',
  });

  for (let i = 0; i < 240; i += 1) {
    const year = 2021 + Math.floor(rand() * 4);
    const month = 1 + Math.floor(rand() * 12);
    const dayOfMonth = 1 + Math.floor(rand() * 28);
    const date = `${year}-${String(month).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
    if (date === SOURCE_DATE || date === TARGET_DATE) continue;
    const habit = rand() < 0.5;
    ensureDay(date).tasks.push({
      id: `m06-extra-${i}`,
      name: `M06 extra ${i}`,
      origin: habit ? 'habit' : 'manual',
      habitId: habit ? 'habit-1' : undefined,
      priority: habit ? priorities[Math.floor(rand() * 3)] : 'P1',
      status: rand() < 0.3 ? 'completed' : 'inbox',
      date,
      durationMinutes: [15, 20, 25, 30][Math.floor(rand() * 4)],
      note: i % 3 === 0 ? `m06-extra-note-${i}` : undefined,
    });
  }

  saveAllDailyLogs(logs);
  const snapshot = getDailyLogsSnapshot();
  const sourceTasks = snapshot[SOURCE_DATE].tasks;
  const reschedulable = sourceTasks.filter(task => task.id.startsWith('m06-resched-'));
  const find = (list: Task[], id: string) => list.find(task => task.id === id)!;
  return {
    reschedulable,
    sourceIds: sourceTasks.map(task => task.id),
    targetIds: snapshot[TARGET_DATE].tasks.map(task => task.id),
    completedTask: find(sourceTasks, 'm06-source-completed'),
    habitTask: find(sourceTasks, 'm06-source-habit'),
    activeTask: find(sourceTasks, 'm06-source-active'),
    targetHabit: find(snapshot[TARGET_DATE].tasks, 'm06-target-habit'),
    fixedBlocker: find(sourceTasks, 'm06-fixed-blocker'),
  };
};

const sortedIds = (tasks: Task[]) => tasks.map(task => task.id).sort();

describe('M06 batch boundaries', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12, 0, 0));
    localStorage.clear();
    setActiveTaskIds([]);
  });

  afterEach(() => {
    setActiveTaskIds([]);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('rejects a whole 100 or 500 item batch when the tail item is completed, a habit or active', async () => {
    const fixture = buildFixture();
    setStorageItem(KEYS.RECOVERY_POINTS, JSON.stringify([preImportPoint()]));
    const logsBefore = storageDigest(KEYS.DAILY_LOGS);
    const pointsBefore = storageDigest(KEYS.RECOVERY_POINTS);
    const pointCountBefore = getRecoveryPoints().length;
    const ops = new TaskOperations();

    for (const size of [100, 500]) {
      const legal = fixture.reschedulable.slice(0, size);
      const cases: Array<{ batch: Task[]; message: string; activeId?: string }> = [
        { batch: [...legal, fixture.completedTask], message: 'Only unfinished manual tasks can move to another date' },
        { batch: [...legal, fixture.habitTask], message: 'Only unfinished manual tasks can move to another date' },
        { batch: [...legal, fixture.activeTask], message: 'End the active or paused session before changing this task.', activeId: fixture.activeTask.id },
      ];
      for (const testCase of cases) {
        if (testCase.activeId) setActiveTaskIds([testCase.activeId]);
        try {
          await expect(ops.reschedule(testCase.batch, TARGET_DATE)).rejects.toThrow(testCase.message);
        } finally {
          setActiveTaskIds([]);
        }
        expect(ops.count).toBe(0);
        expect(storageDigest(KEYS.DAILY_LOGS)).toBe(logsBefore);
        expect(storageDigest(KEYS.RECOVERY_POINTS)).toBe(pointsBefore);
        expect(getRecoveryPoints()).toHaveLength(pointCountBefore);
      }
    }
  });

  it('moves 500 tasks atomically and undo restores ids, fields, priority and conflict fallback', async () => {
    const fixture = buildFixture();
    setStorageItem(KEYS.RECOVERY_POINTS, '[]');
    const batch = fixture.reschedulable;
    const batchIds = new Set(batch.map(task => task.id));
    const beforeById = new Map(batch.map(task => [task.id, task]));
    const ops = new TaskOperations();

    await ops.reschedule(batch, TARGET_DATE);
    expect(ops.count).toBe(1);
    expect(getRecoveryPoints()).toHaveLength(1);

    const movedSnapshot = getDailyLogsSnapshot();
    expect(sortedIds(movedSnapshot[SOURCE_DATE].tasks)).toEqual(
      fixture.sourceIds.filter(id => !batchIds.has(id)).sort(),
    );
    expect(sortedIds(movedSnapshot[TARGET_DATE].tasks)).toEqual(
      [...fixture.targetIds, ...batch.map(task => task.id)].sort(),
    );
    expect(movedSnapshot[TARGET_DATE].tasks).toHaveLength(fixture.targetIds.length + 500);
    expect(movedSnapshot[SOURCE_DATE].tasks).toHaveLength(fixture.sourceIds.length - 500);

    const movedById = new Map(movedSnapshot[TARGET_DATE].tasks.map(task => [task.id, task]));
    for (const before of batch) {
      const moved = movedById.get(before.id)!;
      expect(moved).toMatchObject({
        id: before.id,
        date: TARGET_DATE,
        status: 'inbox',
        priority: 'none',
        goalId: before.goalId,
        note: before.note,
        durationMinutes: before.durationMinutes,
      });
      expect(moved.startTime).toBeUndefined();
    }
    expect(movedById.get('m06-target-habit')).toMatchObject({ priority: 'P2', habitId: 'habit-1' });
    expect(movedSnapshot[SOURCE_DATE].tasks.find(task => task.id === fixture.fixedBlocker.id)).toMatchObject({
      status: 'scheduled',
      startTime: '10:00',
      priority: 'P2',
    });

    expect(await ops.undo()).toBe('inbox');
    expect(ops.count).toBe(0);
    expect(getRecoveryPoints()).toHaveLength(1);

    const restoredSnapshot = getDailyLogsSnapshot();
    expect(sortedIds(restoredSnapshot[SOURCE_DATE].tasks)).toEqual([...fixture.sourceIds].sort());
    expect(sortedIds(restoredSnapshot[TARGET_DATE].tasks)).toEqual([...fixture.targetIds].sort());
    expect(restoredSnapshot[SOURCE_DATE].tasks).toHaveLength(fixture.sourceIds.length);
    expect(restoredSnapshot[TARGET_DATE].tasks).toHaveLength(fixture.targetIds.length);

    const restoredById = new Map(restoredSnapshot[SOURCE_DATE].tasks.map(task => [task.id, task]));
    expect(restoredById.get('m06-resched-0')).toMatchObject({
      status: 'scheduled',
      startTime: '07:00',
      date: SOURCE_DATE,
      priority: 'none',
      goalId: beforeById.get('m06-resched-0')!.goalId,
      note: beforeById.get('m06-resched-0')!.note,
      durationMinutes: beforeById.get('m06-resched-0')!.durationMinutes,
    });
    expect(restoredById.get('m06-resched-1')).toMatchObject({
      status: 'inbox',
      date: SOURCE_DATE,
      priority: 'none',
    });
    expect(restoredById.get('m06-resched-1')!.startTime).toBeUndefined();
    expect(restoredById.get('m06-resched-250')).toMatchObject({
      status: 'inbox',
      date: SOURCE_DATE,
      priority: 'none',
    });
    expect(restoredById.get(fixture.fixedBlocker.id)).toMatchObject({
      status: 'scheduled',
      startTime: '10:00',
      priority: 'P2',
    });
    expect(restoredSnapshot[TARGET_DATE].tasks.find(task => task.id === 'm06-target-habit')).toMatchObject({
      priority: 'P2',
      habitId: 'habit-1',
    });
  });

  it('rejects undo without changing logs when a task in the batch changed position externally', async () => {
    const fixture = buildFixture();
    setStorageItem(KEYS.RECOVERY_POINTS, '[]');
    const ops = new TaskOperations();
    await ops.reschedule(fixture.reschedulable, TARGET_DATE);

    const logs = getAllDailyLogs();
    const changed = logs[TARGET_DATE].tasks.find(task => task.id === fixture.reschedulable[499].id)!;
    changed.status = 'scheduled';
    changed.startTime = '08:00';
    saveAllDailyLogs(logs);

    const logsBefore = storageDigest(KEYS.DAILY_LOGS);
    const pointsBefore = storageDigest(KEYS.RECOVERY_POINTS);
    const pointCountBefore = getRecoveryPoints().length;
    await expect(ops.undo()).rejects.toThrow('A later task change prevents this undo');
    expect(ops.count).toBe(1);
    expect(storageDigest(KEYS.DAILY_LOGS)).toBe(logsBefore);
    expect(storageDigest(KEYS.RECOVERY_POINTS)).toBe(pointsBefore);
    expect(getRecoveryPoints()).toHaveLength(pointCountBefore);
  });

  it('short-circuits auto-daily recovery points without reading daily logs when today already has one', () => {
    buildFixture();
    setStorageItem(KEYS.RECOVERY_POINTS, JSON.stringify([autoDailyPoint()]));
    const logsBefore = storageDigest(KEYS.DAILY_LOGS);
    const pointsBefore = storageDigest(KEYS.RECOVERY_POINTS);
    const spy = vi.spyOn(localStorageStore, 'getStorageItem');

    expect(createRecoveryPoint('auto-daily')).toBeNull();
    const keys = spy.mock.calls.map(([key]) => key);
    expect(keys).toContain(KEYS.RECOVERY_POINTS);
    expect(keys).not.toContain(KEYS.DAILY_LOGS);
    expect(keys.every(key => key === KEYS.RECOVERY_POINTS)).toBe(true);
    expect(storageDigest(KEYS.DAILY_LOGS)).toBe(logsBefore);
    expect(storageDigest(KEYS.RECOVERY_POINTS)).toBe(pointsBefore);
  });

  it('normalizes task priorities with structural sharing and returns the original logs when unchanged', () => {
    const legacy: Task = {
      id: 'legacy',
      name: 'Legacy manual',
      priority: 'P1',
      status: 'inbox',
      date: '2026-10-01',
      durationMinutes: 25,
      origin: 'manual',
    };
    const habit: Task = {
      id: 'habit',
      name: 'Habit',
      priority: 'P2',
      status: 'inbox',
      date: '2026-10-01',
      durationMinutes: 25,
      origin: 'habit',
      habitId: 'habit-1',
    };
    const stableDay: DailyData = { date: '2026-10-02', tasks: [habit] };
    const mixedLogs: Record<string, DailyData> = {
      '2026-10-01': { date: '2026-10-01', tasks: [legacy, habit] },
      '2026-10-02': stableDay,
    };

    const normalized = normalizeTaskPriorities(mixedLogs);
    expect(normalized).not.toBe(mixedLogs);
    expect(normalized['2026-10-02']).toBe(stableDay);
    expect(normalized['2026-10-02'].tasks).toBe(stableDay.tasks);
    expect(normalized['2026-10-01']).not.toBe(mixedLogs['2026-10-01']);
    expect(normalized['2026-10-01'].tasks).not.toBe(mixedLogs['2026-10-01'].tasks);
    expect(normalized['2026-10-01'].tasks[0]).toEqual({ ...legacy, priority: 'none' });
    expect(normalized['2026-10-01'].tasks[1]).toBe(habit);
    expect(legacy.priority).toBe('P1');

    const cleanLogs: Record<string, DailyData> = {
      '2026-10-02': stableDay,
      '2026-10-03': { date: '2026-10-03', tasks: [{ ...habit, id: 'habit-2' }] },
    };
    expect(normalizeTaskPriorities(cleanLogs)).toBe(cleanLogs);
  });
});
