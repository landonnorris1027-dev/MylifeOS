import { revisionCache } from './revisionCache';
import { normalizeTaskPriorities } from '../taskPriority';
import { DailyData } from '../../types';
import { KEYS, getStorageItem, safeParse, setStorageItem } from './localStorageStore';

const readLogs = revisionCache([KEYS.DAILY_LOGS], ([raw]) => normalizeTaskPriorities(safeParse<Record<string, DailyData>>(raw, {})));
export const getDailyLogsSnapshot = (): Readonly<Record<string, DailyData>> => readLogs();
const copyDay = (day: DailyData): DailyData => ({ ...day, tasks: day.tasks.map(task => ({ ...task })) });
export const getAllDailyLogs = (): Record<string, DailyData> => Object.fromEntries(
  Object.entries(readLogs()).map(([date, day]) => [date, copyDay(day)]));

export const saveAllDailyLogs = (logs: Record<string, DailyData>) => {
  setStorageItem(KEYS.DAILY_LOGS, JSON.stringify(normalizeTaskPriorities(logs)));
};

export const getDailyLogByDate = (date: string): DailyData | null => {
  const day = readLogs()[date];
  return day ? copyDay(day) : null;
};

export const saveDailyLog = (data: DailyData) => {
  saveAllDailyLogs({ ...getDailyLogsSnapshot(), [data.date]: data });
};

export const getCompletedMinutesByDate = (): Record<string, number> => {
  const allLogs = getDailyLogsSnapshot();
  const stats: Record<string, number> = {};

  for (const date of Object.keys(allLogs)) {
    let minutes = 0;
    for (const task of allLogs[date].tasks) {
      if (task.status === 'completed') minutes += task.actualFocusMinutes ?? task.durationMinutes;
    }
    if (minutes > 0) stats[date] = minutes;
  }

  return stats;
};
