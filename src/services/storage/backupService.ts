import { FocusSession, sameFocusSession, validateFocusSessions } from '../../main/focus-session';
import { getStorageItem } from './localStorageStore';
import { normalizeTaskPriorities } from '../taskPriority';
import { DailyData, Goal, Habit, Priority, Task, TaskStatus } from '../../types';
import { DATA_SCHEMA_VERSION, KEYS, commitStorageSnapshot } from './localStorageStore';
import { BackupSettings, readBackupSettings, settingsToEntries, validateBackupSettings } from './backupSettings';
import { getFocusSettings } from '../focusSettings';
import { isAndroid } from '../platform';
import { flushNativeWrites, refreshNativeTimers } from '../nativeRuntime';
import { electronIPC } from '../electronIPC';
import { TIMELINE_INTERVAL_MINUTES } from '../scheduling';

interface BackupPayloadV2 {
  schemaVersion: number;
  timestamp: string;
  goals?: Goal[];
  habits: Habit[];
  dailyLogs: Record<string, DailyData>;
  settings?: BackupSettings;
  focusSessions?: FocusSession[];
  exportKind?: string;
}

export const FAULT_EXPORT_KIND = 'fault-pending';

export type ImportFilterEntity = 'goal' | 'habit' | 'day' | 'task';
export type ImportFilterReason =
  | 'malformed-record'
  | 'missing-id'
  | 'duplicate-id'
  | 'missing-name'
  | 'invalid-field-type'
  | 'invalid-date'
  | 'invalid-value'
  | 'date-mismatch';
export interface ImportFilterDetail {
  entity: ImportFilterEntity;
  reason: ImportFilterReason;
  count: number;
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
  filteredDayCount?: number;
  filteredReasons?: ImportFilterDetail[];
  faultExport?: boolean;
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

class FilterCollector {
  private readonly details = new Map<string, ImportFilterDetail>();

  add(entity: ImportFilterEntity, reason: ImportFilterReason, count = 1): void {
    if (count <= 0) return;
    const key = `${entity}:${reason}`;
    const existing = this.details.get(key);
    if (existing) existing.count += count;
    else this.details.set(key, { entity, reason, count });
  }

  list(): ImportFilterDetail[] {
    return Array.from(this.details.values(), detail => ({ ...detail }));
  }
}

const sanitizeGoal = (value: unknown, seenGoalIds: Set<string>, filters: FilterCollector): Goal | null => {
  if (!isRecord(value)) {
    filters.add('goal', 'malformed-record');
    return null;
  }
  if (value.id === undefined || value.id === null || (typeof value.id === 'string' && !value.id.trim())) {
    filters.add('goal', 'missing-id');
    return null;
  }
  if (typeof value.id !== 'string') {
    filters.add('goal', 'invalid-field-type');
    return null;
  }
  if (seenGoalIds.has(value.id)) {
    filters.add('goal', 'duplicate-id');
    return null;
  }
  if (value.name === undefined || value.name === null || (typeof value.name === 'string' && !value.name.trim())) {
    filters.add('goal', 'missing-name');
    return null;
  }
  if (typeof value.name !== 'string') {
    filters.add('goal', 'invalid-field-type');
    return null;
  }

  seenGoalIds.add(value.id);
  return {
    id: value.id,
    name: value.name.trim(),
  };
};

const sanitizeHabit = (value: unknown, seenHabitIds: Set<string>, filters: FilterCollector): Habit | null => {
  if (!isRecord(value)) {
    filters.add('habit', 'malformed-record');
    return null;
  }
  const reject = (reason: ImportFilterReason): null => {
    filters.add('habit', reason);
    return null;
  };
  if (value.id === undefined || value.id === null || (typeof value.id === 'string' && !value.id.trim())) {
    return reject('missing-id');
  }
  if (typeof value.id !== 'string') return reject('invalid-field-type');
  if (seenHabitIds.has(value.id)) return reject('duplicate-id');
  if (value.name === undefined || value.name === null || (typeof value.name === 'string' && !value.name.trim())) {
    return reject('missing-name');
  }
  if (typeof value.name !== 'string') return reject('invalid-field-type');

  if (value.priority === undefined || value.priority === null) return reject('invalid-value');
  if (typeof value.priority !== 'string') return reject('invalid-field-type');
  if (!isValidPriority(value.priority)) return reject('invalid-value');

  if (value.dailyQuota === undefined || value.dailyQuota === null) return reject('invalid-value');
  if (typeof value.dailyQuota !== 'number') return reject('invalid-field-type');
  if (!isPositiveInteger(value.dailyQuota) || value.dailyQuota > 1440) return reject('invalid-value');

  if (value.defaultDurationMinutes === undefined || value.defaultDurationMinutes === null) return reject('invalid-value');
  if (typeof value.defaultDurationMinutes !== 'number') return reject('invalid-field-type');
  if (!isPositiveInteger(value.defaultDurationMinutes)) return reject('invalid-value');

  if (value.effectiveType === undefined || value.effectiveType === null) return reject('invalid-value');
  if (typeof value.effectiveType !== 'string') return reject('invalid-field-type');
  if (value.effectiveType !== 'permanent' && value.effectiveType !== 'range') return reject('invalid-value');

  let weekdays: number[] | undefined;
  if (value.weekdays !== undefined) {
    if (!Array.isArray(value.weekdays)) return reject('invalid-field-type');
    if (value.weekdays.length === 0
      || new Set(value.weekdays).size !== value.weekdays.length
      || value.weekdays.some((day: unknown) => !Number.isInteger(day) || (day as number) < 0 || (day as number) > 6)) {
      return reject('invalid-value');
    }
    weekdays = value.weekdays as number[];
  }

  let startDate: string | undefined;
  if (value.startDate !== undefined) {
    if (typeof value.startDate !== 'string') return reject('invalid-field-type');
    if (!isValidDateString(value.startDate)) return reject('invalid-date');
    startDate = value.startDate;
  }
  let endDate: string | undefined;
  if (value.endDate !== undefined) {
    if (typeof value.endDate !== 'string') return reject('invalid-field-type');
    if (!isValidDateString(value.endDate)) return reject('invalid-date');
    endDate = value.endDate;
  }
  if (startDate && endDate && startDate > endDate) return reject('invalid-value');

  let goalId: string | undefined;
  if (value.goalId !== undefined) {
    if (typeof value.goalId !== 'string') return reject('invalid-field-type');
    if (value.goalId.trim()) goalId = value.goalId;
  }

  seenHabitIds.add(value.id);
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
    weekdays,
  };
};

const sanitizeTask = (
  value: unknown,
  fallbackDate: string,
  seenTaskIds: Set<string>,
  filters: FilterCollector,
): Task | null => {
  if (!isRecord(value)) {
    filters.add('task', 'malformed-record');
    return null;
  }
  const reject = (reason: ImportFilterReason): null => {
    filters.add('task', reason);
    return null;
  };

  if (value.id === undefined || value.id === null || (typeof value.id === 'string' && !value.id.trim())) {
    return reject('missing-id');
  }
  if (typeof value.id !== 'string') return reject('invalid-field-type');
  if (seenTaskIds.has(value.id)) return reject('duplicate-id');
  if (value.name === undefined || value.name === null || (typeof value.name === 'string' && !value.name.trim())) {
    return reject('missing-name');
  }
  if (typeof value.name !== 'string') return reject('invalid-field-type');

  let taskDate: string;
  if (value.date === undefined) {
    taskDate = fallbackDate;
  } else if (typeof value.date !== 'string') {
    return reject('invalid-field-type');
  } else if (!isValidDateString(value.date)) {
    return reject('invalid-date');
  } else if (value.date !== fallbackDate) {
    return reject('date-mismatch');
  } else {
    taskDate = value.date;
  }

  let rawHabitId: string | undefined;
  if (value.habitId !== undefined) {
    if (typeof value.habitId !== 'string') return reject('invalid-field-type');
    if (isNonEmptyString(value.habitId)) rawHabitId = value.habitId.trim();
  }

  let origin: NonNullable<Task['origin']>;
  if (value.origin === undefined) {
    origin = rawHabitId ? 'habit' : 'manual';
  } else if (typeof value.origin !== 'string') {
    return reject('invalid-field-type');
  } else if (!isValidOrigin(value.origin)) {
    return reject('invalid-value');
  } else {
    origin = value.origin;
  }

  if (value.priority === undefined || value.priority === null) return reject('invalid-value');
  if (typeof value.priority !== 'string') return reject('invalid-field-type');
  if (!(isValidPriority(value.priority) || (origin === 'manual' && value.priority === 'none'))) {
    return reject('invalid-value');
  }

  if (value.status === undefined || value.status === null) return reject('invalid-value');
  if (typeof value.status !== 'string') return reject('invalid-field-type');
  if (!isValidStatus(value.status)) return reject('invalid-value');

  if (value.durationMinutes === undefined || value.durationMinutes === null) return reject('invalid-value');
  if (typeof value.durationMinutes !== 'number') return reject('invalid-field-type');
  if (!isPositiveInteger(value.durationMinutes)) return reject('invalid-value');

  if (value.actualFocusMinutes !== undefined) {
    if (typeof value.actualFocusMinutes !== 'number') return reject('invalid-field-type');
    if (!isPositiveInteger(value.actualFocusMinutes)) return reject('invalid-value');
  }
  if (value.historicalFocusMinutes !== undefined) {
    if (typeof value.historicalFocusMinutes !== 'number') return reject('invalid-field-type');
    if (!isPositiveInteger(value.historicalFocusMinutes)) return reject('invalid-value');
  }
  if (value.startTime !== undefined) {
    if (typeof value.startTime !== 'string') return reject('invalid-field-type');
    if (!isValidTimeString(value.startTime)) return reject('invalid-value');
  }

  let goalId: string | undefined;
  if (value.goalId !== undefined) {
    if (typeof value.goalId !== 'string') return reject('invalid-field-type');
    if (value.goalId.trim()) goalId = value.goalId;
  }
  if (value.note !== undefined && typeof value.note !== 'string') return reject('invalid-field-type');
  if (value.review !== undefined && typeof value.review !== 'string') return reject('invalid-field-type');

  // A backup may omit a habit rule that its tasks still reference. The task is
  // independently valid, so preserve the relationship and its history fields.
  if (origin === 'habit' && !rawHabitId) return reject('invalid-value');

  seenTaskIds.add(value.id);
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

const sanitizeDailyData = (
  value: unknown,
  dateKey: string,
  seenTaskIds: Set<string>,
  filters: FilterCollector,
): { day: DailyData | null; filteredTaskCount: number } => {
  if (!isRecord(value) || !Array.isArray(value.tasks)) {
    filters.add('day', 'malformed-record');
    return { day: null, filteredTaskCount: 0 };
  }

  const originalTaskCount = value.tasks.length;
  const rejectDay = (reason: ImportFilterReason) => {
    filters.add('day', reason);
    if (originalTaskCount > 0) filters.add('task', reason, originalTaskCount);
    return { day: null, filteredTaskCount: originalTaskCount };
  };

  if (!isValidDateString(dateKey)) return rejectDay('invalid-date');
  if (value.date !== undefined) {
    if (typeof value.date !== 'string') return rejectDay('invalid-field-type');
    if (!isValidDateString(value.date)) return rejectDay('invalid-date');
    if (value.date !== dateKey) return rejectDay('date-mismatch');
  }

  const tasks: Task[] = [];
  for (const task of value.tasks) {
    const sanitized = sanitizeTask(task, dateKey, seenTaskIds, filters);
    if (sanitized) tasks.push(sanitized);
  }

  return {
    day: { date: dateKey, tasks },
    filteredTaskCount: originalTaskCount - tasks.length,
  };
};

const sanitizeDailyLogs = (
  value: unknown,
  filters: FilterCollector,
): { dailyLogs: Record<string, DailyData>; filteredTaskCount: number; filteredDayCount: number } => {
  if (!isRecord(value)) {
    return { dailyLogs: {}, filteredTaskCount: 0, filteredDayCount: 0 };
  }

  const seenTaskIds = new Set<string>();
  const dailyLogs: Record<string, DailyData> = {};
  let filteredTaskCount = 0;
  let filteredDayCount = 0;
  for (const [dateKey, dayValue] of Object.entries(value)) {
    const sanitized = sanitizeDailyData(dayValue, dateKey, seenTaskIds, filters);
    if (sanitized.day) dailyLogs[dateKey] = sanitized.day;
    else filteredDayCount += 1;
    filteredTaskCount += sanitized.filteredTaskCount;
  }
  return { dailyLogs, filteredTaskCount, filteredDayCount };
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
  filteredDayCount: number;
  filteredReasons: ImportFilterDetail[];
  faultExport: boolean;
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
  const filters = new FilterCollector();
  const seenGoalIds = new Set<string>();
  const goals = rawGoals
    .map((goal) => sanitizeGoal(goal, seenGoalIds, filters))
    .filter((goal): goal is Goal => goal !== null);

  const rawHabits = Array.isArray(raw.habits) ? raw.habits : [];
  const seenHabitIds = new Set<string>();
  const habits = rawHabits
    .map((habit) => sanitizeHabit(habit, seenHabitIds, filters))
    .filter((habit): habit is Habit => habit !== null);
  const { dailyLogs, filteredTaskCount, filteredDayCount } = sanitizeDailyLogs(raw.dailyLogs, filters);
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
    filteredDayCount,
    filteredReasons: filters.list(),
    faultExport: raw.exportKind === FAULT_EXPORT_KIND,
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
    filteredDayCount: normalized.filteredDayCount,
    filteredReasons: normalized.filteredReasons,
    faultExport: normalized.faultExport,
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
  if ((result.filteredDayCount || 0) > 0) filteredParts.push(`${result.filteredDayCount} invalid days`);
  if (result.filteredHabitCount > 0) filteredParts.push(`${result.filteredHabitCount} invalid habits`);
  if (result.filteredTaskCount > 0) filteredParts.push(`${result.filteredTaskCount} invalid tasks`);
  const filtered = filteredParts.length > 0 ? ` Filtered ${filteredParts.join(', ')}.` : '';
  const reasons = result.filteredReasons?.length
    ? ` Filter reasons: ${result.filteredReasons.map(detail => `${detail.entity} ${detail.reason} x${detail.count}`).join('; ')}.`
    : '';
  const fault = result.faultExport
    ? ' Fault recovery export; not a regular full backup.'
    : '';
  return `${summary}${migration}${filtered}${reasons}${fault}`;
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
  filteredDayCount: 0,
  filteredReasons: [],
  faultExport: false,
  migratedFromVersion: null,
  schemaVersion: DATA_SCHEMA_VERSION,
});

export const UNRESOLVED_FOCUS_MESSAGE = '请先结束当前专注或休息，再导入或恢复。 / Finish the current session before restoring.';

/** Fail closed when any active, paused, pending or unreadable focus session exists. */
export const assertNoUnresolvedFocusSessions = async (): Promise<void> => {
  if (isAndroid()) {
    await flushNativeWrites();
    if ((await refreshNativeTimers()).some(session => session.state !== 'completed')) {
      throw new Error(UNRESOLVED_FOCUS_MESSAGE);
    }
    return;
  }
  if (typeof window === 'undefined' || typeof window.electronAPI?.invoke !== 'function') {
    if ((await electronIPC.getActiveTimers()).length > 0) {
      throw new Error(UNRESOLVED_FOCUS_MESSAGE);
    }
    return;
  }
  const [active, recoveries, pending] = await Promise.all([
    window.electronAPI.invoke('pomodoro-get-active-timers'),
    window.electronAPI.invoke('pomodoro-get-pending-recoveries'),
    window.electronAPI.invoke('pomodoro-pending-state'),
  ]);
  if (!Array.isArray(active) || !Array.isArray(recoveries)) {
    throw new Error('当前专注状态无法核对，已停止导入。 / Cannot verify focus sessions; import stopped.');
  }
  if (active.length > 0 || recoveries.length > 0 || pending != null) {
    throw new Error(UNRESOLVED_FOCUS_MESSAGE);
  }
};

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
    if (isAndroid() && !recover) await assertNoUnresolvedFocusSessions();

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
  delete payload.settings.focus.focusDisplayMode;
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
  delete payload.settings.focus.focusDisplayMode;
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
