import { normalizeTaskPriority } from './taskPriority';
import { DailyData, Task } from '../types';
import { getDailyLogsSnapshot, saveAllDailyLogs } from './storage/dailyLogRepository';
import { flushStorageWrites } from './storage/localStorageStore';
import { formatDateLocal, parseDateLocal } from './storage/dateUtils';
import { hasSchedulingConflict, isTaskWithinDay } from './scheduling';
import { createAutomaticRecoveryPoint } from './storage/recoveryPointService';
import { assertTaskInactive } from './taskActivity';
import { getFocusSessions } from './focusReports';

type Position = Pick<Task, 'date' | 'status' | 'startTime'>;
interface Change { before: Task; after: Task; }
export interface TaskOperation { changes: Change[]; label: string; }
interface TaskLocation { date: string; index: number; count: number; }

const position = (task: Task): Position => ({ date: task.date, status: task.status, startTime: task.startTime });
const samePosition = (a: Task, b: Task) => a.date === b.date && a.status === b.status && a.startTime === b.startTime;
const sameTaskValue = (left: unknown, right: unknown): boolean => {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    for (let i = 0; i < left.length; i += 1) {
      if (!sameTaskValue(left[i], right[i])) return false;
    }
    return true;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  let leftCount = 0;
  for (let i = 0; i < leftKeys.length; i += 1) {
    const key = leftKeys[i];
    if (leftRecord[key] === undefined) continue;
    leftCount += 1;
    if (!sameTaskValue(leftRecord[key], rightRecord[key])) return false;
  }
  const rightKeys = Object.keys(rightRecord);
  let rightCount = 0;
  for (let i = 0; i < rightKeys.length; i += 1) {
    if (rightRecord[rightKeys[i]] !== undefined) rightCount += 1;
  }
  return leftCount === rightCount;
};
const sameTask = (left: Task, right: Task) => sameTaskValue(left, right);
const buildTaskIndex = (logs: Readonly<Record<string, DailyData>>): Map<string, TaskLocation> => {
  const index = new Map<string, TaskLocation>();
  const dates = Object.keys(logs);
  for (let d = 0; d < dates.length; d += 1) {
    const date = dates[d];
    const tasks = logs[date].tasks;
    for (let i = 0; i < tasks.length; i += 1) {
      const id = tasks[i].id;
      const existing = index.get(id);
      if (existing) existing.count += 1;
      else index.set(id, { date, index: i, count: 1 });
    }
  }
  return index;
};

/** Durable, task-scoped operations. No undo restores an entire day snapshot. */
export class TaskOperations {
  private history: TaskOperation[] = [];
  private busy = false;
  get count() { return this.history.length; }
  clear() { this.history = []; }
  private async persist(changes: Change[], label: string): Promise<void> {
    changes = changes.map(({ before, after }) => ({ before: normalizeTaskPriority(before), after: normalizeTaskPriority(after) }));
    if (this.busy) throw new Error('A task operation is already in progress');
    this.busy = true;
    try {
      const snapshot = getDailyLogsSnapshot();
      const index = buildTaskIndex(snapshot);
      const liveCounts = new Map<string, number>();
      const liveIdsByDate = new Map<string, Set<string>>();
      const liveIds = (date: string): Set<string> => {
        let ids = liveIdsByDate.get(date);
        if (!ids) {
          ids = new Set<string>();
          const day = snapshot[date];
          if (day) {
            for (let i = 0; i < day.tasks.length; i += 1) ids.add(day.tasks[i].id);
          }
          liveIdsByDate.set(date, ids);
        }
        return ids;
      };
      for (const { before, after } of changes) {
        assertTaskInactive(before.id);
        const beforeCount = liveCounts.get(before.id) ?? index.get(before.id)?.count ?? 0;
        if (beforeCount !== 1) throw new Error('Task identity is ambiguous');
        const located = index.get(before.id);
        const current = located && located.date === before.date
          ? snapshot[located.date]?.tasks[located.index]
          : undefined;
        if (!current || current.id !== before.id || !sameTask(current, before)) throw new Error('Task changed; refresh before retrying.');
        liveCounts.set(before.id, beforeCount - 1);
        liveIds(before.date).delete(before.id);
        const targetIds = liveIds(after.date);
        if (targetIds.has(after.id)) throw new Error('Duplicate task at destination');
        targetIds.add(after.id);
        liveCounts.set(after.id, (liveCounts.get(after.id) ?? index.get(after.id)?.count ?? 0) + 1);
      }
      const removals = new Map<string, Set<string>>();
      const additions = new Map<string, Task[]>();
      for (const { before, after } of changes) {
        let removed = removals.get(before.date);
        if (!removed) { removed = new Set<string>(); removals.set(before.date, removed); }
        removed.add(before.id);
        let added = additions.get(after.date);
        if (!added) { added = []; additions.set(after.date, added); }
        added.push(after);
      }
      const logs: Record<string, DailyData> = { ...snapshot };
      const affectedDates = new Set<string>();
      removals.forEach((_ids, date) => { affectedDates.add(date); });
      additions.forEach((_tasks, date) => { affectedDates.add(date); });
      affectedDates.forEach((date) => {
        const original = snapshot[date];
        const removed = removals.get(date);
        const added = additions.get(date);
        const tasks = original
          ? (removed && removed.size > 0 ? original.tasks.filter(task => !removed.has(task.id)) : original.tasks.slice())
          : [];
        if (added) {
          for (let i = 0; i < added.length; i += 1) tasks.push(added[i]);
        }
        logs[date] = original ? { ...original, tasks } : { date, tasks };
      });
      createAutomaticRecoveryPoint();
      saveAllDailyLogs(logs);
      await flushStorageWrites();
      const historyChanges = changes.map(({ before, after }) => ({ before: { ...before }, after: { ...after } }));
      this.history = [...this.history, { changes: historyChanges, label }].slice(-20);
    } finally { this.busy = false; }
  }
  async change(task: Task, next: Position, label: string): Promise<void> {
    if (task.status === 'deleted' || (next.status !== 'deleted' && !['inbox', 'scheduled'].includes(task.status))) throw new Error('Only unfinished tasks can change position');
    if (next.status === 'scheduled' && (!next.startTime || !isTaskWithinDay(next.startTime, task.durationMinutes)
      || hasSchedulingConflict(getDailyLogsSnapshot()[next.date]?.tasks || [], next.startTime, task.durationMinutes, task.id))) throw new Error('Scheduling conflict');
    const after = { ...task, ...next };
    if (task.status === 'completed' && next.status === 'deleted' && !task.historicalFocusMinutes
      && !getFocusSessions().some(session => session.taskId === task.id && session.taskDate === task.date)) {
      after.historicalFocusMinutes = task.actualFocusMinutes ?? task.durationMinutes;
    }
    await this.persist([{ before: task, after }], label);
  }
  async reschedule(tasks: Task[], targetDate: string): Promise<void> {
    if (!tasks.length || new Set(tasks.map(t => t.id)).size !== tasks.length
      || formatDateLocal(parseDateLocal(targetDate)) !== targetDate) throw new Error('Choose tasks and a valid destination date');
    for (const task of tasks) {
      assertTaskInactive(task.id);
      if (task.habitId || !['inbox', 'scheduled'].includes(task.status) || task.date === targetDate) throw new Error('Only unfinished manual tasks can move to another date');
    }
    await this.persist(tasks.map(before => ({ before, after: { ...before, date: targetDate, status: 'inbox', startTime: undefined } })), 'reschedule');
  }
  async undo(taskId?: string): Promise<'restored' | 'inbox'> {
    if (this.busy) throw new Error('A task operation is already in progress');
    const index = taskId ? this.history.map(o => o.label === 'delete' && o.changes.some(c => c.before.id === taskId)).lastIndexOf(true) : this.history.length - 1;
    const operation = this.history[index];
    if (!operation) throw new Error('No operation to undo');
    this.busy = true;
    try {
      const snapshot = getDailyLogsSnapshot();
      const changes = operation.changes;
      const lookups = new Map<string, Map<string, Task>>();
      const lookup = (date: string): Map<string, Task> | undefined => {
        const cached = lookups.get(date);
        if (cached) return cached;
        const day = snapshot[date];
        if (!day) return undefined;
        const tasks = new Map<string, Task>();
        for (const task of day.tasks) {
          if (!tasks.has(task.id)) tasks.set(task.id, task);
        }
        lookups.set(date, tasks);
        return tasks;
      };
      const currentTasks: Task[] = [];
      // Check every change before modifying any task.
      for (const { before, after } of changes) {
        assertTaskInactive(before.id);
        const current = lookup(after.date)?.get(after.id);
        if (!current || !samePosition(current, after)) throw new Error('A later task change prevents this undo');
        currentTasks.push(current);
      }
      const logs: Record<string, DailyData> = { ...snapshot };
      const affectedDates = new Set<string>();
      for (const { before, after } of changes) {
        affectedDates.add(before.date);
        affectedDates.add(after.date);
      }
      affectedDates.forEach((date) => {
        const day = snapshot[date];
        if (day) logs[date] = { ...day, tasks: day.tasks.slice() };
      });
      const removals = new Map<string, Set<string>>();
      for (const { after } of changes) {
        let ids = removals.get(after.date);
        if (!ids) { ids = new Set<string>(); removals.set(after.date, ids); }
        ids.add(after.id);
      }
      removals.forEach((ids, date) => {
        const day = logs[date];
        if (day) logs[date] = { ...day, tasks: day.tasks.filter(task => !ids.has(task.id)) };
      });
      let result: 'restored' | 'inbox' = 'restored';
      for (let i = 0; i < changes.length; i += 1) {
        const { before } = changes[i];
        const current = currentTasks[i];
        const day = logs[before.date] || { date: before.date, tasks: [] };
        logs[before.date] = day;
        const restored = { ...current, ...position(before) };
        if (['scheduled', 'completed'].includes(restored.status) && restored.startTime
          && hasSchedulingConflict(day.tasks, restored.startTime, restored.durationMinutes)) {
          restored.status = 'inbox'; restored.startTime = undefined; result = 'inbox';
        }
        day.tasks.push(restored);
      }
      createAutomaticRecoveryPoint();
      saveAllDailyLogs(logs); await flushStorageWrites();
      this.history.splice(index, 1); return result;
    } finally { this.busy = false; }
  }
}

export const taskOperations = new TaskOperations();

if (typeof window !== 'undefined') window.addEventListener('mylifeos-storage-replaced', () => taskOperations.clear());
