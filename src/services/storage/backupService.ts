import { FocusSession, sameFocusSession, validateFocusSessions } from '../../main/focus-session';
import { getStorageItem } from './localStorageStore';
import { normalizeTaskPriorities } from '../taskPriority';
import { DailyData, Goal, Habit, Priority, Task, TaskStatus } from '../../types';
import { DATA_SCHEMA_VERSION, KEYS, commitStorageSnapshot } from './localStorageStore';
import { BackupSettings, readBackupSettings, settingsToEntries, validateBackupSettings } from './backupSettings';
import { getFocusSettings } from '../focusSettings';
import { isAndroid } from '../platform';
import { flushNativeWrites, refreshNativeTimers } from '../nativeRuntime';
import { TIMELINE_INTERVAL_MINUTES } from '../scheduling';

interface BackupPayloadV2 {
  schemaVersion: number;
  timestamp: string;
  goals?: Goal[];
  habits: Habit[];
  dailyLogs: Record<string, DailyData>;
  settings?: BackupSettings;
  focusSessions?: FocusSession[];
}

interface LegacyBackupPayloadV1 {
  timestamp?: string;
  habits?: unknown;
  dailyLogs?: unknown;
}

export interface ImportDataResult {
  ok: boolean;
  message: string;
  pendingFocusIds?: string[];
  importedHabitCount: number;
  importedDayCount: number;
  filteredHabitCount: number;
  filteredTaskCount: number;
  migratedFromVersion: number | null;
  schemaVersion: number;
  importedGoalCount: number;
  importedTaskCount: number;
  importedSettingCount: number;
  filteredGoalCount: number;
}

type ImportResultBase = Omit<ImportDataResult, 'ok' | 'message'>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const isNonEmptyString = (value: unknown): value is string => {
  return typeof value === 'string' && value.trim().length > 0;
};

const isPositiveInteger = (value: unknown): value is number => {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
};

const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

const isValidTimeString = (value: unknown): value is string => {
  return typeof value === 'string' && TIME_RE.test(value);
};

const isValidPriority = (value: unknown): value is Priority => {
  return value === 'P1' || value === 'P2' || value === 'P3';
};

const isValidStatus = (value: unknown): value is TaskStatus => {
  return value === 'inbox' || value === 'scheduled' || value === 'completed' || value === 'deleted';
};

const isValidOrigin = (value: unknown): value is NonNullable<Task['origin']> => {
  return value === 'habit' || value === 'manual';
};

const sanitizeGoal = (value: unknown, seenGoalIds: Set<string>): Goal | null => {
  if (!isRecord(value)) return null;
  if (
    !isNonEmptyString(value.id) ||
    seenGoalIds.has(value.id) ||
    !isNonEmptyString(value.name)
  ) {
    return null;
  }

  seenGoalIds.add(value.id);
  return {
    id: value.id,
    name: value.name.trim(),
  };
};

const sanitizeHabit = (value: unknown, seenHabitIds: Set<string>, validGoalIds: Set<string>): Habit | null => {
  if (!isRecord(value)) return null;
  if (
    !isNonEmptyString(value.id) ||
    seenHabitIds.has(value.id) ||
    !isNonEmptyString(value.name) ||
    !isValidPriority(value.priority) ||
    !isPositiveInteger(value.dailyQuota) || value.dailyQuota > 1440 ||
    !isPositiveInteger(value.defaultDurationMinutes) ||
    (value.effectiveType !== 'permanent' && value.effectiveType !== 'range') ||
    (value.weekdays !== undefined && (!Array.isArray(value.weekdays) || value.weekdays.length === 0
      || new Set(value.weekdays).size !== value.weekdays.length
      || value.weekdays.some((day: unknown) => !Number.isInteger(day) || (day as number) < 0 || (day as number) > 6)))
  ) {
    return null;
  }

  const startDate = typeof value.startDate === 'string' ? value.startDate : undefined;
  const endDate = typeof value.endDate === 'string' ? value.endDate : undefined;
  if ((startDate && !isValidDateString(startDate)) || (endDate && !isValidDateString(endDate))) {
    return null;
  }
  if (startDate && endDate && startDate > endDate) {
    return null;
  }

  seenHabitIds.add(value.id);
  const goalId = typeof value.goalId === 'string' && validGoalIds.has(value.goalId) ? value.goalId : undefined;

  return {
    id: value.id,
    goalId,
    name: value.name.trim(),
    priority: value.priority,
    dailyQuota: value.dailyQuota,
    defaultDurationMinutes: value.defaultDurationMinutes,
    effectiveType: value.effectiveType,
    startDate,
    endDate,
    weekdays: value.weekdays as number[] | undefined,
  };
};

const sanitizeTask = (
  value: unknown,
  fallbackDate: string,
  validGoalIds: Set<string>,
  seenTaskIds: Set<string>,
): Task | null => {
  if (!isRecord(value)) return null;

  const taskDate = typeof value.date === 'string' ? value.date : fallbackDate;
  const rawHabitId = isNonEmptyString(value.habitId) ? value.habitId.trim() : undefined;
  const origin = isValidOrigin(value.origin) ? value.origin : (rawHabitId ? 'habit' : 'manual');

  if (
    !isNonEmptyString(value.id) ||
    seenTaskIds.has(value.id) ||
    !isNonEmptyString(value.name) ||
    !(isValidPriority(value.priority) || origin === 'manual' && value.priority === 'none') ||
    !isValidStatus(value.status) ||
    !isPositiveInteger(value.durationMinutes) ||
    (value.actualFocusMinutes !== undefined && !isPositiveInteger(value.actualFocusMinutes)) ||
    (value.historicalFocusMinutes !== undefined && !isPositiveInteger(value.historicalFocusMinutes)) ||
    !isValidDateString(taskDate) ||
    taskDate !== fallbackDate ||
    (value.startTime !== undefined && !isValidTimeString(value.startTime))
  ) {
    return null;
  }
  // A backup may omit a habit rule that its tasks still reference. The task is
  // independently valid, so preserve the relationship and its history fields.
  if (origin === 'habit' && !rawHabitId) return null;

  seenTaskIds.add(value.id);
  const goalId = isNonEmptyString(value.goalId) ? value.goalId : undefined;
  const note = typeof value.note === 'string' ? value.note.slice(0, 1000) : undefined;
  const review = typeof value.review === 'string' ? value.review.slice(0, 1000) : undefined;

  return {
    id: value.id,
    habitId: rawHabitId,
    goalId,
    origin,
    name: value.name.trim(),
    priority: origin === 'manual' ? 'none' : value.priority as Priority,
    status: value.status,
    date: taskDate,
    startTime: typeof value.startTime === 'string' ? value.startTime : undefined,
    durationMinutes: value.durationMinutes,
    actualFocusMinutes: typeof value.actualFocusMinutes === 'number' ? value.actualFocusMinutes : undefined,
    historicalFocusMinutes: typeof value.historicalFocusMinutes === 'number' ? value.historicalFocusMinutes : undefined,
    note,
    review,
  };
};

const countRawTasks = (value: unknown): number => {
  return isRecord(value) && Array.isArray(value.tasks) ? value.tasks.length : 0;
};

const sanitizeDailyData = (
  value: unknown,
  dateKey: string,
  validGoalIds: Set<string>,
  seenTaskIds: Set<string>,
): { day: DailyData | null; filteredTaskCount: number } => {
  if (!isRecord(value) || !Array.isArray(value.tasks)) {
    return { day: null, filteredTaskCount: 0 };
  }

  const date = typeof value.date === 'string' ? value.date : dateKey;
  const originalTaskCount = value.tasks.length;
  if (!isValidDateString(dateKey) || !isValidDateString(date) || date !== dateKey) {
    return { day: null, filteredTaskCount: originalTaskCount };
  }

  const tasks = value.tasks
    .map((task) => sanitizeTask(task, date, validGoalIds, seenTaskIds))
    .filter((task): task is Task => task !== null);

  return {
    day: { date, tasks },
    filteredTaskCount: originalTaskCount - tasks.length,
  };
};

const sanitizeDailyLogs = (
  value: unknown,
  validGoalIds: Set<string>,
): { dailyLogs: Record<string, DailyData>; filteredTaskCount: number } => {
  if (!isRecord(value)) {
    return { dailyLogs: {}, filteredTaskCount: 0 };
  }

  const seenTaskIds = new Set<string>();
  return Object.entries(value).reduce<{ dailyLogs: Record<string, DailyData>; filteredTaskCount: number }>(
    (acc, [dateKey, dayValue]) => {
      const sanitized = sanitizeDailyData(dayValue, dateKey, validGoalIds, seenTaskIds);
      if (sanitized.day) {
        acc.dailyLogs[dateKey] = sanitized.day;
      } else if (sanitized.filteredTaskCount === 0) {
        acc.filteredTaskCount += countRawTasks(dayValue);
      }
      acc.filteredTaskCount += sanitized.filteredTaskCount;
      return acc;
    },
    { dailyLogs: {}, filteredTaskCount: 0 },
  );
};

// Fault exports contain a Windows outbox or a frozen Android operation.
// A timer id alone cannot identify a session or reconstruct elapsed time.
function recoverPending(raw: Record<string, unknown>, sessions: FocusSession[], logs: Record<string, DailyData>) {
  const windows = raw.unsavedTimerState;
  const android = raw.unsavedTimerOperation;
  if (windows == null && android == null) return [];
  const fail = (): never => {
    throw Error('待提交专注无法核对。请保留原文件，在原设备重试保存、处理未结束的计时器，核对记录后重新导出。 / Keep the original. Retry saving on the source device, resolve timers, verify history and export again.');
  };
  if (raw.schemaVersion !== 8 || (windows != null && android != null)) return fail();
  let pending: FocusSession[];
  if (isRecord(windows)) {
    try { pending = validateFocusSessions(windows.pendingCompletions); } catch { return fail(); }
    if (windows.activeTimers !== undefined && (!Array.isArray(windows.activeTimers) || windows.activeTimers.length)) return fail();
    if (windows.pendingRecoveries !== undefined && (!Array.isArray(windows.pendingRecoveries)
      || windows.pendingRecoveries.some(r => !isRecord(r) || ![...sessions, ...pending].some(s => s.id === r.recoveryId)))) return fail();
  } else if (isRecord(android)) {
    try { pending = validateFocusSessions([android.completion]); } catch { return fail(); }
    const [session] = pending;
    if (android.timerId !== session.timerId || android.action !== (session.result === 'completed' ? 'complete' : 'stop')) return fail();
  } else return fail();

  const known = new Map(sessions.map(s => [s.id, s]));
  for (const session of pending) {
    const existing = known.get(session.id);
    if (existing) {
      if (!sameFocusSession(existing, session)) return fail();
    } else sessions.push(session);
    const task = logs[session.taskDate]?.tasks.find(item => item.id === session.taskId);
    if (task && session.result === 'completed' && task.status !== 'deleted' && (!existing || task.status !== 'completed')) {
      task.status = 'completed';
      task.actualFocusMinutes = Math.max(1, Math.round(session.actualFocusSeconds / 60));
    }
  }
  return pending.map(s => s.id);
}

const normalizeBackupPayload = (
  raw: unknown,
): {
  pendingFocusIds: string[];
  payload: BackupPayloadV2;
  migratedFromVersion: number | null;
  filteredGoalCount: number;
  filteredHabitCount: number;
  filteredTaskCount: number;
} => {
  if (!isRecord(raw)) {
    throw new Error('Invalid backup payload');
  }

  const schemaVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1;
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || (raw.schemaVersion !== undefined && typeof raw.schemaVersion !== 'number')) {
    throw new Error('Invalid backup schema version');
  }
  if (schemaVersion > DATA_SCHEMA_VERSION) {
    throw new Error(`Unsupported backup schema version: ${schemaVersion}`);
  }
  if (!Array.isArray(raw.habits) || !isRecord(raw.dailyLogs) || (raw.goals !== undefined && !Array.isArray(raw.goals))) {
    throw new Error('Backup must contain habits and dailyLogs');
  }
  const settings = raw.settings === undefined ? undefined : validateBackupSettings(raw.settings);
  if (schemaVersion >= 5 && (!settings || Object.keys(settings).length !== 5)) throw new Error('Incomplete backup settings');
  if (settings?.focus) {
    const focus = settings.focus as Record<string, unknown>;
    if (schemaVersion >= 7 && typeof focus.vibrationEnabled !== 'boolean') throw new Error('Incomplete vibration preference');
    settings.focus = { ...focus, vibrationEnabled: typeof focus.vibrationEnabled === 'boolean'
      ? focus.vibrationEnabled : getFocusSettings().vibrationEnabled !== false };
  }

  if (settings?.planner) {
    const planner = settings.planner as Record<string, unknown>;
    if (schemaVersion >= 8 && ![5, 15, 30].includes(planner.intervalMinutes as number)) throw new Error('Invalid scheduling precision');
    settings.planner = { ...planner, intervalMinutes: TIMELINE_INTERVAL_MINUTES };
  }

  const rawGoals = Array.isArray(raw.goals) ? raw.goals : [];
  const seenGoalIds = new Set<string>();
  const goals = rawGoals
    .map((goal) => sanitizeGoal(goal, seenGoalIds))
    .filter((goal): goal is Goal => goal !== null);
  const goalIds = new Set(goals.map((goal) => goal.id));

  const rawHabits = Array.isArray(raw.habits) ? raw.habits : [];
  const seenHabitIds = new Set<string>();
  const habits = rawHabits
    .map((habit) => sanitizeHabit(habit, seenHabitIds, goalIds))
    .filter((habit): habit is Habit => habit !== null);
  const { dailyLogs, filteredTaskCount } = sanitizeDailyLogs(raw.dailyLogs, goalIds);
  const focusSessions = schemaVersion >= 8 ? validateFocusSessions(raw.focusSessions) : [];
  const timestamp = typeof raw.timestamp === 'string' ? raw.timestamp : new Date().toISOString();

  return {
    pendingFocusIds: recoverPending(raw, focusSessions, dailyLogs),
    payload: {
      schemaVersion: DATA_SCHEMA_VERSION,
      timestamp,
      goals,
      habits,
      dailyLogs: normalizeTaskPriorities(dailyLogs),
      settings,
      focusSessions,
    },
    migratedFromVersion: schemaVersion < DATA_SCHEMA_VERSION ? schemaVersion : null,
    filteredGoalCount: rawGoals.length - goals.length,
    filteredHabitCount: rawHabits.length - habits.length,
    filteredTaskCount,
  };
};

const buildImportResultBase = (
  normalized: ReturnType<typeof normalizeBackupPayload>,
): ImportResultBase => {
  const data = normalized.payload;

  return {
    pendingFocusIds: normalized.pendingFocusIds,
    importedHabitCount: data.habits.length,
    importedGoalCount: data.goals?.length || 0,
    importedTaskCount: Object.values(data.dailyLogs).reduce((sum, day) => sum + day.tasks.length, 0),
    importedSettingCount: Object.keys(data.settings || {}).length,
    filteredGoalCount: normalized.filteredGoalCount,
    importedDayCount: Object.keys(data.dailyLogs).length,
    filteredHabitCount: normalized.filteredHabitCount,
    filteredTaskCount: normalized.filteredTaskCount,
    migratedFromVersion: normalized.migratedFromVersion,
    schemaVersion: DATA_SCHEMA_VERSION,
  };
};

const buildImportSuccessMessage = (result: ImportResultBase) => {
  const summary = `Imported ${result.importedHabitCount} habits and ${result.importedDayCount} daily logs.`;
  const migration = result.migratedFromVersion !== null
    ? ` Migrated schema from v${result.migratedFromVersion} to v${result.schemaVersion}.`
    : '';
  const filteredParts: string[] = [];
  if (result.filteredHabitCount > 0) filteredParts.push(`${result.filteredHabitCount} invalid habits`);
  if (result.filteredTaskCount > 0) filteredParts.push(`${result.filteredTaskCount} invalid tasks`);
  const filtered = filteredParts.length > 0 ? ` Filtered ${filteredParts.join(' and ')}.` : '';
  return `${summary}${migration}${filtered}`;
};

const buildImportFailureResult = (e: unknown): ImportDataResult => ({
  ok: false,
  message: e instanceof Error ? e.message : 'Import failed',
  importedHabitCount: 0,
  importedGoalCount: 0,
  importedTaskCount: 0,
  importedSettingCount: 0,
  filteredGoalCount: 0,
  importedDayCount: 0,
  filteredHabitCount: 0,
  filteredTaskCount: 0,
  migratedFromVersion: null,
  schemaVersion: DATA_SCHEMA_VERSION,
});

export const exportBackupJSON = (habits: Habit[], dailyLogs: Record<string, DailyData>, goals: Goal[] = [], settings = readBackupSettings()) => {
  return JSON.stringify(
    {
      schemaVersion: DATA_SCHEMA_VERSION,
      timestamp: new Date().toISOString(),
      goals,
      habits,
      dailyLogs: normalizeTaskPriorities(dailyLogs),
      settings,
      focusSessions: validateFocusSessions(JSON.parse(getStorageItem(KEYS.FOCUS_SESSIONS) || '[]')),
    },
    null,
    2,
  );
};

export const importBackupJSON = async (jsonStr: string, recover = false): Promise<ImportDataResult> => {
  try {
    const parsed = JSON.parse(jsonStr) as BackupPayloadV2 | LegacyBackupPayloadV1;
    const normalized = normalizeBackupPayload(parsed);
    const data = normalized.payload;
    if (isAndroid() && !recover) {
      await flushNativeWrites();
      if ((await refreshNativeTimers()).some(session => session.state !== 'completed')) {
        throw new Error('请先结束当前专注或休息，再导入或恢复。 / Finish the current session before restoring.');
      }
    }

    // Preserve the verified snapshot exactly; normal day initialization reconciles habits later.
    await commitStorageSnapshot({
      [KEYS.FOCUS_SESSIONS]: JSON.stringify(data.focusSessions || []),
      [KEYS.GOALS]: JSON.stringify(data.goals || []),
      [KEYS.HABITS]: JSON.stringify(data.habits),
      [KEYS.DAILY_LOGS]: JSON.stringify(data.dailyLogs),
      ...settingsToEntries(data.settings || {}),
    }, recover);

    const resultBase = buildImportResultBase(normalized);

    return {
      ok: true,
      message: buildImportSuccessMessage(resultBase),
      ...resultBase,
    };
  } catch (e) {
    console.error('Import failed', e);
    return buildImportFailureResult(e);
  }
};

/** Explicit exchange format for desktop 0.1.3; vibration stays on the receiving device. */
const omitRetainedHistory = (payload: BackupPayloadV2) => {
  for (const day of Object.values(payload.dailyLogs)) for (const task of day.tasks) delete task.historicalFocusMinutes;
};
export const exportDesktopCompatibleBackupJSON = (habits: Habit[], dailyLogs: Record<string, DailyData>, goals: Goal[] = []) => {
  const payload = JSON.parse(exportBackupJSON(habits, dailyLogs, goals));
  payload.schemaVersion = 6;
  for (const day of Object.values(payload.dailyLogs) as DailyData[]) for (const task of day.tasks) {
    if (task.priority === 'none') task.priority = 'P3';
  }
  delete payload.focusSessions;
  delete payload.settings.planner.intervalMinutes;
  delete payload.settings.focus.vibrationEnabled;
  omitRetainedHistory(payload);
  return JSON.stringify(payload, null, 2);
};

export const exportAndroidCompatibleBackupJSON = (habits: Habit[], dailyLogs: Record<string, DailyData>, goals: Goal[] = []) => {
  const payload = JSON.parse(exportBackupJSON(habits, dailyLogs, goals));
  payload.schemaVersion = 7;
  for (const day of Object.values(payload.dailyLogs) as DailyData[]) for (const task of day.tasks) {
    if (task.priority === 'none') task.priority = 'P3';
  }
  delete payload.focusSessions; delete payload.settings.planner.intervalMinutes;
  omitRetainedHistory(payload);
  return JSON.stringify(payload, null, 2);
};

export const previewImportBackupJSON = (jsonStr: string): ImportDataResult => {
  try {
    const parsed = JSON.parse(jsonStr) as BackupPayloadV2 | LegacyBackupPayloadV1;
    const normalized = normalizeBackupPayload(parsed);
    const resultBase = buildImportResultBase(normalized);

    return {
      ok: true,
      message: buildImportSuccessMessage(resultBase),
      ...resultBase,
    };
  } catch (e) {
    return buildImportFailureResult(e);
  }
};
