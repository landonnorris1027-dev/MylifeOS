import { Task } from '../types';
import { formatDateLocal } from './storage/dateUtils';

export const TIMELINE_START_HOUR = 8;
export const TIMELINE_END_HOUR = 23;
export const TIMELINE_INTERVAL_MINUTES = 30;
export const MINUTES_PER_DAY = 24 * 60;
export type TimelineMode = 'daytime' | 'fullDay';

export interface TimelineSlot {
  time: string;
  minutes: number;
}

export const timeToMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export const minutesToTime = (minutes: number) => {
  const normalized = Math.max(0, minutes);
  const hours = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
};

export const getEarliestSchedulableMinutesForDate = (
  dateStr: string,
  now: Date = new Date(),
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
): number | null => {
  if (dateStr !== formatDateLocal(now)) return null;

  const millisecondsSinceMidnight =
    (((now.getHours() * 60 + now.getMinutes()) * 60 + now.getSeconds()) * 1000) + now.getMilliseconds();
  const intervalMs = intervalMinutes * 60 * 1000;

  return Math.ceil(millisecondsSinceMidnight / intervalMs) * intervalMinutes;
};

export const isTaskStartInPastForDate = (
  dateStr: string,
  startTime: string,
  now: Date = new Date(),
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
) => {
  const earliestMinutes = getEarliestSchedulableMinutesForDate(dateStr, now, intervalMinutes);
  if (earliestMinutes === null) return false;

  return timeToMinutes(startTime) < earliestMinutes;
};

export const isTaskWithinDay = (startTime: string, durationMinutes: number) => {
  const start = timeToMinutes(startTime);
  return (
    Number.isFinite(start) &&
    Number.isFinite(durationMinutes) &&
    durationMinutes > 0 &&
    start >= 0 &&
    start < MINUTES_PER_DAY &&
    start + durationMinutes <= MINUTES_PER_DAY
  );
};

export const buildTimelineSlots = (
  startHour: number = TIMELINE_START_HOUR,
  endHour: number = TIMELINE_END_HOUR,
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
): TimelineSlot[] => {
  const slots: TimelineSlot[] = [];
  const startMinutes = startHour * 60;
  const endMinutes = endHour * 60 + 60 - intervalMinutes;

  for (let current = startMinutes; current <= endMinutes; current += intervalMinutes) {
    slots.push({
      time: minutesToTime(current),
      minutes: current,
    });
  }

  return slots;
};

export const buildTimelineSlotsForMode = (mode: TimelineMode, intervalMinutes = TIMELINE_INTERVAL_MINUTES) => {
  return mode === 'fullDay'
    ? buildTimelineSlots(0, TIMELINE_END_HOUR, intervalMinutes)
    : buildTimelineSlots(TIMELINE_START_HOUR, TIMELINE_END_HOUR, intervalMinutes);
};

export const getTaskTimeRange = (task: Task) => {
  const start = timeToMinutes(task.startTime || '00:00');
  return {
    start,
    end: start + task.durationMinutes,
  };
};

export const getTaskTimeLabel = (task: Task) => {
  if (!task.startTime) return null;
  const range = getTaskTimeRange(task);
  return `${minutesToTime(range.start)}-${minutesToTime(range.end)}`;
};

export const getScheduledTasks = (tasks: Task[]) => {
  return tasks.filter((task) => (task.status === 'scheduled' || task.status === 'completed') && task.startTime);
};

export const getOverlappingTasks = (
  tasks: Task[],
  startTime: string,
  durationMinutes: number,
  ignoreTaskId?: string,
) => {
  const candidateStart = timeToMinutes(startTime);
  const candidateEnd = candidateStart + durationMinutes;

  return getScheduledTasks(tasks).filter((task) => {
    if (ignoreTaskId && task.id === ignoreTaskId) return false;
    const range = getTaskTimeRange(task);
    return candidateStart < range.end && candidateEnd > range.start;
  });
};

export const hasSchedulingConflict = (
  tasks: Task[],
  startTime: string,
  durationMinutes: number,
  ignoreTaskId?: string,
) => {
  return getOverlappingTasks(tasks, startTime, durationMinutes, ignoreTaskId).length > 0;
};

export type TimelineSegment =
  | { kind: 'task'; task: Task; startMinutes: number; endMinutes: number }
  | { kind: 'gap'; startMinutes: number; endMinutes: number; durationMinutes: number };

/** Returns true if a slot start minute sits strictly inside an existing task interval. */
export const isSlotCoveredByTask = (
  tasks: Task[],
  slotMinutes: number,
  ignoreTaskId?: string,
) => {
  return getScheduledTasks(tasks).some((task) => {
    if (ignoreTaskId && task.id === ignoreTaskId) return false;
    const range = getTaskTimeRange(task);
    return slotMinutes > range.start && slotMinutes < range.end;
  });
};

/**
 * Builds ordered non-overlapping timeline segments (tasks + real free gaps).
 * Prevents empty slots from ever appearing inside a multi-slot task's duration.
 */
export const buildTimelineSegments = (
  tasks: Task[],
  mode: TimelineMode,
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
): TimelineSegment[] => {
  const startHour = mode === 'fullDay' ? 0 : TIMELINE_START_HOUR;
  const dayStart = startHour * 60;
  const dayEnd = (TIMELINE_END_HOUR + 1) * 60;

  const sorted = getScheduledTasks(tasks)
    .map((task) => {
      const range = getTaskTimeRange(task);
      return { task, startMinutes: range.start, endMinutes: range.end };
    })
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes || a.task.id.localeCompare(b.task.id));

  const segments: TimelineSegment[] = [];
  let cursor = dayStart;

  for (const item of sorted) {
    if (item.startMinutes > cursor) {
      const gapEnd = Math.min(item.startMinutes, dayEnd);
      if (gapEnd > cursor) {
        segments.push({
          kind: 'gap',
          startMinutes: cursor,
          endMinutes: gapEnd,
          durationMinutes: gapEnd - cursor,
        });
      }
    }
    segments.push({ kind: 'task', task: item.task, startMinutes: item.startMinutes, endMinutes: item.endMinutes });
    cursor = Math.max(cursor, item.endMinutes);
  }

  if (dayEnd > cursor) {
    segments.push({
      kind: 'gap',
      startMinutes: cursor,
      endMinutes: dayEnd,
      durationMinutes: dayEnd - cursor,
    });
  }

  // Ensure intervalMinutes is referenced for clarity and consistency
  void intervalMinutes;
  return segments;
};

/** Generates clickable start minutes inside a gap, keeping non-grid leading edges (e.g. 14:55). */
export const buildGapTickMinutes = (
  gapStart: number,
  gapEnd: number,
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
): number[] => {
  const ticks: number[] = [];
  for (let t = gapStart; t < gapEnd; t = (Math.floor(t / intervalMinutes) + 1) * intervalMinutes) {
    ticks.push(t);
  }
  return ticks;
};

/**
 * Computes all conflict-free start times (HH:MM) for a task, including
 * non-half-hour exact boundary edges (e.g. 14:55 right after a 25m task).
 */
export const getAvailableStartTimes = (
  tasks: Task[],
  task: Pick<Task, 'id' | 'date' | 'durationMinutes' | 'startTime'>,
  mode: TimelineMode,
  intervalMinutes: number = TIMELINE_INTERVAL_MINUTES,
  now: Date = new Date(),
): string[] => {
  const startHour = mode === 'fullDay' ? 0 : TIMELINE_START_HOUR;
  const dayStart = startHour * 60;
  const dayEnd = (TIMELINE_END_HOUR + 1) * 60;
  const candidates = new Set<number>();

  for (let t = dayStart; t + task.durationMinutes <= dayEnd; t += intervalMinutes) {
    candidates.add(t);
  }

  for (const scheduled of getScheduledTasks(tasks)) {
    if (scheduled.id === task.id) continue;
    const edge = getTaskTimeRange(scheduled).end;
    if (edge >= dayStart && edge + task.durationMinutes <= dayEnd && edge % intervalMinutes !== 0) {
      candidates.add(edge);
    }
  }

  if (task.startTime) {
    const current = timeToMinutes(task.startTime);
    if (current >= dayStart && current + task.durationMinutes <= dayEnd) {
      candidates.add(current);
    }
  }

  return Array.from(candidates)
    .sort((a, b) => a - b)
    .filter((minutes) => {
      const time = minutesToTime(minutes);
      if (isTaskStartInPastForDate(task.date, time, now, intervalMinutes) && time !== task.startTime) {
        return false;
      }
      return isTaskWithinDay(time, task.durationMinutes) && !hasSchedulingConflict(tasks, time, task.durationMinutes, task.id);
    })
    .map(minutesToTime);
};

/** Returns only inbox tasks that can fit at `startTime` without overlapping or crossing midnight. */
export const getFittingInboxTasks = (
  inboxTasks: Task[],
  scheduledTasks: Task[],
  startTime: string,
): Task[] => {
  return inboxTasks.filter((task) => {
    if (task.status !== 'inbox') return false;
    return isTaskWithinDay(startTime, task.durationMinutes)
      && !hasSchedulingConflict(scheduledTasks, startTime, task.durationMinutes, task.id);
  });
};
