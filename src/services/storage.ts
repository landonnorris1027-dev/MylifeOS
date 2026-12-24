import { normalizeTaskPriority } from './taskPriority';
import { revisionCache } from './storage/revisionCache';
import { KEYS, safeParse } from './storage/localStorageStore';
import { assertTaskInactive } from './taskActivity';
import { DailyData, Goal, Habit, Priority, Task, TaskPriority } from '../types';
import { assertNoUnresolvedFocusSessions, exportBackupJSON, exportAndroidCompatibleBackupJSON, exportDesktopCompatibleBackupJSON, ImportDataResult, importBackupJSON, previewImportBackupJSON } from './storage/backupService';
import { flushStorageWrites } from './storage/localStorageStore';
import { formatDateLocal, generateId, getTodayStr, parseDateLocal } from './storage/dateUtils';
import { getAllDailyLogs, getCompletedMinutesByDate, getDailyLogByDate, getDailyLogsSnapshot, saveAllDailyLogs, saveDailyLog } from './storage/dailyLogRepository';
import { getGoalsRecord, saveGoalsRecord } from './storage/goalRepository';
import { getHabitsRecord, saveHabitsRecord } from './storage/habitRepository';
import {
  RecoveryPoint,
  createAutomaticRecoveryPoint,
  createRecoveryPoint,
  getRecoveryPoints,
  restoreRecoveryPoint,
} from './storage/recoveryPointService';
import { reconcileCurrentAndFutureLogs, reconcileDayTasks } from './storage/taskPlanner';
import { hasSchedulingConflict } from './scheduling';

export { generateId, formatDateLocal, parseDateLocal, getTodayStr };
export type { ImportDataResult };
export type { RecoveryPoint };

export interface ProfileStats {
  totalFocusMinutes: number;
  completedTasks: number;
  totalTrackedTasks: number;
  completionRate: number;
  activeDays: number;
  currentStreakDays: number;
  longestStreakDays: number;
  averageDailyMinutes: number;
  bestDay: {
    date: string | null;
    minutes: number;
  };
  priorityMinutes: Record<TaskPriority, number>;
  goalMinutes: Record<string, number>;
  recentWeek: Array<{
    date: string;
    minutes: number;
  }>;
}

export interface ManualTaskInput {
  name: string;
  /** Kept for old callers; manual tasks always have no priority. */
  priority?: TaskPriority;
  durationMinutes: number;
  goalId?: string;
  note?: string;
}

export interface TaskSearchFilters {
  query?: string;
  from?: string;
  to?: string;
  goalId?: string;
  priority?: TaskPriority;
  status?: Task['status'];
}

const searchIndex = revisionCache([KEYS.DAILY_LOGS], ([raw]) => Object.values(safeParse<Record<string, DailyData>>(raw, {}))
  .flatMap(day => day.tasks.map(normalizeTaskPriority)).filter(task => task.status !== 'deleted')
  .sort((left, right) => right.date.localeCompare(left.date) || left.name.localeCompare(right.name))
  .map(task => ({ task, text: [task.name, task.note, task.review].map(value => value?.toLocaleLowerCase() || '').join('\0') })));
export const searchTasks = (filters: TaskSearchFilters, limit?: number): Task[] => {
  const query = filters.query?.trim().toLocaleLowerCase() || '';
  const max = limit !== undefined && limit >= 0 ? limit : Infinity;
  if (max === 0) return [];
  const index = searchIndex();
  const results: Task[] = [];
  for (let i = 0; i < index.length; i += 1) {
    const { task, text } = index[i];
    if ((!filters.from || task.date >= filters.from)
      && (!filters.to || task.date <= filters.to)
      && (!filters.goalId || task.goalId === filters.goalId)
      && (!filters.priority || task.priority === filters.priority)
      && (!filters.status || task.status === filters.status)
      && (!query || text.includes(query))) {
      results.push({ ...task });
      if (results.length >= max) break;
    }
  }
  return results;
};

export const getAllDataJSON = (desktopCompatible: boolean | 'android' = false) => {
  return (desktopCompatible === 'android' ? exportAndroidCompatibleBackupJSON : desktopCompatible ? exportDesktopCompatibleBackupJSON : exportBackupJSON)(getHabitsRecord(), getAllDailyLogs(), getGoalsRecord());
};

export const checkRestoreAllowed = () => assertNoUnresolvedFocusSessions();

export const importDataJSON = async (jsonStr: string): Promise<ImportDataResult> => {
  const preview = previewImportBackupJSON(jsonStr);
  if (!preview.ok) return preview;
  try { await assertNoUnresolvedFocusSessions(); }
  catch (error) { return { ...preview, ok: false, message: error instanceof Error ? error.message : 'Unresolved focus session' }; }
  try {
    const saved = createRecoveryPoint('pre-import', { force: true });
    await flushStorageWrites();
    if (!saved || !getRecoveryPoints().some((item) => item.id === saved.id)) {
      throw new Error('Pre-import recovery point was not retained');
    }
  }
  catch (error) { return { ...preview, ok: false, message: error instanceof Error ? error.message : 'Pre-import recovery point failed' }; }
  return importBackupJSON(jsonStr);
};

export const previewImportDataJSON = (jsonStr: string): ImportDataResult => {
  return previewImportBackupJSON(jsonStr);
};

export const getHabits = (): Habit[] => {
  return getHabitsRecord();
};

export const getGoals = (): Goal[] => {
  return getGoalsRecord();
};

export const saveGoals = (goals: Goal[]) => {
  createAutomaticRecoveryPoint();
  saveGoalsRecord(goals);
};

export const addGoal = (name: string) => {
  const goalName = name.trim();
  if (!goalName) return null;

  const goals = getGoalsRecord();
  const existing = goals.find((goal) => goal.name.toLowerCase() === goalName.toLowerCase());
  if (existing) return existing;

  const newGoal: Goal = {
    id: generateId(),
    name: goalName,
  };
  saveGoals([...goals, newGoal]);
  return newGoal;
};

export const saveHabits = (habits: Habit[]) => {
  createAutomaticRecoveryPoint();
  saveHabitsRecord(habits);
  reconcileCurrentAndFutureLogs(habits);
};

export const addHabit = (
  name: string,
  priority: Priority,
  quota: number,
  duration: number = 25,
  effectiveType: 'permanent' | 'range' = 'permanent',
  startDate?: string,
  endDate?: string,
  goalId?: string,
  weekdays?: number[],
) => {
  const habits = getHabitsRecord();
  const newHabit: Habit = {
    id: generateId(),
    goalId,
    name,
    priority,
    dailyQuota: quota,
    defaultDurationMinutes: duration,
    effectiveType,
    startDate,
    endDate,
    weekdays,
  };
  saveHabits([...habits, newHabit]);
  return newHabit;
};

export const addManualTask = (date: string, input: ManualTaskInput) => {
  const taskName = input.name.trim();
  if (!taskName) return null;

  const currentData = initializeDay(date);
  const newTask: Task = {
    id: generateId(),
    goalId: input.goalId,
    origin: 'manual',
    name: taskName,
    priority: 'none',
    status: 'inbox',
    date,
    durationMinutes: input.durationMinutes,
    note: input.note?.trim() || undefined,
  };

  saveDailyData({
    ...currentData,
    tasks: [...currentData.tasks, newTask],
  });

  return newTask;
};

export const updateHabit = (updatedHabit: Habit) => {
  const habits = getHabitsRecord();
  const nextHabits = habits.map((habit) => (
    habit.id === updatedHabit.id ? updatedHabit : habit
  ));
  saveHabits(nextHabits);
  return updatedHabit;
};

export const deleteHabit = (id: string) => {
  const habits = getHabitsRecord().filter((habit) => habit.id !== id);
  saveHabits(habits);
};

export const getDailyData = (date: string): DailyData | null => {
  return getDailyLogByDate(date);
};

export const saveDailyData = (data: DailyData) => {
  createAutomaticRecoveryPoint();
  saveDailyLog(data);
};

export const getDataRecoveryPoints = (): RecoveryPoint[] => {
  return getRecoveryPoints();
};

export const restoreDataRecoveryPoint = (id: string): Promise<ImportDataResult> => {
  return restoreRecoveryPoint(id);
};

export const getYearlyStats = (): Record<string, number> => {
  return getCompletedMinutesByDate();
};

const profileStatsCache = revisionCache([KEYS.DAILY_LOGS], () => buildProfileStats());
export const getProfileStats = (): ProfileStats => profileStatsCache(getTodayStr());

const buildProfileStats = (): ProfileStats => {
  const allLogs = getDailyLogsSnapshot();
  const today = getTodayStr();
  const relevantDates = Object.keys(allLogs)
    .filter((date) => date <= today)
    .sort();
  const completedMinutesByDate: Record<string, number> = {};

  const priorityMinutes: Record<TaskPriority, number> = {
    P1: 0,
    P2: 0,
    P3: 0,
    none: 0,
  };
  const goalMinutes: Record<string, number> = {};

  let totalFocusMinutes = 0;
  let completedTasks = 0;
  let totalTrackedTasks = 0;
  let activeDays = 0;
  let currentStreakDays = 0;
  let longestStreakDays = 0;
  let bestDay = { date: null as string | null, minutes: 0 };

  relevantDates.forEach((date) => {
    const dayData = allLogs[date];
    const visibleTasks = dayData.tasks.filter((task) => task.status !== 'deleted');
    const completedToday = visibleTasks.filter((task) => task.status === 'completed');
    const dayMinutes = completedToday.reduce((sum, task) => sum + (task.actualFocusMinutes ?? task.durationMinutes), 0);

    totalFocusMinutes += dayMinutes;
    completedTasks += completedToday.length;
    totalTrackedTasks += visibleTasks.length;

    completedToday.forEach((task) => {
      const taskMinutes = task.actualFocusMinutes ?? task.durationMinutes;
      priorityMinutes[task.priority] += taskMinutes;
      if (task.goalId) {
        goalMinutes[task.goalId] = (goalMinutes[task.goalId] || 0) + taskMinutes;
      }
    });

    if (dayMinutes > 0) {
      completedMinutesByDate[date] = dayMinutes;
      activeDays += 1;
      if (dayMinutes > bestDay.minutes) {
        bestDay = { date, minutes: dayMinutes };
      }
    }
  });

  if (relevantDates.length > 0) {
    let runningStreak = 0;
    const cursor = parseDateLocal(relevantDates[0]);
    const endDate = parseDateLocal(today);

    while (cursor <= endDate) {
      const cursorDate = formatDateLocal(cursor);
      const completedMinutes = completedMinutesByDate[cursorDate] || 0;

      if (completedMinutes > 0) {
        runningStreak += 1;
        if (runningStreak > longestStreakDays) {
          longestStreakDays = runningStreak;
        }
      } else {
        runningStreak = 0;
      }

      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const streakCursor = parseDateLocal(today);
  while (true) {
    const cursorDate = formatDateLocal(streakCursor);
    if ((completedMinutesByDate[cursorDate] || 0) > 0) {
      currentStreakDays += 1;
    } else {
      break;
    }
    streakCursor.setDate(streakCursor.getDate() - 1);
  }

  const recentWeek = Array.from({ length: 7 }, (_, index) => {
    const date = parseDateLocal(today);
    date.setDate(date.getDate() - (6 - index));
    const dateStr = formatDateLocal(date);
    const dayData = allLogs[dateStr];
    const minutes = dayData
      ? dayData.tasks
        .filter((task) => task.status === 'completed')
        .reduce((sum, task) => sum + (task.actualFocusMinutes ?? task.durationMinutes), 0)
      : 0;

    return { date: dateStr, minutes };
  });

  return {
    totalFocusMinutes,
    completedTasks,
    totalTrackedTasks,
    completionRate: totalTrackedTasks > 0 ? Math.round((completedTasks / totalTrackedTasks) * 100) : 0,
    activeDays,
    currentStreakDays,
    longestStreakDays,
    averageDailyMinutes: activeDays > 0 ? Math.round(totalFocusMinutes / activeDays) : 0,
    bestDay,
    priorityMinutes,
    goalMinutes,
    recentWeek,
  };
};

export const initializeDay = (dateStr: string = getTodayStr()): DailyData => {
  let currentData = getDailyLogByDate(dateStr);

  if (!currentData) {
    currentData = { date: dateStr, tasks: [] };
  }

  if (dateStr >= getTodayStr()) {
    const reconciled = reconcileDayTasks(currentData, getHabitsRecord(), getTodayStr());
    if (JSON.stringify(reconciled.tasks) !== JSON.stringify(currentData.tasks)) {
      createAutomaticRecoveryPoint();
      saveDailyLog(reconciled);
      return reconciled;
    }
  }

  return currentData;
};

export const updateTask = (task: Task) => {
  const data = getDailyLogByDate(task.date);
  if (!data) return;

  const newTasks = data.tasks.map((item) => (item.id === task.id ? task : item));
  createAutomaticRecoveryPoint();
  saveDailyLog({ ...data, tasks: newTasks });
};

export const deleteTaskFromDay = (taskId: string, date: string) => {
  assertTaskInactive(taskId);
  const data = getDailyLogByDate(date);
  if (!data) return;

  const newTasks = data.tasks.filter((task) => task.id !== taskId);
  createAutomaticRecoveryPoint();
  saveDailyLog({ ...data, tasks: newTasks });
};

export const deleteTaskForToday = (taskId: string, date: string) => {
  assertTaskInactive(taskId);
  const data = getDailyLogByDate(date);
  if (!data) return;

  const newTasks = data.tasks.map((task) => (
    task.id === taskId
      ? { ...task, status: 'deleted' as const, startTime: undefined }
      : task
  ));
  createAutomaticRecoveryPoint();
  saveDailyLog({ ...data, tasks: newTasks });
};

// Both dates live in one daily-logs storage value, so a failed write cannot
// leave a removed source task without its destination copy.
export const rescheduleManualTask = (taskId: string, sourceDate: string, targetDate: string): Task => {
  assertTaskInactive(taskId);
  const date = parseDateLocal(targetDate);
  if (formatDateLocal(date) !== targetDate || sourceDate === targetDate) {
    throw new Error('Choose a different valid date');
  }
  const logs = getAllDailyLogs();
  const source = logs[sourceDate];
  const task = source?.tasks.find((item) => item.id === taskId);
  if (!task || (task.origin !== 'manual' && task.habitId) || !['inbox', 'scheduled'].includes(task.status)) {
    throw new Error('Only unfinished manual tasks can be moved');
  }
  if (Object.values(logs).some((day) => day.date !== sourceDate && day.tasks.some((item) => item.id === taskId))) {
    throw new Error('Task ID already exists on another date');
  }
  const moved: Task = { ...task, date: targetDate, status: 'inbox', startTime: undefined };
  const target = logs[targetDate] || { date: targetDate, tasks: [] };
  const next = {
    ...logs,
    [sourceDate]: { ...source, tasks: source.tasks.filter((item) => item.id !== taskId) },
    [targetDate]: { ...target, tasks: [...target.tasks, moved] },
  };
  createAutomaticRecoveryPoint();
  saveAllDailyLogs(next);
  return moved;
};

export const restoreDeletedTask = (original: Task): 'restored' | 'inbox' => {
  assertTaskInactive(original.id);
  const day = getDailyLogByDate(original.date);
  const current = day?.tasks.find((task) => task.id === original.id);
  if (!day || current?.status !== 'deleted') throw new Error('Deleted task is no longer available');
  const conflict = original.status === 'scheduled' && original.startTime
    && hasSchedulingConflict(day.tasks.filter((task) => task.id !== original.id), original.startTime, original.durationMinutes);
  updateTask(conflict ? { ...original, status: 'inbox', startTime: undefined } : original);
  return conflict ? 'inbox' : 'restored';
};

export const reduceHabitQuota = (habitId: string) => {
  const habits = getHabitsRecord();
  const habitIndex = habits.findIndex((habit) => habit.id === habitId);
  if (habitIndex === -1) {
    console.warn('Storage: Habit not found', habitId);
    return;
  }

  const habit = habits[habitIndex];
  if (habit.dailyQuota > 1) {
    const updatedHabits = [...habits];
    updatedHabits[habitIndex] = { ...habit, dailyQuota: habit.dailyQuota - 1 };
    saveHabits(updatedHabits);
    return;
  }

  deleteHabit(habitId);
};
