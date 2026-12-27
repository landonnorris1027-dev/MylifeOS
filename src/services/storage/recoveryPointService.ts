import { DailyData, Goal, Habit } from '../../types';
import { ImportDataResult, assertNoUnresolvedFocusSessions, exportBackupJSON, importBackupJSON, previewImportBackupJSON } from './backupService';
import { formatDateLocal } from './dateUtils';
import { DATA_SCHEMA_VERSION, KEYS, flushStorageWrites, getStorageItem, safeParse, setStorageItem } from './localStorageStore';

export type RecoveryPointReason = 'auto-daily' | 'pre-import' | 'pre-recovery-restore';

export interface RecoveryPoint {
  id: string;
  createdAt: string;
  reason: RecoveryPointReason;
  habitCount: number;
  dayCount: number;
  backupJson: string;
}

const MAX_RECOVERY_POINTS = 7;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const normalizeRecoveryPoints = (value: unknown): RecoveryPoint[] => {
  if (!Array.isArray(value)) return [];

  return value.filter((point): point is RecoveryPoint => {
    return (
      isRecord(point) &&
      typeof point.id === 'string' &&
      typeof point.createdAt === 'string' &&
      (point.reason === 'auto-daily' || point.reason === 'pre-import' || point.reason === 'pre-recovery-restore') &&
      typeof point.habitCount === 'number' &&
      typeof point.dayCount === 'number' &&
      typeof point.backupJson === 'string'
    );
  });
};

const readRecoveryPoints = () => {
  return normalizeRecoveryPoints(safeParse<unknown>(getStorageItem(KEYS.RECOVERY_POINTS), []));
};

const writeRecoveryPoints = (points: RecoveryPoint[], protectedIds: string[] = []): RecoveryPoint[] => {
  const sorted = [...points]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const retained = sorted.slice(0, MAX_RECOVERY_POINTS);
  if (protectedIds.length > 0) {
    const protectedSet = new Set(protectedIds);
    const byId = new Map(sorted.map((point) => [point.id, point]));
    const retainedIds = new Set(retained.map((point) => point.id));
    for (const protectedId of protectedIds) {
      if (retainedIds.has(protectedId)) continue;
      const point = byId.get(protectedId);
      if (!point) continue;
      let evictIndex = -1;
      for (let i = retained.length - 1; i >= 0; i -= 1) {
        if (!protectedSet.has(retained[i].id)) {
          evictIndex = i;
          break;
        }
      }
      if (evictIndex === -1) {
        throw new Error('Cannot retain required recovery point within limit');
      }
      retainedIds.delete(retained[evictIndex].id);
      retained[evictIndex] = point;
      retainedIds.add(protectedId);
    }
    retained.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }
  setStorageItem(KEYS.RECOVERY_POINTS, JSON.stringify(retained));
  return retained;
};

const buildUniqueRecoveryPointId = (
  reason: RecoveryPointReason,
  createdAt: string,
  existingPoints: RecoveryPoint[],
): string => {
  const existingIds = new Set(existingPoints.map((point) => point.id));
  const baseId = `${reason}_${createdAt}`;
  let id = baseId;
  let suffix = 1;
  while (existingIds.has(id)) {
    id = `${baseId}_${suffix}`;
    suffix += 1;
  }
  return id;
};

const readCurrentBackupData = () => {
  const habits = safeParse<Habit[]>(getStorageItem(KEYS.HABITS), []);
  const goals = safeParse<Goal[]>(getStorageItem(KEYS.GOALS), []);
  const dailyLogs = safeParse<Record<string, DailyData>>(getStorageItem(KEYS.DAILY_LOGS), {});
  return { habits, goals, dailyLogs };
};

const hasBackupContent = (habits: Habit[], goals: Goal[], dailyLogs: Record<string, DailyData>) => {
  return habits.length > 0 || goals.length > 0 || Object.keys(dailyLogs).length > 0;
};

export const getRecoveryPoints = (): RecoveryPoint[] => {
  return readRecoveryPoints().sort((left, right) => right.createdAt.localeCompare(left.createdAt));
};

export const createRecoveryPoint = (
  reason: RecoveryPointReason,
  options: { force?: boolean; preserveIds?: string[] } = {},
): RecoveryPoint | null => {
  const now = new Date();
  const existingPoints = getRecoveryPoints();

  if (!options.force && reason === 'auto-daily') {
    const today = formatDateLocal(now);
    // createdAt is a UTC ISO string; compare against the local calendar day
    // instead of slicing the UTC date to avoid timezone mismatches.
    const hasTodayAutomaticPoint = existingPoints.some((point) => (
      point.reason === 'auto-daily' && formatDateLocal(new Date(point.createdAt)) === today
    ));
    if (hasTodayAutomaticPoint) return null;
  }

  const { habits, goals, dailyLogs } = readCurrentBackupData();
  if (!options.force && !hasBackupContent(habits, goals, dailyLogs)) return null;

  const createdAt = now.toISOString();
  const point: RecoveryPoint = {
    id: buildUniqueRecoveryPointId(reason, createdAt, existingPoints),
    createdAt,
    reason,
    habitCount: habits.length,
    dayCount: Object.keys(dailyLogs).length,
    backupJson: exportBackupJSON(habits, dailyLogs, goals),
  };

  const protectedIds = options.force ? [point.id, ...(options.preserveIds || [])] : [];
  try {
    const retained = writeRecoveryPoints([point, ...existingPoints], protectedIds);
    if (options.force && !retained.some((item) => item.id === point.id)) {
      throw new Error('Required recovery point was not retained');
    }
  } catch (error) {
    if (options.force) throw error;
    console.warn('MyLifeOS: Failed to create recovery point.', error);
    return null;
  }

  return point;
};

export const createAutomaticRecoveryPoint = () => {
  return createRecoveryPoint('auto-daily');
};

export const restoreRecoveryPoint = async (id: string): Promise<ImportDataResult> => {
  const point = getRecoveryPoints().find((item) => item.id === id);
  if (!point) {
    return {
      ok: false,
      message: 'Recovery point not found',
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
      filteredDayCount: 0,
      filteredReasons: [],
      faultExport: false,
    };
  }

  const preview = previewImportBackupJSON(point.backupJson);
  if (!preview.ok) return preview;
  try { await assertNoUnresolvedFocusSessions(); }
  catch (error) { return { ...preview, ok: false, message: error instanceof Error ? error.message : 'Unresolved focus session' }; }
  try {
    const saved = createRecoveryPoint('pre-recovery-restore', { force: true, preserveIds: [id] });
    await flushStorageWrites();
    if (!saved || !getRecoveryPoints().some((item) => item.id === saved.id)) {
      throw new Error('Pre-restore recovery point was not retained');
    }
  }
  catch (error) { return { ...preview, ok: false, message: error instanceof Error ? error.message : 'Recovery point creation failed' }; }
  return importBackupJSON(point.backupJson);
};
