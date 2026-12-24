import { isTaskPriority, Task } from '../../types';
import { getDailyData, getTodayStr } from '../../services/storage';
import { PomodoroRecoveryData, PomodoroUpdateData, electronIPC } from '../../services/electronIPC';
import type { TimerSessionSnapshot } from '../../components/PomodoroTimer';

export const findStoredTimerTask = (taskId?: string | null, taskDate?: string | null): Task | null => {
  if (!taskId || !taskDate) return null;
  return getDailyData(taskDate)?.tasks.find((task) => task.id === taskId) || null;
};

export const isTaskCompleted = (task: Task): boolean => task.status === 'completed'
  || findStoredTimerTask(task.id, task.date)?.status === 'completed';

export const getTimerTaskHabitId = (timer: Pick<PomodoroUpdateData | PomodoroRecoveryData, 'taskId' | 'taskDate' | 'taskHabitId'>) => {
  if (typeof timer.taskHabitId === 'string' && timer.taskHabitId) {
    return timer.taskHabitId;
  }

  return findStoredTimerTask(timer.taskId, timer.taskDate)?.habitId || null;
};

export const isRestoredSessionAlive = async (snapshot: TimerSessionSnapshot): Promise<boolean> => {
  const timers = await electronIPC.getActiveTimers();
  return timers.some((timer) => (
    timer.timerId === snapshot.timerId || timer.timerId === `${snapshot.timerId}_break`
  ));
};

export const buildTaskFromRecovery = (recovery: PomodoroRecoveryData): Task | null => {
  if (!recovery.taskId || !recovery.taskName || !recovery.taskDate || !isTaskPriority(recovery.taskPriority) || !recovery.taskDurationMinutes) {
    return null;
  }

  const storedTask = findStoredTimerTask(recovery.taskId, recovery.taskDate);
  const habitId = getTimerTaskHabitId(recovery);

  return {
    id: recovery.taskId,
    habitId: habitId || undefined,
    origin: habitId ? 'habit' : 'manual',
    name: recovery.taskName,
    priority: habitId ? recovery.taskPriority : 'none',
    status: 'scheduled',
    date: recovery.taskDate,
    startTime: storedTask?.startTime,
    durationMinutes: recovery.taskDurationMinutes,
  };
};

/** Panel context for orphan/legacy sessions; this never inserts a daily task. */
export const buildTimerDisplayTask = (timer: PomodoroUpdateData, fallbackName: string): Task => {
  const stored = timer.taskId && timer.taskDate ? findStoredTimerTask(timer.taskId, timer.taskDate) : null;
  return stored || {
    id: timer.taskId || timer.timerId, date: timer.taskDate || getTodayStr(),
    name: timer.taskName || fallbackName, priority: getTimerTaskHabitId(timer) && isTaskPriority(timer.taskPriority) ? timer.taskPriority : 'none',
    habitId: getTimerTaskHabitId(timer) || undefined, origin: timer.taskHabitId ? 'habit' : 'manual',
    status: 'scheduled', durationMinutes: timer.taskDurationMinutes || Math.max(1, Math.ceil(timer.duration / 60)),
  };
};
