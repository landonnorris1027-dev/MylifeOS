import { FocusHistoryPeriod, focusHistoryRanges, FocusReport } from '../services/focusReports';
import { normalizeTaskPriority } from '../services/taskPriority';

export const FOCUS_STACKS = ['P1', 'P2', 'P3', 'none', 'unassigned'] as const;
export type FocusStack = (typeof FOCUS_STACKS)[number];
export type DotMatrixCellKind = FocusStack | 'planned' | 'bg';

export const DOT_BLOCK_SECONDS = 1800; // 30 minutes per block

/** Build bottom-up stacked 30-minute cells (actual colored blocks, then uncompleted plan, then empty). */
export function buildDayDotBlocks(
  stacks: Record<FocusStack, number>,
  plannedSeconds: number,
  rows = 20,
): { cells: DotMatrixCellKind[]; totalUsed: number } {
  const filled: DotMatrixCellKind[] = [];
  for (const key of FOCUS_STACKS) {
    const sec = stacks[key];
    if (sec <= 0) continue;
    const count = Math.max(1, Math.round(sec / DOT_BLOCK_SECONDS));
    for (let i = 0; i < count; i += 1) filled.push(key);
  }
  const plannedCount = plannedSeconds > 0
    ? Math.max(filled.length, Math.round(plannedSeconds / DOT_BLOCK_SECONDS))
    : filled.length;

  const cells: DotMatrixCellKind[] = [];
  for (let i = 0; i < rows; i += 1) {
    if (i < filled.length) cells.push(filled[i]);
    else if (i < plannedCount) cells.push('planned');
    else cells.push('bg');
  }
  return { cells, totalUsed: plannedCount };
}

export interface FocusBucketSession {
  id: string;
  taskDate: string;
  timeRange: string;
  taskName: string;
  priority: FocusStack;
  seconds: number;
  startedAt: number;
}

const pad2 = (value: number) => String(value).padStart(2, '0');

export function formatSessionTimeRange(startedAt: number, endedAt: number): string {
  const start = new Date(startedAt);
  const end = new Date(endedAt);
  return `${pad2(start.getHours())}:${pad2(start.getMinutes())}–${pad2(end.getHours())}:${pad2(end.getMinutes())}`;
}

/** Keep the chart on the report's measured-time and task-date basis. */
export function dailyFocusStacks(
  days: FocusReport['days'],
  report?: Pick<FocusReport, 'tasks' | 'sessions'>,
) {
  const tasks = new Map(
    report?.tasks.map((task) => [`${task.date}:${task.id}`, task]),
  );
  return days.map((day) => {
    const seconds: Record<FocusStack, number> = {
      P1: 0, P2: 0, P3: 0, none: 0, unassigned: 0,
    };
    for (const session of report?.sessions ?? []) {
      if (session.taskDate !== day.date || session.measurement !== 'measured') continue;
      const task = tasks.get(`${session.taskDate}:${session.taskId}`);
      const priority = task && normalizeTaskPriority(task).priority === 'none'
        ? 'none'
        : session.priority ?? 'unassigned';
      seconds[priority] += session.actualFocusSeconds;
    }
    // Older/imported reports may lack priority snapshots. Keep their time visible.
    const attributed = FOCUS_STACKS.reduce((sum, key) => sum + seconds[key], 0);
    seconds.unassigned += Math.max(0, day.measuredSeconds - attributed);
    return seconds;
  });
}

export function focusHistoryBuckets(report: FocusReport, anchor: string, period: FocusHistoryPeriod) {
  const stacks = dailyFocusStacks(report.days, report);
  const tasks = new Map(
    report?.tasks.map((task) => [`${task.date}:${task.id}`, task]),
  );
  const measuredSessions = (report?.sessions ?? [])
    .filter((session) => session.measurement === 'measured')
    .slice()
    .sort((a, b) => a.startedAt - b.startedAt || a.endedAt - b.endedAt || a.id.localeCompare(b.id));

  return focusHistoryRanges(anchor, period).map(({ from, to }) => {
    const bucket = {
      from, to, plannedSeconds: 0, measuredSeconds: 0, historicalSeconds: 0,
      shortfallSeconds: 0,
      stacks: { P1: 0, P2: 0, P3: 0, none: 0, unassigned: 0 } as Record<FocusStack, number>,
      sessions: [] as FocusBucketSession[],
    };
    report.days.forEach((day, index) => {
      if (day.date < from || day.date > to) return;
      bucket.plannedSeconds += day.plannedSeconds;
      bucket.measuredSeconds += day.measuredSeconds;
      bucket.historicalSeconds += day.historicalSeconds;
      FOCUS_STACKS.forEach((key) => { bucket.stacks[key] += stacks[index][key]; });
    });
    for (const session of measuredSessions) {
      if (session.taskDate < from || session.taskDate > to) continue;
      const task = tasks.get(`${session.taskDate}:${session.taskId}`);
      const priority: FocusStack = task && normalizeTaskPriority(task).priority === 'none'
        ? 'none'
        : session.priority ?? 'unassigned';
      bucket.sessions.push({
        id: session.id,
        taskDate: session.taskDate,
        timeRange: formatSessionTimeRange(session.startedAt, session.endedAt),
        taskName: session.taskName || task?.name || '',
        priority,
        seconds: session.actualFocusSeconds,
        startedAt: session.startedAt,
      });
    }
    bucket.shortfallSeconds = Math.max(0, bucket.plannedSeconds - bucket.measuredSeconds);
    return bucket;
  });
}
