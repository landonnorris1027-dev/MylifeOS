import { buildDayDotBlocks, dailyFocusStacks, FOCUS_STACKS, focusHistoryBuckets } from './focusChartData';
import { focusHistoryRanges, summarizeFocus } from '../services/focusReports';
import { FocusSession } from '../main/focus-session';
import { Task } from '../types';

const date = '2026-10-12';
const task = (id: string, overrides: Partial<Task> = {}): Task => ({
  id, name: id, date, durationMinutes: 30, status: 'completed',
  priority: 'P3', habitId: 'habit', origin: 'habit', ...overrides,
});
const session = (id: string, overrides: Partial<FocusSession> = {}): FocusSession => ({
  id, timerId: id, taskId: id, taskName: id, taskDate: date, priority: 'P1',
  plannedSeconds: 1800, actualFocusSeconds: 600, startedAt: 1, endedAt: 600001,
  result: 'completed', measurement: 'measured', ...overrides,
});

describe('measured focus stacks', () => {
  it('reconciles with report totals, preserving manual and session-snapshot priorities', () => {
    const report = summarizeFocus({ [date]: { date, tasks: [
      task('changed-priority'), task('legacy-manual', { habitId: undefined, origin: undefined }),
    ] } }, [
      session('changed-priority', { priority: 'P2' }),
      session('legacy-manual'),
      session('missing-task', { priority: undefined }),
      session('stopped', { result: 'stopped', priority: 'P3' }),
      session('estimate', { measurement: 'estimated', actualFocusSeconds: 9000 }),
    ], date, date);
    const [stack] = dailyFocusStacks(report.days, report);
    expect(stack).toEqual({ P1: 0, P2: 600, P3: 600, none: 600, unassigned: 600 });
    expect(FOCUS_STACKS.reduce((sum, key) => sum + stack[key], 0)).toBe(report.measuredSeconds);
    expect(report.historicalSeconds).toBe(9000);
  });

  it('uses the original task date for recurring ids and cross-midnight sessions', () => {
    const next = '2026-10-13';
    const report = summarizeFocus({
      [date]: { date, tasks: [task('repeat', { origin: 'manual', habitId: undefined })] },
      [next]: { date: next, tasks: [task('repeat', { date: next })] },
    }, [session('repeat', { endedAt: new Date(`${next}T00:15:00`).getTime() }),
      session('repeat', { taskDate: next, priority: 'P2' })], date, next);
    const stacks = dailyFocusStacks(report.days, report);
    expect(stacks[0].none).toBe(600);
    expect(stacks[0].P2).toBe(0);
    expect(stacks[1].P2).toBe(600);
    expect(stacks[1].none).toBe(0);
  });

  it('keeps zero days empty and imported unattributed time visible', () => {
    const day = { date, plannedSeconds: 10000, measuredSeconds: 0, historicalSeconds: 9000, deviationSeconds: -10000 };
    expect(Object.values(dailyFocusStacks([day])[0])).toEqual([0, 0, 0, 0, 0]);
    expect(dailyFocusStacks([{ ...day, measuredSeconds: 30 }])[0].unassigned).toBe(30);
  });

  it('builds 30 or 60 local calendar days across year boundaries', () => {
    const days30 = focusHistoryRanges('2026-01-05', '30d');
    expect(days30).toHaveLength(30);
    expect(days30[0]).toEqual({ from: '2025-12-07', to: '2025-12-07' });
    expect(days30[29]).toEqual({ from: '2026-01-05', to: '2026-01-05' });

    const days60 = focusHistoryRanges('2026-01-05', '60d');
    expect(days60).toHaveLength(60);
    expect(days60[0]).toEqual({ from: '2025-11-07', to: '2025-11-07' });
    expect(days60[59]).toEqual({ from: '2026-01-05', to: '2026-01-05' });
  });

  it('computes daily shortfall and builds 30-minute stacked dot matrix blocks', () => {
    const report = summarizeFocus({}, [], '2026-10-12', '2026-10-13');
    report.days = [
      { date: '2026-10-12', plannedSeconds: 600, measuredSeconds: 1200, historicalSeconds: 9000, deviationSeconds: 600 },
      { date: '2026-10-13', plannedSeconds: 1800, measuredSeconds: 600, historicalSeconds: 0, deviationSeconds: -1200 },
    ];
    const days30 = focusHistoryBuckets(report, '2026-10-13', '30d');
    expect(days30).toHaveLength(30);
    expect(days30.slice(-2).map((day) => day.shortfallSeconds)).toEqual([0, 1200]);

    const days60 = focusHistoryBuckets(report, '2026-10-13', '60d');
    expect(days60).toHaveLength(60);
    expect(days60[0].measuredSeconds).toBe(0);
    expect(days60[59].stacks.unassigned).toBe(600);

    const blocks = buildDayDotBlocks({ P1: 3600, P2: 1800, P3: 0, none: 0, unassigned: 0 }, 7200, 12);
    expect(blocks.cells.slice(0, 5)).toEqual(['P1', 'P1', 'P2', 'planned', 'bg']);
  });

  it('collects chronologically sorted per-task execution time entries for each bucket', () => {
    const firstStart = new Date(2026, 9, 12, 9, 0, 0).getTime();
    const firstEnd = new Date(2026, 9, 12, 9, 45, 0).getTime();
    const secondStart = new Date(2026, 9, 12, 14, 10, 0).getTime();
    const secondEnd = new Date(2026, 9, 12, 14, 35, 0).getTime();
    const report = summarizeFocus({
      [date]: {
        date,
        tasks: [
          task('t1', { priority: 'P1', name: 'Morning study' }),
          task('t2', { origin: 'manual', habitId: undefined, priority: 'none', name: 'Errand' }),
        ],
      },
    }, [
      session('s2', { taskId: 't2', taskName: 'Errand', actualFocusSeconds: 1500, startedAt: secondStart, endedAt: secondEnd }),
      session('s1', { taskId: 't1', taskName: 'Morning study', priority: 'P1', actualFocusSeconds: 2700, startedAt: firstStart, endedAt: firstEnd }),
    ], date, date);
    const days = focusHistoryBuckets(report, date, '30d');
    expect(days[29].sessions).toEqual([
      {
        id: 's1',
        taskDate: date,
        timeRange: '09:00–09:45',
        taskName: 'Morning study',
        priority: 'P1',
        seconds: 2700,
        startedAt: firstStart,
      },
      {
        id: 's2',
        taskDate: date,
        timeRange: '14:10–14:35',
        taskName: 'Errand',
        priority: 'none',
        seconds: 1500,
        startedAt: secondStart,
      },
    ]);
  });
});
