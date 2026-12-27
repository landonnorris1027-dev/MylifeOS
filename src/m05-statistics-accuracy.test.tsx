import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DesktopFocusStats from './components/DesktopFocusStats';
import FocusCharts from './components/FocusCharts';
import ContributionGraph from './components/ContributionGraph';
import { LanguageProvider } from './contexts/LanguageContext';
import { completedFocusDistribution } from './components/completedFocusSummary';
import { dailyFocusStacks, focusHistoryBuckets } from './components/focusChartData';
import { FocusSession } from './main/focus-session';
import {
  FocusReport,
  focusHistoryRanges,
  focusPeriodRange,
  getFocusHistoryReport,
  getFocusSessions,
  getMeasuredMinutesByDate,
  getMeasuredSecondsByDate,
  summarizeFocus,
} from './services/focusReports';
import { TaskOperations } from './services/taskOperations';
import { setActiveTaskIds } from './services/taskActivity';
import {
  formatDateLocal,
  getAllDataJSON,
  getGoals,
  getHabits,
  importDataJSON,
  saveGoals,
  updateHabit,
  updateTask,
} from './services/storage';
import {
  getAllDailyLogs,
  getCompletedMinutesByDate,
  saveAllDailyLogs,
} from './services/storage/dailyLogRepository';
import { KEYS, setStorageItem } from './services/storage/localStorageStore';
import { DailyData, Goal, Habit, Task, TaskStatus } from './types';

const day = (date: string, tasks: Task[]): DailyData => ({ date, tasks });

const task = (id: string, date: string, overrides: Partial<Task> = {}): Task => ({
  id,
  date,
  name: id,
  priority: 'P1',
  status: 'scheduled',
  durationMinutes: 30,
  origin: 'habit',
  habitId: `habit-${id}`,
  ...overrides,
});

const session = (id: string, overrides: Partial<FocusSession> = {}): FocusSession => ({
  id,
  timerId: `timer-${id}`,
  taskId: 'task',
  taskDate: '2026-12-22',
  taskName: 'Task',
  priority: 'P1',
  goalId: 'goal-gold',
  plannedSeconds: 3600,
  actualFocusSeconds: 1200,
  startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
  endedAt: new Date(2026, 11, 22, 9, 20, 0).getTime(),
  result: 'completed',
  measurement: 'measured',
  ...overrides,
});

const resetStorage = () => {
  localStorage.clear();
  window.dispatchEvent(new Event('mylifeos-storage-replaced'));
  setActiveTaskIds([]);
};

const freezeDate = (year: number, month: number, dateOfMonth: number) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year, month - 1, dateOfMonth, 12, 0, 0));
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const renderInDom = async (ui: React.ReactElement) => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(ui);
  });
  return container;
};

const mulberry32 = (seed: number) => {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

beforeEach(() => {
  resetStorage();
  vi.useRealTimers();
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
  vi.useRealTimers();
  localStorage.clear();
  window.dispatchEvent(new Event('mylifeos-storage-replaced'));
});

describe('M05 · statistics accuracy', () => {
  it('M05-1: reconciles the hand-computed gold day across planned, measured, historical and completed-task bases', () => {
    const date = '2026-12-22';
    const taskA = task('gold-a', date, {
      name: 'Gold A',
      status: 'completed',
      durationMinutes: 60,
      actualFocusMinutes: 20,
    });
    const taskB = task('gold-b', date, {
      name: 'Gold B',
      status: 'completed',
      durationMinutes: 30,
      actualFocusMinutes: 25,
    });
    const measured = session('gold-measured', {
      taskId: 'gold-a',
      taskDate: date,
      taskName: 'Gold A',
      actualFocusSeconds: 1200,
      plannedSeconds: 3600,
      goalId: 'goal-gold',
      startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 22, 9, 20, 0).getTime(),
    });
    const estimated = session('gold-estimated', {
      taskId: null,
      taskName: null,
      taskDate: date,
      priority: undefined,
      goalId: undefined,
      plannedSeconds: 600,
      actualFocusSeconds: 300,
      measurement: 'estimated',
      startedAt: new Date(2026, 11, 22, 10, 0, 0).getTime(),
      endedAt: new Date(2026, 11, 22, 10, 5, 0).getTime(),
    });
    const deletedEstimate = task('gold-est', date, {
      name: 'Gold historical estimate',
      status: 'deleted',
      durationMinutes: 10,
      historicalFocusMinutes: 5,
    });
    const baseLogs = { [date]: day(date, [taskA, taskB]) };
    const logsWithDeleted = { [date]: day(date, [taskA, taskB, deletedEstimate]) };

    const baseReport = summarizeFocus(baseLogs, [measured], date, date);
    expect(baseReport.days).toEqual([
      {
        date,
        plannedSeconds: 5400,
        measuredSeconds: 1200,
        historicalSeconds: 1500,
        deviationSeconds: -4200,
      },
    ]);
    expect(baseReport.measuredSeconds).toBe(1200);
    expect(baseReport.historicalSeconds).toBe(1500);

    const withEstimated = summarizeFocus(baseLogs, [measured, estimated], date, date);
    expect(withEstimated.measuredSeconds).toBe(1200);
    expect(withEstimated.historicalSeconds).toBe(1800);

    const withDeleted = summarizeFocus(logsWithDeleted, [measured], date, date);
    expect(withDeleted.days[0]).toMatchObject({
      plannedSeconds: 5400,
      measuredSeconds: 1200,
      historicalSeconds: 1800,
    });

    const fullReport = summarizeFocus(
      logsWithDeleted,
      [measured, estimated],
      date,
      date,
    );
    expect(fullReport.measuredSeconds).toBe(1200);
    expect(fullReport.historicalSeconds).toBe(2100);
    expect(fullReport.days[0]).toMatchObject({
      plannedSeconds: 5400,
      measuredSeconds: 1200,
      historicalSeconds: 2100,
    });

    setStorageItem(KEYS.DAILY_LOGS, JSON.stringify(logsWithDeleted));
    setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify([measured]));
    expect(getCompletedMinutesByDate()[date]).toBe(45);
    expect(getMeasuredSecondsByDate()[date]).toBe(1200);
    expect(getMeasuredMinutesByDate()[date]).toBe(20);
  });

  it('M05-2: resolves Monday/Sunday week, month-end, leap-day and rolling 7/30/60-day boundaries', () => {
    expect(focusPeriodRange('2026-10-05', 'week')).toEqual({
      from: '2026-10-05',
      to: '2026-10-11',
    });
    expect(focusPeriodRange('2026-10-04', 'week')).toEqual({
      from: '2026-09-28',
      to: '2026-10-04',
    });
    expect(focusPeriodRange('2026-01-31', 'rolling')).toEqual({
      from: '2026-01-25',
      to: '2026-01-31',
    });
    expect(focusPeriodRange('2026-02-28', 'rolling')).toEqual({
      from: '2026-02-22',
      to: '2026-02-28',
    });
    expect(focusPeriodRange('2024-02-29', 'week')).toEqual({
      from: '2024-02-26',
      to: '2024-03-03',
    });
    expect(focusPeriodRange('2024-02-29', 'rolling')).toEqual({
      from: '2024-02-23',
      to: '2024-02-29',
    });
    expect(focusPeriodRange('2024-03-01', 'rolling')).toEqual({
      from: '2024-02-24',
      to: '2024-03-01',
    });

    const leap30 = focusHistoryRanges('2024-02-29', '30d');
    expect(leap30).toHaveLength(30);
    expect(leap30[0]).toEqual({ from: '2024-01-31', to: '2024-01-31' });
    expect(leap30[29]).toEqual({ from: '2024-02-29', to: '2024-02-29' });
    expect(leap30.some((range) => range.from === '2024-03-01')).toBe(false);

    const leap60 = focusHistoryRanges('2024-02-29', '60d');
    expect(leap60).toHaveLength(60);
    expect(leap60[0]).toEqual({ from: '2024-01-01', to: '2024-01-01' });
    expect(leap60[59]).toEqual({ from: '2024-02-29', to: '2024-02-29' });

    const march30 = focusHistoryRanges('2024-03-01', '30d');
    expect(march30).toHaveLength(30);
    expect(march30[0]).toEqual({ from: '2024-02-01', to: '2024-02-01' });
    expect(march30[29]).toEqual({ from: '2024-03-01', to: '2024-03-01' });
    expect(march30.some((range) => range.from === '2024-02-29')).toBe(true);
    expect(march30.some((range) => range.from === '2024-01-31')).toBe(false);

    const march60 = focusHistoryRanges('2024-03-01', '60d');
    expect(march60).toHaveLength(60);
    expect(march60[0]).toEqual({ from: '2024-01-02', to: '2024-01-02' });
    expect(march60[59]).toEqual({ from: '2024-03-01', to: '2024-03-01' });
    expect(march60.some((range) => range.from === '2024-02-29')).toBe(true);
    expect(march60.some((range) => range.from === '2024-01-01')).toBe(false);

    const leapTask = task('leap', '2024-02-29', {
      status: 'completed',
      durationMinutes: 25,
    });
    const marchTask = task('march', '2024-03-01', {
      status: 'completed',
      durationMinutes: 15,
    });
    const rolling = focusPeriodRange('2024-03-01', 'rolling');
    const leapReport = summarizeFocus(
      {
        [leapTask.date]: day(leapTask.date, [leapTask]),
        [marchTask.date]: day(marchTask.date, [marchTask]),
      },
      [
        session('leap-session', {
          taskId: 'leap',
          taskDate: '2024-02-29',
          plannedSeconds: 1500,
          actualFocusSeconds: 900,
          startedAt: new Date(2024, 1, 29, 22, 0, 0).getTime(),
          endedAt: new Date(2024, 1, 29, 22, 15, 0).getTime(),
        }),
        session('march-session', {
          taskId: 'march',
          taskDate: '2024-03-01',
          plannedSeconds: 900,
          actualFocusSeconds: 600,
          startedAt: new Date(2024, 2, 1, 9, 0, 0).getTime(),
          endedAt: new Date(2024, 2, 1, 9, 10, 0).getTime(),
        }),
      ],
      rolling.from,
      rolling.to,
    );
    expect(leapReport.days.map((entry) => entry.date)).toEqual([
      '2024-02-29',
      '2024-03-01',
    ]);
    expect(leapReport.measuredSeconds).toBe(1500);
    expect(
      leapReport.days.reduce((sum, entry) => sum + entry.measuredSeconds, 0),
    ).toBe(leapReport.measuredSeconds);
  });

  it('M05-2: attributes cross-midnight sessions to taskDate, includes rolling endpoints and reconciles day sums', () => {
    const from = '2026-10-04';
    const to = '2026-10-10';
    const before = '2026-10-03';
    const after = '2026-10-11';
    const logs: Record<string, DailyData> = {
      [before]: day(before, [task('before', before)]),
      [from]: day(from, [
        task('from', from, {
          status: 'completed',
          durationMinutes: 30,
          actualFocusMinutes: 10,
        }),
      ]),
      '2026-10-06': day('2026-10-06', [
        task('inside', '2026-10-06', { durationMinutes: 20 }),
        task('legacy-done', '2026-10-06', {
          status: 'completed',
          durationMinutes: 15,
          actualFocusMinutes: undefined,
        }),
      ]),
      [to]: day(to, [task('to', to, { durationMinutes: 40 })]),
      [after]: day(after, [task('after', after)]),
    };
    const sessions = [
      session('before-s', {
        taskId: 'before',
        taskDate: before,
        plannedSeconds: 600,
        actualFocusSeconds: 300,
      }),
      session('from-s', {
        taskId: 'from',
        taskDate: from,
        plannedSeconds: 900,
        actualFocusSeconds: 600,
      }),
      session('inside-s', {
        taskId: 'inside',
        taskDate: '2026-10-06',
        plannedSeconds: 600,
        actualFocusSeconds: 300,
      }),
      session('cross-midnight', {
        taskId: 'to',
        taskDate: to,
        plannedSeconds: 1200,
        actualFocusSeconds: 900,
        startedAt: new Date(2026, 9, 10, 23, 55, 0).getTime(),
        endedAt: new Date(2026, 9, 11, 0, 10, 0).getTime(),
      }),
      session('inside-estimate', {
        taskId: null,
        taskName: null,
        taskDate: '2026-10-06',
        priority: undefined,
        goalId: undefined,
        plannedSeconds: 600,
        actualFocusSeconds: 300,
        measurement: 'estimated',
      }),
      session('after-s', {
        taskId: 'after',
        taskDate: after,
        plannedSeconds: 600,
        actualFocusSeconds: 400,
      }),
    ];

    const report = summarizeFocus(logs, sessions, from, to);
    expect(report.tasks.map((entry) => entry.id)).toEqual([
      'from',
      'inside',
      'legacy-done',
      'to',
    ]);
    expect(report.sessions.map((entry) => entry.id)).toEqual([
      'from-s',
      'inside-s',
      'cross-midnight',
      'inside-estimate',
    ]);
    expect(report.measuredSeconds).toBe(1800);
    expect(report.historicalSeconds).toBe(1200);
    expect(report.days.map((entry) => entry.date)).toEqual([
      from,
      '2026-10-06',
      to,
    ]);
    expect(report.days.find((entry) => entry.date === '2026-10-11')).toBeUndefined();

    const sumMeasured = report.days.reduce((sum, entry) => sum + entry.measuredSeconds, 0);
    const sumHistorical = report.days.reduce((sum, entry) => sum + entry.historicalSeconds, 0);
    const sumPlanned = report.days.reduce((sum, entry) => sum + entry.plannedSeconds, 0);
    const sumDeviation = report.days.reduce((sum, entry) => sum + entry.deviationSeconds, 0);
    expect(sumPlanned).toBe(6300);
    expect(sumMeasured).toBe(report.measuredSeconds);
    expect(sumHistorical).toBe(report.historicalSeconds);
    expect(sumDeviation).toBe(sumMeasured - sumPlanned);
    expect(report.days.find((entry) => entry.date === to)?.measuredSeconds).toBe(900);

    const buckets = focusHistoryBuckets(report, to, '30d');
    expect(buckets).toHaveLength(30);
    const emptyDay = buckets.find((bucket) => bucket.from === '2026-10-05')!;
    expect(emptyDay).toMatchObject({
      plannedSeconds: 0,
      measuredSeconds: 0,
      historicalSeconds: 0,
      shortfallSeconds: 0,
    });
    expect(Object.values(emptyDay.stacks)).toEqual([0, 0, 0, 0, 0]);
    expect(emptyDay.sessions).toEqual([]);
    expect(buckets.find((bucket) => bucket.from === '2026-10-06')).toMatchObject({
      plannedSeconds: 2100,
      measuredSeconds: 300,
      historicalSeconds: 1200,
    });
  });

  it.each(['zh', 'en'] as const)(
    'M05-2: renders explicit no-data states and zero rows when the whole window is empty (%s)',
    async (language) => {
      freezeDate(2026, 12, 23);
      setStorageItem(KEYS.LANGUAGE, language);
      const view = await renderInDom(
        <LanguageProvider>
          <DesktopFocusStats />
        </LanguageProvider>,
      );
      expect(view.textContent).toContain(
        language === 'zh' ? '暂无实际计时' : 'No measured focus yet',
      );
      expect(view.textContent).toContain(
        language === 'zh' ? '该时段暂无实际计时' : 'No measured focus in this window',
      );
      expect(view.textContent).toContain(
        language === 'zh' ? '这个时段还没有任务记录' : 'No task records in this period',
      );
      const rows = Array.from(view.querySelectorAll('tbody tr'));
      expect(rows).toHaveLength(30);
      expect(
        Array.from(rows[0].querySelectorAll('td')).map((cell) => cell.textContent),
      ).toEqual(['0', '0', '0', '0']);
      const foot = view.querySelector('tfoot tr')!;
      expect(
        Array.from(foot.querySelectorAll('td')).map((cell) => cell.textContent),
      ).toEqual(['0', '0', '0', '0']);
      const column = view.querySelector<HTMLButtonElement>('.focus-history-column')!;
      await act(async () => column.focus());
      expect(view.querySelector('.focus-history-tooltip')?.textContent).toContain(
        language === 'zh' ? '当日暂无实际计时会话' : 'No measured sessions this day',
      );
    },
  );

  it('M05-3: keeps measured time, snapshots and origin unchanged when task, habit and goal are renamed', () => {
    freezeDate(2026, 12, 23);
    const date = '2026-12-22';
    const goal: Goal = { id: 'goal-rename', name: 'Original Goal' };
    const habit: Habit = {
      id: 'habit-rename',
      goalId: goal.id,
      name: 'Original Habit',
      priority: 'P1',
      dailyQuota: 1,
      defaultDurationMinutes: 45,
      effectiveType: 'permanent',
    };
    const original = task('task-rename', date, {
      name: 'Original Task',
      habitId: habit.id,
      goalId: goal.id,
      origin: 'habit',
      priority: 'P1',
      durationMinutes: 45,
    });
    setStorageItem(KEYS.GOALS, JSON.stringify([goal]));
    setStorageItem(KEYS.HABITS, JSON.stringify([habit]));
    setStorageItem(KEYS.DAILY_LOGS, JSON.stringify({ [date]: day(date, [original]) }));
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        session('rename-session', {
          taskId: original.id,
          taskDate: date,
          taskName: 'Original Task',
          taskHabitId: habit.id,
          goalId: goal.id,
          priority: 'P1',
          plannedSeconds: 2700,
          actualFocusSeconds: 1200,
          startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 22, 9, 20, 0).getTime(),
        }),
      ]),
    );

    const before = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );
    expect(before.measuredSeconds).toBe(1200);
    expect(before.historicalSeconds).toBe(0);
    expect(before.goalSeconds[goal.id]).toBe(1200);
    expect(before.prioritySeconds).toEqual({ P1: 1200, P2: 0, P3: 0, none: 0 });

    updateTask({ ...original, name: 'Renamed Task' });
    updateHabit({ ...habit, name: 'Renamed Habit' });
    saveGoals([{ ...goal, name: 'Renamed Goal' }]);

    const after = summarizeFocus(getAllDailyLogs(), getFocusSessions(), date, date);
    expect(after.measuredSeconds).toBe(before.measuredSeconds);
    expect(after.historicalSeconds).toBe(before.historicalSeconds);
    expect(after.goalSeconds).toEqual(before.goalSeconds);
    expect(after.prioritySeconds).toEqual(before.prioritySeconds);
    expect(after.tasks[0]).toMatchObject({
      id: original.id,
      name: 'Renamed Task',
      origin: 'habit',
      habitId: habit.id,
      goalId: goal.id,
    });
    expect(after.sessions[0]).toMatchObject({
      taskName: 'Original Task',
      goalId: goal.id,
      taskHabitId: habit.id,
      priority: 'P1',
      measurement: 'measured',
      actualFocusSeconds: 1200,
    });
    expect(getGoals()[0].name).toBe('Renamed Goal');
    expect(getHabits()[0].name).toBe('Renamed Habit');
  });

  it('M05-3: deleting completed tasks with and without measured sessions preserves statistical bases', async () => {
    freezeDate(2026, 12, 23);
    const date = '2026-12-22';
    const measuredTask = task('measured-done', date, {
      name: 'Measured done',
      status: 'completed',
      durationMinutes: 30,
      actualFocusMinutes: 20,
      origin: 'habit',
      habitId: 'habit-measured',
      goalId: 'goal-delete',
      priority: 'P2',
    });
    const legacyTask = task('legacy-done', date, {
      name: 'Legacy done',
      status: 'completed',
      durationMinutes: 25,
      actualFocusMinutes: 20,
      origin: 'habit',
      habitId: 'habit-legacy',
      priority: 'P3',
    });
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({ [date]: day(date, [measuredTask, legacyTask]) }),
    );
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        session('delete-session', {
          taskId: measuredTask.id,
          taskDate: date,
          taskName: 'Measured done',
          priority: 'P2',
          goalId: 'goal-delete',
          plannedSeconds: 1800,
          actualFocusSeconds: 1200,
          startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 22, 9, 20, 0).getTime(),
        }),
      ]),
    );

    const before = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );
    expect(before.measuredSeconds).toBe(1200);
    expect(before.historicalSeconds).toBe(1200);
    expect(before.goalSeconds['goal-delete']).toBe(1200);

    const ops = new TaskOperations();
    const storedMeasured = getAllDailyLogs()[date].tasks.find(
      (entry) => entry.id === measuredTask.id,
    )!;
    const storedLegacy = getAllDailyLogs()[date].tasks.find(
      (entry) => entry.id === legacyTask.id,
    )!;
    await ops.change(
      storedMeasured,
      { date, status: 'deleted', startTime: storedMeasured.startTime },
      'delete',
    );
    await ops.change(
      storedLegacy,
      { date, status: 'deleted', startTime: storedLegacy.startTime },
      'delete',
    );

    const saved = getAllDailyLogs()[date].tasks;
    expect(saved.find((entry) => entry.id === measuredTask.id)).toMatchObject({
      status: 'deleted',
      origin: 'habit',
      habitId: 'habit-measured',
      goalId: 'goal-delete',
      priority: 'P2',
    });
    expect(
      saved.find((entry) => entry.id === measuredTask.id)?.historicalFocusMinutes,
    ).toBeUndefined();
    expect(saved.find((entry) => entry.id === legacyTask.id)).toMatchObject({
      status: 'deleted',
      origin: 'habit',
      habitId: 'habit-legacy',
      priority: 'P3',
      historicalFocusMinutes: 20,
    });

    const after = summarizeFocus(getAllDailyLogs(), getFocusSessions(), date, date);
    expect(after.measuredSeconds).toBe(before.measuredSeconds);
    expect(after.historicalSeconds).toBe(before.historicalSeconds);
    expect(after.goalSeconds).toEqual(before.goalSeconds);
    expect(after.sessions[0]).toMatchObject({
      taskId: measuredTask.id,
      goalId: 'goal-delete',
      priority: 'P2',
      measurement: 'measured',
    });
    expect(after.tasks.find((entry) => entry.id === legacyTask.id)?.origin).toBe(
      'habit',
    );
  });

  it('M05-3: conflict undo returns a completed deleted task to inbox without changing measured, historical, goal or origin data', async () => {
    freezeDate(2026, 12, 23);
    const date = '2026-12-22';
    const measuredTask = task('undo-completed', date, {
      name: 'Undo completed',
      status: 'completed',
      startTime: '09:00',
      durationMinutes: 30,
      actualFocusMinutes: 20,
      origin: 'habit',
      habitId: 'habit-undo',
      goalId: 'goal-undo',
      priority: 'P1',
    });
    const legacyTask = task('undo-legacy', date, {
      name: 'Undo legacy',
      status: 'completed',
      startTime: '10:00',
      durationMinutes: 25,
      actualFocusMinutes: 15,
      origin: 'habit',
      habitId: 'habit-undo-legacy',
      priority: 'P2',
    });
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({ [date]: day(date, [measuredTask, legacyTask]) }),
    );
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        session('undo-session', {
          taskId: measuredTask.id,
          taskDate: date,
          taskName: 'Undo completed',
          priority: 'P1',
          goalId: 'goal-undo',
          plannedSeconds: 1800,
          actualFocusSeconds: 1200,
          startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 22, 9, 20, 0).getTime(),
        }),
      ]),
    );

    const before = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );
    expect(before.measuredSeconds).toBe(1200);
    expect(before.historicalSeconds).toBe(900);
    expect(before.goalSeconds['goal-undo']).toBe(1200);

    const ops = new TaskOperations();
    const stored = getAllDailyLogs()[date].tasks.find(
      (entry) => entry.id === measuredTask.id,
    )!;
    await ops.change(
      stored,
      { date, status: 'deleted', startTime: stored.startTime },
      'delete',
    );
    const logs = getAllDailyLogs();
    logs[date].tasks.push(
      task('blocker', date, {
        name: 'Blocker',
        status: 'scheduled',
        startTime: '09:00',
        durationMinutes: 30,
        origin: 'habit',
        habitId: 'habit-blocker',
        priority: 'P3',
      }),
    );
    saveAllDailyLogs(logs);

    expect(await ops.undo()).toBe('inbox');
    const restored = getAllDailyLogs()[date].tasks.find(
      (entry) => entry.id === measuredTask.id,
    )!;
    expect(restored).toMatchObject({
      status: 'inbox',
      origin: 'habit',
      habitId: 'habit-undo',
      goalId: 'goal-undo',
      priority: 'P1',
    });
    expect(restored.startTime).toBeUndefined();

    const after = summarizeFocus(getAllDailyLogs(), getFocusSessions(), date, date);
    expect(after.measuredSeconds).toBe(before.measuredSeconds);
    expect(after.historicalSeconds).toBe(before.historicalSeconds);
    expect(after.goalSeconds).toEqual(before.goalSeconds);
    expect(after.sessions[0]).toMatchObject({
      goalId: 'goal-undo',
      taskName: 'Undo completed',
      priority: 'P1',
    });
  });

  it('M05-3: importing the same snapshot twice keeps measured, historical, goal and origin values invariant', async () => {
    freezeDate(2026, 12, 23);
    const date = '2026-10-12';
    const goal: Goal = { id: 'goal-import', name: 'Import Goal' };
    const habit: Habit = {
      id: 'habit-import',
      goalId: goal.id,
      name: 'Import Habit',
      priority: 'P1',
      dailyQuota: 1,
      defaultDurationMinutes: 30,
      effectiveType: 'permanent',
    };
    const importedTask = task('import-task', date, {
      name: 'Import Task',
      habitId: habit.id,
      goalId: goal.id,
      origin: 'habit',
      priority: 'P1',
      status: 'completed',
      durationMinutes: 30,
      actualFocusMinutes: 20,
    });
    const importedLegacy = task('import-legacy', date, {
      name: 'Import Legacy',
      origin: 'manual',
      priority: 'P1',
      status: 'completed',
      durationMinutes: 25,
      habitId: undefined,
      goalId: undefined,
    });
    setStorageItem(KEYS.GOALS, JSON.stringify([goal]));
    setStorageItem(KEYS.HABITS, JSON.stringify([habit]));
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({ [date]: day(date, [importedTask, importedLegacy]) }),
    );
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        session('import-measured', {
          taskId: importedTask.id,
          taskDate: date,
          taskName: 'Import Task',
          taskHabitId: habit.id,
          goalId: goal.id,
          priority: 'P1',
          plannedSeconds: 1800,
          actualFocusSeconds: 1200,
          startedAt: new Date(2026, 9, 12, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 9, 12, 9, 20, 0).getTime(),
        }),
        session('import-estimate', {
          taskId: null,
          taskName: null,
          taskDate: date,
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 600,
          actualFocusSeconds: 300,
          measurement: 'estimated',
          startedAt: new Date(2026, 9, 12, 10, 0, 0).getTime(),
          endedAt: new Date(2026, 9, 12, 10, 5, 0).getTime(),
        }),
      ]),
    );

    const before = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );
    expect(before.measuredSeconds).toBe(1200);
    expect(before.historicalSeconds).toBe(1800);
    expect(before.goalSeconds['goal-import']).toBe(1200);

    const snapshot = getAllDataJSON();
    const firstImport = await importDataJSON(snapshot);
    expect(firstImport.ok).toBe(true);
    const afterFirst = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );
    const secondImport = await importDataJSON(snapshot);
    expect(secondImport.ok).toBe(true);
    const afterSecond = summarizeFocus(
      getAllDailyLogs(),
      getFocusSessions(),
      date,
      date,
    );

    for (const report of [afterFirst, afterSecond]) {
      expect(report.measuredSeconds).toBe(before.measuredSeconds);
      expect(report.historicalSeconds).toBe(before.historicalSeconds);
      expect(report.goalSeconds).toEqual(before.goalSeconds);
      expect(report.prioritySeconds).toEqual({ P1: 1200, P2: 0, P3: 0, none: 0 });
      const restoredTask = report.tasks.find((entry) => entry.id === importedTask.id)!;
      const restoredLegacy = report.tasks.find(
        (entry) => entry.id === importedLegacy.id,
      )!;
      expect(restoredTask).toMatchObject({
        origin: 'habit',
        habitId: habit.id,
        goalId: goal.id,
      });
      expect(restoredLegacy).toMatchObject({ origin: 'manual', priority: 'none' });
      expect(report.sessions).toHaveLength(2);
      expect(report.sessions.find((entry) => entry.id === 'import-measured')).toMatchObject({
        goalId: goal.id,
        measurement: 'measured',
        actualFocusSeconds: 1200,
      });
      expect(report.sessions.find((entry) => entry.id === 'import-estimate')).toMatchObject({
        measurement: 'estimated',
        actualFocusSeconds: 300,
      });
    }
    expect(getAllDailyLogs()[date].tasks).toHaveLength(2);
    expect(getFocusSessions()).toHaveLength(2);
    expect(getGoals()[0]).toMatchObject({ id: goal.id, name: 'Import Goal' });
  });

  it('M05-3: isolates legacy manual tasks without habitId under none across reports, stacks, buckets and completed distribution', () => {
    const date = '2026-10-12';
    const logs: Record<string, DailyData> = {
      [date]: day(date, [
        task('manual-origin', date, {
          name: 'Manual origin',
          origin: 'manual',
          habitId: 'habit-ignored',
          priority: 'P1',
          status: 'completed',
          durationMinutes: 30,
        }),
        task('no-habit', date, {
          name: 'No habit',
          origin: 'habit',
          habitId: undefined,
          priority: 'P1',
          status: 'completed',
          durationMinutes: 30,
        }),
        task('habit-normal', date, {
          name: 'Habit normal',
          origin: 'habit',
          habitId: 'habit-real',
          priority: 'P2',
          status: 'completed',
          durationMinutes: 30,
        }),
      ]),
    };
    const sessions = [
      session('manual-s', {
        taskId: 'manual-origin',
        taskDate: date,
        priority: 'P1',
        goalId: 'goal-legacy',
        plannedSeconds: 1800,
        actualFocusSeconds: 600,
        startedAt: new Date(2026, 9, 12, 9, 0, 0).getTime(),
        endedAt: new Date(2026, 9, 12, 9, 10, 0).getTime(),
      }),
      session('nohabit-s', {
        taskId: 'no-habit',
        taskDate: date,
        priority: 'P1',
        goalId: 'goal-legacy',
        plannedSeconds: 1800,
        actualFocusSeconds: 600,
        startedAt: new Date(2026, 9, 12, 10, 0, 0).getTime(),
        endedAt: new Date(2026, 9, 12, 10, 10, 0).getTime(),
      }),
      session('habit-s', {
        taskId: 'habit-normal',
        taskDate: date,
        priority: 'P2',
        goalId: 'goal-legacy',
        plannedSeconds: 1800,
        actualFocusSeconds: 600,
        startedAt: new Date(2026, 9, 12, 11, 0, 0).getTime(),
        endedAt: new Date(2026, 9, 12, 11, 10, 0).getTime(),
      }),
      session('legacy-estimate', {
        taskId: 'manual-origin',
        taskDate: date,
        priority: 'P1',
        goalId: 'goal-legacy',
        plannedSeconds: 600,
        actualFocusSeconds: 300,
        measurement: 'estimated',
        startedAt: new Date(2026, 9, 12, 12, 0, 0).getTime(),
        endedAt: new Date(2026, 9, 12, 12, 5, 0).getTime(),
      }),
    ];

    const report = summarizeFocus(logs, sessions, date, date);
    expect(report.measuredSeconds).toBe(1800);
    expect(report.historicalSeconds).toBe(300);
    expect(report.goalSeconds['goal-legacy']).toBe(1800);
    expect(report.prioritySeconds).toEqual({ P1: 0, P2: 600, P3: 0, none: 1200 });

    const [stacks] = dailyFocusStacks(report.days, report);
    expect(stacks).toEqual({ P1: 0, P2: 600, P3: 0, none: 1200, unassigned: 0 });

    const buckets = focusHistoryBuckets(report, date, '30d');
    const bucket = buckets[buckets.length - 1];
    expect(bucket.measuredSeconds).toBe(1800);
    expect(bucket.stacks).toEqual(stacks);
    expect(bucket.sessions.map((entry) => [entry.id, entry.priority])).toEqual([
      ['manual-s', 'none'],
      ['nohabit-s', 'none'],
      ['habit-s', 'P2'],
    ]);

    const distribution = completedFocusDistribution(report, date, date);
    expect(distribution.totalSeconds).toBe(1800);
    expect(distribution.secondsByPriority).toEqual({
      P1: 0,
      P2: 600,
      P3: 0,
      none: 1200,
    });
  });

  const seedUiDataset = () => {
    const date = '2026-12-22';
    const p1Task = task('stat-p1', date, {
      name: 'Stat P1',
      status: 'completed',
      durationMinutes: 30,
      actualFocusMinutes: 10,
      origin: 'habit',
      habitId: 'habit-stat-p1',
      priority: 'P1',
    });
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({ [date]: day(date, [p1Task]) }),
    );
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        session('stat-measured-p1', {
          taskId: 'stat-p1',
          taskDate: date,
          taskName: 'Stat P1',
          priority: 'P1',
          goalId: 'goal-stat',
          plannedSeconds: 1800,
          actualFocusSeconds: 600,
          startedAt: new Date(2026, 11, 22, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 22, 9, 10, 0).getTime(),
        }),
        session('stat-unassigned', {
          taskId: null,
          taskName: null,
          taskDate: date,
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 1200,
          actualFocusSeconds: 600,
          startedAt: new Date(2026, 11, 22, 11, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 22, 11, 10, 0).getTime(),
        }),
        session('stat-estimated', {
          taskId: null,
          taskName: null,
          taskDate: '2026-12-21',
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 600,
          actualFocusSeconds: 300,
          measurement: 'estimated',
          startedAt: new Date(2026, 11, 21, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 21, 9, 5, 0).getTime(),
        }),
      ]),
    );
    return { date };
  };

  it.each(['zh', 'en'] as const)(
    'M05-4: renders DesktopFocusStats with unassigned ratio coverage, bilingual basis notes and minute-only output (%s)',
    async (language) => {
      freezeDate(2026, 12, 23);
      setStorageItem(KEYS.LANGUAGE, language);
      seedUiDataset();

      const report = getFocusHistoryReport('2026-12-23', '30d');
      expect(report.measuredSeconds).toBe(1200);
      expect(report.historicalSeconds).toBe(300);
      expect(report.sessions).toHaveLength(3);

      const view = await renderInDom(
        <LanguageProvider>
          <DesktopFocusStats />
        </LanguageProvider>,
      );
      const zh = language === 'zh';
      expect(view.textContent).not.toMatch(/\d+(?:\.\d+)?(?:s|秒)/);

      expect(
        Array.from(view.querySelectorAll('.profile-period-summary dt')).map(
          (node) => node.textContent,
        ),
      ).toEqual(
        zh
          ? ['实际计时总投入', '完成任务数', '历史时长（含估算）', '时段计划 / 实计']
          : [
              'Measured focus time',
              'Completed Tasks',
              'Historical (est.)',
              'Planned / Measured',
            ],
      );
      const summaryNotes = view.querySelectorAll('.profile-summary-note');
      expect(summaryNotes[summaryNotes.length - 1].textContent).toBe(
        zh ? '2次实计 · 1次估算' : '2 measured · 1 est.',
      );

      const basis = view.querySelector('.profile-stats-basis')!.textContent!;
      expect(basis).toContain(zh ? '先按秒合计' : 'summed in seconds');
      expect(basis).toContain(zh ? '截断为整分钟' : 'truncated to whole minutes');
      expect(basis).toContain(zh ? '计划' : 'Planned');
      expect(basis).toContain(zh ? '实计' : 'Measured');
      expect(basis).toContain(zh ? '历史' : 'Historical');

      const ratioGrid = view.querySelector('.profile-ratio-grid')!;
      expect(ratioGrid.getAttribute('data-count')).toBe('5');
      expect(view.querySelectorAll('.profile-ratio-item')).toHaveLength(5);
      const unassigned = view.querySelector('[data-category="unassigned"]')!;
      expect(unassigned.textContent).toContain(zh ? '未分类' : 'Unassigned');
      expect(unassigned.textContent).toContain(zh ? '0小时 10分钟' : '0h 10m');
      expect(unassigned.textContent).toContain('50%');
      expect(view.querySelector('.profile-ratio-card .profile-caption')?.textContent).toContain(
        zh ? '共 0小时 20分钟' : 'Total 0h 20m',
      );
      expect(view.querySelector('.focus-history-total strong')?.textContent).toBe(
        zh ? '20分钟' : '20m',
      );

      const headers = Array.from(view.querySelectorAll('thead th')).map(
        (node) => node.textContent,
      );
      expect(headers).toEqual(
        zh
          ? ['日期', '计划', '实际', '历史', '未完成计划']
          : ['Date', 'Planned', 'Measured', 'Historical', 'Uncompleted plan'],
      );

      const reviewSummary = view.querySelector('.profile-review-summary')!.textContent!;
      expect(reviewSummary).toContain(zh ? '计划 0小时 30分钟' : 'Planned 0h 30m');
      expect(reviewSummary).toContain(zh ? '2 条实测 · 1 条估算' : '2 measured · 1 estimated');
      expect(reviewSummary).toContain(zh ? '实际 0小时 20分钟' : 'Measured 0h 20m');
      expect(reviewSummary).toContain(zh ? '历史 0小时 5分钟' : 'Historical 0h 5m');
    },
  );

  it.each([true, false])(
    'M05-4: sums raw seconds in the FocusCharts footer and explains truncation (zh=%s)',
    async (zh) => {
      const report: FocusReport = {
        from: '2026-10-05',
        to: '2026-11-03',
        tasks: [],
        sessions: [],
        measuredSeconds: 330,
        historicalSeconds: 0,
        goalSeconds: {},
        prioritySeconds: { P1: 0, P2: 0, P3: 0, none: 0 },
        days: ['2026-11-01', '2026-11-02', '2026-11-03'].map((date) => ({
          date,
          plannedSeconds: 0,
          measuredSeconds: 110,
          historicalSeconds: 0,
          deviationSeconds: 110,
        })),
      };
      const view = await renderInDom(
        <FocusCharts
          report={report}
          anchor="2026-11-03"
          period="30d"
          onPeriodChange={vi.fn()}
          zh={zh}
        />,
      );
      const rows = Array.from(view.querySelectorAll('tbody tr'));
      expect(rows).toHaveLength(30);
      const measuredRows = ['2026-11-01', '2026-11-02', '2026-11-03'].map(
        (date) =>
          rows.find((row) => row.querySelector('th')?.textContent === date)!,
      );
      expect(
        measuredRows.map((row) => row.querySelectorAll('td')[1].textContent),
      ).toEqual(['1', '1', '1']);
      expect(
        measuredRows.reduce(
          (sum, row) => sum + Number(row.querySelectorAll('td')[1].textContent),
          0,
        ),
      ).toBe(3);

      const emptyRow = rows.find(
        (row) => row.querySelector('th')?.textContent === '2026-10-15',
      )!;
      expect(
        Array.from(emptyRow.querySelectorAll('td')).map((cell) => cell.textContent),
      ).toEqual(['0', '0', '0', '0']);

      const foot = view.querySelector('tfoot tr')!;
      expect(foot.querySelector('th')?.textContent).toBe(
        zh ? '合计（按秒求和）' : 'Total (summed)',
      );
      expect(
        Array.from(foot.querySelectorAll('td')).map((cell) => cell.textContent),
      ).toEqual(['0', '5', '0', '0']);

      expect(
        Array.from(view.querySelectorAll('thead th')).map((node) => node.textContent),
      ).toEqual(
        zh
          ? ['日期', '计划', '实际', '历史', '未完成计划']
          : ['Date', 'Planned', 'Measured', 'Historical', 'Uncompleted plan'],
      );
      const note = view.querySelector('.focus-history-details .profile-caption')!
        .textContent!;
      expect(note).toContain(zh ? '先按秒求和' : 'summed in seconds');
      expect(note).toContain(zh ? '截断为整分钟' : 'truncated to whole minutes');
    },
  );

  it.each([true, false])(
    'M05-4: uses consistent minute units and shows the historical/estimated tooltip line (zh=%s)',
    async (zh) => {
      const date = '2026-10-05';
      const p1Task = task('tooltip-task', date, {
        name: '数学真题精练',
        priority: 'P1',
        status: 'completed',
        durationMinutes: 30,
        origin: 'habit',
        habitId: 'habit-tooltip',
      });
      const report = summarizeFocus(
        { [date]: day(date, [p1Task]) },
        [
          session('tooltip-session', {
            taskId: p1Task.id,
            taskDate: date,
            taskName: '数学真题精练',
            priority: 'P1',
            goalId: 'goal-tooltip',
            plannedSeconds: 900,
            actualFocusSeconds: 900,
            startedAt: new Date(2026, 9, 5, 9, 0, 0).getTime(),
            endedAt: new Date(2026, 9, 5, 9, 15, 0).getTime(),
          }),
          session('tooltip-estimate', {
            taskId: null,
            taskName: null,
            taskDate: date,
            priority: undefined,
            goalId: undefined,
            plannedSeconds: 600,
            actualFocusSeconds: 600,
            measurement: 'estimated',
            startedAt: new Date(2026, 9, 5, 10, 0, 0).getTime(),
            endedAt: new Date(2026, 9, 5, 10, 10, 0).getTime(),
          }),
        ],
        date,
        date,
      );
      const view = await renderInDom(
        <FocusCharts
          report={report}
          anchor={date}
          period="30d"
          onPeriodChange={vi.fn()}
          zh={zh}
        />,
      );
      const column = Array.from(
        view.querySelectorAll<HTMLButtonElement>('.focus-history-column'),
      ).find((button) => button.getAttribute('aria-label')!.startsWith(date))!;
      await act(async () => column.focus());
      const tooltip = view.querySelector('.focus-history-tooltip')!.textContent!;
      expect(tooltip).toContain(zh ? '15 分钟' : '15 min');
      expect(tooltip).toContain(
        zh ? '历史/估算（不计入点阵）' : 'Historical/est. (excluded)',
      );
      expect(tooltip).toContain(zh ? '10 分钟' : '10 min');
      expect(tooltip).toContain(
        zh ? '未完成计划15 分钟' : 'Uncompleted plan15 min',
      );
      expect(
        view.querySelector('.focus-history-tooltip-session b')?.textContent,
      ).toBe(zh ? '15 分钟' : '15 min');
    },
  );

  it.each(['zh', 'en'] as const)(
    'M05-4: ContributionGraph sums raw seconds before hours conversion and labels measured-only basis (%s)',
    async (language) => {
      freezeDate(2026, 6, 15);
      setStorageItem(KEYS.LANGUAGE, language);
      const dates = [
        '2026-01-05',
        '2026-01-06',
        '2026-01-07',
        '2026-01-08',
        '2026-01-09',
      ];
      const sessions: FocusSession[] = dates.map((date, index) =>
        session(`graph-${index}`, {
          taskId: null,
          taskName: null,
          taskDate: date,
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 200,
          actualFocusSeconds: 110.5,
          startedAt: new Date(2026, 0, 5 + index, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 0, 5 + index, 9, 1, 50).getTime(),
        }),
      );
      sessions.push(
        session('graph-estimated', {
          taskId: null,
          taskName: null,
          taskDate: '2026-01-10',
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 6000,
          actualFocusSeconds: 5000,
          measurement: 'estimated',
          startedAt: new Date(2026, 0, 10, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 0, 10, 10, 30, 0).getTime(),
        }),
        session('graph-future', {
          taskId: null,
          taskName: null,
          taskDate: '2026-12-30',
          priority: undefined,
          goalId: undefined,
          plannedSeconds: 86400,
          actualFocusSeconds: 80000,
          startedAt: new Date(2026, 11, 30, 9, 0, 0).getTime(),
          endedAt: new Date(2026, 11, 30, 10, 0, 0).getTime(),
        }),
      );
      setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify(sessions));
      expect(getMeasuredSecondsByDate()['2026-01-05']).toBe(110.5);

      const view = await renderInDom(
        <LanguageProvider>
          <ContributionGraph />
        </LanguageProvider>,
      );
      const zh = language === 'zh';
      expect(view.textContent).toContain(zh ? '总专注时长' : 'Total Focus Hours');
      expect(view.textContent).toContain(zh ? '0.2 小时' : '0.2 h');
      expect(view.textContent).toContain(
        zh ? '仅统计实测计时（不含历史/估算）' : 'Measured only (excludes historical/estimated)',
      );
    },
  );

  it('F4: conserves five-year day totals across 10,000 deterministic tasks and synthetic sessions', () => {
    const rand = mulberry32(20261223);
    const dates = Array.from({ length: 1826 }, (_, index) => {
      const cursor = new Date(2021, 0, 1);
      cursor.setDate(cursor.getDate() + index);
      return formatDateLocal(cursor);
    });
    const logs: Record<string, DailyData> = {};
    const sessions: FocusSession[] = [];
    let sessionCounter = 0;

    for (let index = 0; index < 10000; index += 1) {
      const date = dates[index % dates.length];
      const id = `scale-task-${index}`;
      const randomStatus = rand();
      const status: TaskStatus =
        index < dates.length
          ? 'scheduled'
          : randomStatus < 0.3
            ? 'completed'
            : randomStatus < 0.55
              ? 'deleted'
              : randomStatus < 0.78
                ? 'scheduled'
                : 'inbox';
      const durationMinutes = 10 + Math.floor(rand() * 110);
      const priority = (['P1', 'P2', 'P3', 'none'] as const)[
        Math.floor(rand() * 4)
      ];
      const origin: Task['origin'] = rand() < 0.3 ? 'manual' : 'habit';
      const goalId = rand() < 0.2 ? `g-${index % 7}` : undefined;
      const scaleTask: Task = {
        id,
        date,
        name: id,
        priority,
        status,
        durationMinutes,
        origin,
        goalId,
      };
      if (origin === 'habit') scaleTask.habitId = `h-${index % 17}`;
      if (status === 'completed' || status === 'deleted') {
        if (rand() < 0.5) {
          scaleTask.actualFocusMinutes = Math.floor(durationMinutes * rand());
        }
        if (rand() < 0.25) {
          scaleTask.historicalFocusMinutes = Math.ceil(rand() * durationMinutes);
        }
      }
      if (!logs[date]) logs[date] = { date, tasks: [] };
      logs[date].tasks.push(scaleTask);

      if (rand() < 0.28) {
        const measurement = rand() < 0.2 ? 'estimated' : 'measured';
        const plannedSeconds = 60 * (10 + Math.floor(rand() * 50));
        const actualFocusSeconds =
          Math.floor(rand() * plannedSeconds * 100) / 100;
        const startedAt = 100000 + index * 10;
        sessions.push(
          session(`scale-task-session-${sessionCounter++}`, {
            taskId: id,
            taskDate: date,
            taskName: id,
            taskHabitId: scaleTask.habitId,
            goalId: scaleTask.goalId,
            priority:
              scaleTask.priority === 'none'
                ? undefined
                : (scaleTask.priority as 'P1' | 'P2' | 'P3'),
            plannedSeconds,
            actualFocusSeconds,
            startedAt,
            endedAt: startedAt + 1000,
            result: rand() < 0.5 ? 'completed' : 'stopped',
            measurement,
          }),
        );
      }
      if (rand() < 0.08) {
        const measurement = rand() < 0.25 ? 'estimated' : 'measured';
        const plannedSeconds = 900;
        const actualFocusSeconds = Math.floor(rand() * 90000) / 100;
        const startedAt = 20000000 + index * 10;
        sessions.push(
          session(`scale-standalone-session-${sessionCounter++}`, {
            taskId: null,
            taskName: null,
            taskDate: date,
            priority: undefined,
            goalId: rand() < 0.3 ? 'g-standalone' : undefined,
            plannedSeconds,
            actualFocusSeconds,
            startedAt,
            endedAt: startedAt + 1000,
            result: 'completed',
            measurement,
          }),
        );
      }
    }

    const report = summarizeFocus(logs, sessions, '2021-01-01', '2025-12-31');
    expect(report.tasks).toHaveLength(10000);
    expect(report.days).toHaveLength(1826);
    expect(report.measuredSeconds).toBeGreaterThan(0);
    expect(report.historicalSeconds).toBeGreaterThan(0);

    const sumMeasured = report.days.reduce(
      (sum, entry) => sum + entry.measuredSeconds,
      0,
    );
    const sumHistorical = report.days.reduce(
      (sum, entry) => sum + entry.historicalSeconds,
      0,
    );
    const sumPlanned = report.days.reduce(
      (sum, entry) => sum + entry.plannedSeconds,
      0,
    );
    const sumDeviation = report.days.reduce(
      (sum, entry) => sum + entry.deviationSeconds,
      0,
    );
    expect(Math.abs(sumMeasured - report.measuredSeconds)).toBeLessThan(1e-6);
    expect(Math.abs(sumHistorical - report.historicalSeconds)).toBeLessThan(1e-6);
    expect(Math.abs(sumDeviation - (sumMeasured - sumPlanned))).toBeLessThan(1e-5);
  });
});
