import { DailyData, Task } from '../types';

/** Legacy manual tasks are recognized even before the origin field existed. */
export const normalizeTaskPriority = (task: Task): Task =>
  (task.origin === 'manual' || !task.habitId) && task.priority !== 'none'
    ? { ...task, priority: 'none' } : task;

export const normalizeTaskPriorities = (logs: Record<string, DailyData>): Record<string, DailyData> => {
  let changed = false;
  const normalized: Record<string, DailyData> = {};
  for (const date of Object.keys(logs)) {
    const day = logs[date];
    let tasks: Task[] | null = null;
    for (let i = 0; i < day.tasks.length; i += 1) {
      const task = day.tasks[i];
      const next = normalizeTaskPriority(task);
      if (next !== task) {
        if (!tasks) tasks = day.tasks.slice();
        tasks[i] = next;
      }
    }
    if (tasks) {
      changed = true;
      normalized[date] = { ...day, tasks };
    } else {
      normalized[date] = day;
    }
  }
  return changed ? normalized : logs;
};
