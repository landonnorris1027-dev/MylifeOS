import { describe, expect, it } from 'vitest';
import {
  buildGapTickMinutes,
  buildTimelineSegments,
  getAvailableStartTimes,
  getFittingInboxTasks,
  isSlotCoveredByTask,
  minutesToTime,
} from './scheduling';
import type { Task } from '../types';

const makeTask = (overrides: Partial<Task>): Task => ({
  id: 't1',
  name: 'Task',
  priority: 'P1',
  status: 'scheduled',
  date: '2099-12-24',
  durationMinutes: 60,
  origin: 'habit',
  habitId: 'h1',
  ...overrides,
});

describe('H-version non-overlapping timeline scheduling helpers', () => {
  it('detects slots covered strictly inside a 60m task interval without blocking boundaries', () => {
    const tasks = [makeTask({ id: 'math', startTime: '09:00', durationMinutes: 60 })];
    expect(isSlotCoveredByTask(tasks, 9 * 60)).toBe(false);
    expect(isSlotCoveredByTask(tasks, 9 * 60 + 30)).toBe(true);
    expect(isSlotCoveredByTask(tasks, 10 * 60)).toBe(false);
  });

  it('builds non-overlapping segments so 60m tasks never emit interior empty slots', () => {
    const tasks = [
      makeTask({ id: 'a', startTime: '09:00', durationMinutes: 60 }),
      makeTask({ id: 'b', startTime: '14:30', durationMinutes: 25 }),
    ];
    const segs = buildTimelineSegments(tasks, 'daytime', 30);
    // 08:00-09:00 gap, 09:00-10:00 task, 10:00-14:30 gap, 14:30-14:55 task, 14:55-24:00 gap
    expect(segs.map((s) => (s.kind === 'task' ? `T:${s.task.id}` : `G:${minutesToTime(s.startMinutes)}-${minutesToTime(s.endMinutes)}`))).toEqual([
      'G:08:00-09:00',
      'T:a',
      'G:10:00-14:30',
      'T:b',
      'G:14:55-24:00',
    ]);
  });

  it('preserves non-half-hour leading edges in gap ticks (e.g. 14:55 -> 15:00 -> 15:30)', () => {
    const ticks = buildGapTickMinutes(14 * 60 + 55, 16 * 60, 30);
    expect(ticks.map(minutesToTime)).toEqual(['14:55', '15:00', '15:30']);
  });

  it('includes exact gap boundary edges like 14:55 in available start times', () => {
    const scheduled = [
      makeTask({ id: 's1', startTime: '14:30', durationMinutes: 25 }),
    ];
    const target = makeTask({ id: 'inbox-1', status: 'inbox', startTime: undefined, durationMinutes: 45 });
    const avail = getAvailableStartTimes([...scheduled, target], target, 'daytime', 30, new Date(2026, 0, 1, 0, 0));
    expect(avail).toContain('14:55');
    expect(avail).not.toContain('14:30');
    expect(avail).not.toContain('14:00');
  });

  it('filters slot pick list to only unscheduled tasks that actually fit without overlap', () => {
    const scheduled = [makeTask({ id: 'next', startTime: '11:00', durationMinutes: 30 })];
    const inbox = [
      makeTask({ id: 'short', name: 'Reply email', status: 'inbox', durationMinutes: 15 }),
      makeTask({ id: 'long', name: 'Deep work', status: 'inbox', durationMinutes: 45 }),
    ];
    const fitting = getFittingInboxTasks(inbox, scheduled, '10:30');
    expect(fitting.map((t) => t.id)).toEqual(['short']);
  });
});
