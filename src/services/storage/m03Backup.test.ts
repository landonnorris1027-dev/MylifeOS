import { exportBackupJSON, exportAndroidCompatibleBackupJSON, exportDesktopCompatibleBackupJSON, importBackupJSON, previewImportBackupJSON } from './backupService';
import { KEYS, getStorageItem, setStorageItem } from './localStorageStore';
import { getAllDataJSON } from '../storage';
import { formatImportFilterReasons } from '../importReport';
import enLocale from '../../locales/en';
import zhLocale from '../../locales/zh';

const record = (overrides: Record<string, unknown> = {}) => ({
  id: 'task-1',
  habitId: 'habit-1',
  name: 'Read',
  priority: 'P1',
  status: 'inbox',
  date: '2026-12-18',
  durationMinutes: 25,
  ...overrides,
});
const habit = (overrides: Record<string, unknown> = {}) => ({
  id: 'habit-1',
  name: 'Reading',
  priority: 'P1',
  dailyQuota: 1,
  defaultDurationMinutes: 25,
  effectiveType: 'permanent',
  ...overrides,
});

describe('M03 backup compatibility, validation and reporting', () => {
  beforeEach(async () => {
    localStorage.clear();
    await setStorageItem(KEYS.HABITS, JSON.stringify([habit()]));
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'goal-1', name: 'Exam' }]));
    await setStorageItem(KEYS.DAILY_LOGS, JSON.stringify({
      '2026-12-18': { date: '2026-12-18', tasks: [record()] },
    }));
  });

  it('filters records with wrong field types and reports documented filter reasons', async () => {
    const payload = JSON.parse(exportBackupJSON([], {}));
    payload.goals = [{ id: 'goal-1', name: 'Exam' }, { id: 42, name: 'Bad id type' }];
    payload.habits = [
      habit({ goalId: 'goal-1' }),
      habit({ id: 'bad-start-type', startDate: 20261218 }),
      habit({ id: 'orphan-goal', goalId: 'removed-goal' }),
    ];
    payload.dailyLogs = {
      '2026-12-18': {
        date: '2026-12-18',
        tasks: [
          record({ id: 'valid', date: '2026-12-18' }),
          record({ id: 'bad-date-type', date: 20261218 }),
          record({ id: 'bad-note-type', note: { hidden: true } }),
          record({ id: 'bad-origin', origin: 'unknown' }),
          record({ id: 'bad-habit-type', habitId: 7 }),
          record({ id: 'bad-goal-type', goalId: 9 }),
          record({ id: 'orphan-goal-task', goalId: 'removed-goal' }),
        ],
      },
    };
    const json = JSON.stringify(payload);
    const preview = previewImportBackupJSON(json);
    expect(preview.ok).toBe(true);
    expect(preview.filteredGoalCount).toBe(1);
    expect(preview.filteredHabitCount).toBe(1);
    expect(preview.filteredTaskCount).toBe(5);
    expect(preview.filteredReasons).toEqual(expect.arrayContaining([
      expect.objectContaining({ entity: 'goal', reason: 'invalid-field-type', count: 1 }),
      expect.objectContaining({ entity: 'habit', reason: 'invalid-field-type', count: 1 }),
      expect.objectContaining({ entity: 'task', reason: 'invalid-field-type' }),
    ]));
    expect(preview.message).toMatch(/invalid|filter/i);

    const result = await importBackupJSON(json);
    expect(result.ok).toBe(true);
    expect(result.filteredTaskCount).toBe(5);
    const importedHabits = JSON.parse(getStorageItem(KEYS.HABITS)!);
    expect(importedHabits.find((item: { id: string }) => item.id === 'orphan-goal').goalId).toBe('removed-goal');
    const importedTasks = JSON.parse(getStorageItem(KEYS.DAILY_LOGS)!)['2026-12-18'].tasks;
    expect(importedTasks.map((task: { id: string }) => task.id)).toEqual(['valid', 'orphan-goal-task']);
    expect(importedTasks[1].goalId).toBe('removed-goal');
  });

  it('counts filtered invalid days and malformed days without silently dropping them', () => {
    const payload = JSON.parse(exportBackupJSON([], {}));
    payload.dailyLogs = {
      ...payload.dailyLogs,
      '2026-12-19': { date: 20261219, tasks: [record({ id: 'day-date-type' })] },
      '2026-12-20': { date: '2026-12-20', tasks: 'not-an-array' },
    };
    const preview = previewImportBackupJSON(JSON.stringify(payload));
    expect(preview.ok).toBe(true);
    expect(preview.filteredDayCount).toBe(2);
    expect(preview.filteredTaskCount).toBe(1);
    expect(preview.filteredReasons).toEqual(expect.arrayContaining([
      expect.objectContaining({ entity: 'day', reason: 'invalid-field-type' }),
      expect.objectContaining({ entity: 'day', reason: 'malformed-record' }),
    ]));
    const text = formatImportFilterReasons(preview.filteredReasons, 'zh');
    expect(text).toContain('字段类型错误');
    expect(text).toContain('记录损坏');
  });

  const baselineSettings = {
    language: 'zh',
    focus: { soundEnabled: true, notificationsEnabled: true, breakDurationMinutes: 10, vibrationEnabled: true },
    planner: { timelineMode: 'daytime', intervalMinutes: 30 },
    profile: { weeklyTargetMinutes: 600 },
    desktop: { minimizeToTray: true },
  };
  const seedBaselineSettings = async () => {
    await setStorageItem(KEYS.LANGUAGE, baselineSettings.language);
    await setStorageItem(KEYS.FOCUS_SETTINGS, JSON.stringify(baselineSettings.focus));
    await setStorageItem(KEYS.PLANNER_SETTINGS, JSON.stringify(baselineSettings.planner));
    await setStorageItem(KEYS.PROFILE_SETTINGS, JSON.stringify(baselineSettings.profile));
    await setStorageItem(KEYS.DESKTOP_SETTINGS, JSON.stringify(baselineSettings.desktop));
  };
  const clean = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
  const canonicalManifest = (json: string) => {
    const payload = JSON.parse(json);
    return clean({
      schemaVersion: payload.schemaVersion,
      goals: payload.goals,
      habits: payload.habits,
      dailyLogs: payload.dailyLogs,
      settings: payload.settings,
      focusSessions: payload.focusSessions,
    });
  };

  const versionFixture = (version: number) => {
    const goals = version === 1 ? undefined : [
      { id: 'goal-1', name: '考研数学' },
      { id: 'goal-2', name: 'English' },
    ];
    const habits: Array<Record<string, unknown>> = [
      { id: 'habit-1', name: '英语阅读', priority: 'P1', dailyQuota: 2, defaultDurationMinutes: 25,
        effectiveType: 'permanent', ...(version >= 2 ? { goalId: 'goal-1' } : {}) },
      ...(version >= 2 ? [{ id: 'habit-2', name: '数学刷题', priority: 'P2', dailyQuota: 1,
        defaultDurationMinutes: 45, effectiveType: 'range', startDate: '2026-12-01', endDate: '2026-12-31',
        goalId: 'goal-1', ...(version >= 6 ? { weekdays: [1, 3, 5] } : {}) }] : []),
    ];
    const legacyTask: Record<string, unknown> = {
      id: 'legacy', habitId: 'habit-1', name: '英语阅读', priority: 'P1', status: 'scheduled',
      date: '2026-12-18', startTime: '09:07', durationMinutes: 25,
      ...(version >= 2 ? { note: '旧笔记', review: '复盘完成' } : {}),
      ...(version >= 5 ? { goalId: 'goal-1' } : {}),
    };
    const doneTask: Record<string, unknown> = {
      id: 'done-1', habitId: 'habit-1', name: '英语阅读', priority: 'P1', status: 'completed',
      date: '2026-12-23', durationMinutes: 25, actualFocusMinutes: 20,
      ...(version >= 2 ? { note: '完成', review: '保持' } : {}),
    };
    const manualTask: Record<string, unknown> | null = version < 4 ? null : {
      id: 'manual-1', origin: 'manual', name: '打印准考证', priority: version >= 6 && version <= 7 ? 'P3' : version === 8 ? 'none' : 'P2',
      status: 'inbox', date: '2026-12-18', durationMinutes: 15, note: '带身份证',
      ...(version === 8 ? { historicalFocusMinutes: 21 } : {}),
    };
    const tasks = [legacyTask, ...(manualTask ? [manualTask] : []), doneTask];
    const focusSessions = version === 8 ? [
      { id: 'session-1', timerId: 'timer-1', taskId: 'done-1', taskDate: '2026-12-23', taskName: '英语阅读',
        taskHabitId: 'habit-1', goalId: 'goal-1', priority: 'P1', plannedSeconds: 1500, actualFocusSeconds: 1200.5,
        startedAt: 1000, endedAt: 1202500, result: 'completed', notificationsEnabled: true, measurement: 'measured' },
      { id: 'session-2', timerId: 'timer-2', taskId: null, taskDate: '2026-12-18', taskName: 'Deleted task',
        plannedSeconds: 120, actualFocusSeconds: 0.5, startedAt: 2000, endedAt: 2500, result: 'stopped', measurement: 'measured' },
    ] : undefined;
    const settings = version < 5 ? undefined
      : version === 5 ? {
        language: 'zh',
        focus: { soundEnabled: false, notificationsEnabled: true, breakDurationMinutes: 10 },
        planner: { timelineMode: 'fullDay', intervalMinutes: 15 },
        profile: { weeklyTargetMinutes: 720 },
        desktop: { minimizeToTray: false },
      } : version === 6 ? {
        language: 'en',
        focus: { soundEnabled: true, notificationsEnabled: false, breakDurationMinutes: 5 },
        planner: { timelineMode: 'daytime' },
        profile: { weeklyTargetMinutes: 660 },
        desktop: { minimizeToTray: true },
      } : version === 7 ? {
        language: 'en',
        focus: { soundEnabled: true, notificationsEnabled: false, breakDurationMinutes: 5, vibrationEnabled: false },
        planner: { timelineMode: 'daytime' },
        profile: { weeklyTargetMinutes: 660 },
        desktop: { minimizeToTray: true },
      } : {
        language: 'zh',
        focus: { soundEnabled: false, notificationsEnabled: false, breakDurationMinutes: 15, vibrationEnabled: false },
        planner: { timelineMode: 'fullDay', intervalMinutes: 5 },
        profile: { weeklyTargetMinutes: 750 },
        desktop: { minimizeToTray: false },
      };
    const payload: Record<string, unknown> = {
      ...(version === 1 ? {} : { schemaVersion: version }),
      timestamp: '2026-12-23T04:00:00.000Z',
      ...(goals ? { goals } : {}),
      habits,
      dailyLogs: {
        '2026-12-18': { date: '2026-12-18', tasks: manualTask ? [legacyTask, manualTask] : [legacyTask] },
        '2026-12-23': { date: '2026-12-23', tasks: [doneTask] },
      },
      ...(settings ? { settings } : {}),
      ...(focusSessions ? { focusSessions } : {}),
    };
    const normalizedHabits = habits.map(item => clean({
      ...item,
      goalId: item.goalId,
      origin: undefined,
      weekdays: item.weekdays,
    }));
    const expectedTasks = {
      legacy: clean({
        id: 'legacy', habitId: 'habit-1', goalId: version >= 5 ? 'goal-1' : undefined, origin: 'habit',
        name: '英语阅读', priority: 'P1', status: 'scheduled', date: '2026-12-18', startTime: '09:07',
        durationMinutes: 25, ...(version >= 2 ? { note: '旧笔记', review: '复盘完成' } : {}),
      }),
      manual: manualTask ? clean({
        id: 'manual-1', origin: 'manual', name: '打印准考证', priority: 'none', status: 'inbox',
        date: '2026-12-18', durationMinutes: 15, note: '带身份证',
        ...(version === 8 ? { historicalFocusMinutes: 21 } : {}),
      }) : null,
      done: clean({
        id: 'done-1', habitId: 'habit-1', origin: 'habit', name: '英语阅读', priority: 'P1',
        status: 'completed', date: '2026-12-23', durationMinutes: 25, actualFocusMinutes: 20,
        ...(version >= 2 ? { note: '完成', review: '保持' } : {}),
      }),
    };
    const expectedSettings = version < 5 ? baselineSettings
      : version === 5 ? {
        language: 'zh', focus: { soundEnabled: false, notificationsEnabled: true, breakDurationMinutes: 10, vibrationEnabled: true },
        planner: { timelineMode: 'fullDay', intervalMinutes: 30 }, profile: { weeklyTargetMinutes: 720 }, desktop: { minimizeToTray: false },
      } : version === 6 ? {
        language: 'en', focus: { soundEnabled: true, notificationsEnabled: false, breakDurationMinutes: 5, vibrationEnabled: true },
        planner: { timelineMode: 'daytime', intervalMinutes: 30 }, profile: { weeklyTargetMinutes: 660 }, desktop: { minimizeToTray: true },
      } : version === 7 ? {
        language: 'en', focus: { soundEnabled: true, notificationsEnabled: false, breakDurationMinutes: 5, vibrationEnabled: false },
        planner: { timelineMode: 'daytime', intervalMinutes: 30 }, profile: { weeklyTargetMinutes: 660 }, desktop: { minimizeToTray: true },
      } : {
        language: 'zh', focus: { soundEnabled: false, notificationsEnabled: false, breakDurationMinutes: 15, vibrationEnabled: false },
        planner: { timelineMode: 'fullDay', intervalMinutes: 30 }, profile: { weeklyTargetMinutes: 750 }, desktop: { minimizeToTray: false },
      };
    const expected = {
      schemaVersion: 8,
      goals: goals || [],
      habits: expectedHabits(normalizedHabits),
      dailyLogs: {
        '2026-12-18': {
          date: '2026-12-18',
          tasks: expectedTasks.manual ? [expectedTasks.legacy, expectedTasks.manual] : [expectedTasks.legacy],
        },
        '2026-12-23': { date: '2026-12-23', tasks: [expectedTasks.done] },
      },
      settings: expectedSettings,
      focusSessions: focusSessions || [],
    };
    return { payload, expected };
  };
  function expectedHabits(items: Array<Record<string, unknown>>) {
    return items.map(item => clean({
      id: item.id, goalId: item.goalId, name: item.name, priority: item.priority,
      dailyQuota: item.dailyQuota, defaultDurationMinutes: item.defaultDurationMinutes,
      effectiveType: item.effectiveType, startDate: item.startDate, endDate: item.endDate, weekdays: item.weekdays,
    }));
  }

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('previews, imports, re-reads and re-exports v%i with exact field parity and old 09:07/precision handling', async version => {
    localStorage.clear();
    await seedBaselineSettings();
    const { payload, expected } = versionFixture(version);
    const json = JSON.stringify(payload);
    const before = JSON.stringify(Object.entries(localStorage).sort());
    const preview = previewImportBackupJSON(json);
    expect(preview.ok).toBe(true);
    expect(preview.migratedFromVersion).toBe(version === 8 ? null : version);
    expect(preview).toMatchObject({
      importedGoalCount: expected.goals.length, importedHabitCount: expected.habits.length,
      importedDayCount: 2, importedTaskCount: version >= 4 ? 3 : 2,
      filteredGoalCount: 0, filteredHabitCount: 0, filteredTaskCount: 0, filteredDayCount: 0, filteredReasons: [],
    });
    expect(JSON.stringify(Object.entries(localStorage).sort())).toBe(before);

    const result = await importBackupJSON(json);
    expect(result.ok).toBe(true);
    expect(result.migratedFromVersion).toBe(version === 8 ? null : version);
    expect(result.filteredReasons).toEqual([]);
    expect(result.faultExport).toBe(false);

    const storedTasks = JSON.parse(getStorageItem(KEYS.DAILY_LOGS)!)['2026-12-18'].tasks;
    expect(storedTasks.find((task: { id: string }) => task.id === 'legacy').startTime).toBe('09:07');
    expect(JSON.parse(getStorageItem(KEYS.PLANNER_SETTINGS)!).intervalMinutes).toBe(30);
    const reExported = getAllDataJSON();
    expect(canonicalManifest(reExported)).toEqual(clean(expected));
    expect(JSON.parse(getStorageItem(KEYS.FOCUS_SESSIONS)!)).toEqual(expected.focusSessions);
    if (version === 8) {
      expect(JSON.parse(reExported).focusSessions[0].actualFocusSeconds).toBe(1200.5);
    } else {
      expect(JSON.parse(reExported).focusSessions).toEqual([]);
    }
  });

  it('normalizes old 5-minute and 15-minute preferences and repeats identical imports equivalently', async () => {
    localStorage.clear();
    await seedBaselineSettings();
    for (const intervalMinutes of [5, 15]) {
      const backup = JSON.parse(getAllDataJSON());
      backup.settings.planner.intervalMinutes = intervalMinutes;
      const result = await importBackupJSON(JSON.stringify(backup));
      expect(result.ok).toBe(true);
      expect(JSON.parse(getStorageItem(KEYS.PLANNER_SETTINGS)!).intervalMinutes).toBe(30);
    }
    const first = canonicalManifest(getAllDataJSON());
    expect((await importBackupJSON(getAllDataJSON())).ok).toBe(true);
    expect(canonicalManifest(getAllDataJSON())).toEqual(first);
  });

  it('exports v6, v7 and v8 with exact loss fields matching their warnings', async () => {
    localStorage.clear();
    await seedBaselineSettings();
    const date = '2026-12-23';
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'goal-1', name: '目标' }]));
    await setStorageItem(KEYS.HABITS, JSON.stringify([habit({ goalId: 'goal-1', weekdays: [1, 3, 5] })]));
    await setStorageItem(KEYS.DAILY_LOGS, JSON.stringify({
      [date]: { date, tasks: [
        record({ id: 'done', date, origin: 'manual', priority: 'none', status: 'completed', durationMinutes: 25,
          actualFocusMinutes: 20, historicalFocusMinutes: 18, startTime: '09:07', note: '笔记', review: '复盘' }),
      ] },
    }));
    await setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify([{
      id: 's', timerId: 't', taskId: null, taskDate: date, taskName: 'Deleted', plannedSeconds: 120,
      actualFocusSeconds: 1.5, startedAt: 1000, endedAt: 2500, result: 'stopped', measurement: 'measured',
    }]));
    await setStorageItem(KEYS.FOCUS_SETTINGS, JSON.stringify({ soundEnabled: false, notificationsEnabled: true,
      breakDurationMinutes: 10, vibrationEnabled: false }));
    await setStorageItem(KEYS.PLANNER_SETTINGS, JSON.stringify({ timelineMode: 'fullDay', intervalMinutes: 30 }));

    const v8 = JSON.parse(getAllDataJSON());
    expect(v8.schemaVersion).toBe(8);
    expect(v8).not.toHaveProperty('exportKind');
    expect(v8.focusSessions).toHaveLength(1);
    expect(v8.settings.planner.intervalMinutes).toBe(30);
    expect(v8.settings.focus.vibrationEnabled).toBe(false);
    expect(v8.dailyLogs[date].tasks[0]).toMatchObject({ priority: 'none', historicalFocusMinutes: 18, startTime: '09:07' });

    const current = JSON.parse(getAllDataJSON());
    const v6 = JSON.parse(exportDesktopCompatibleBackupJSON(current.habits, current.dailyLogs, current.goals));
    expect(v6.schemaVersion).toBe(6);
    expect(v6).not.toHaveProperty('focusSessions');
    expect(v6.settings.planner).not.toHaveProperty('intervalMinutes');
    expect(v6.settings.focus).not.toHaveProperty('vibrationEnabled');
    expect(v6.dailyLogs[date].tasks[0]).not.toHaveProperty('historicalFocusMinutes');
    expect(v6.dailyLogs[date].tasks[0]).toMatchObject({ priority: 'P3', actualFocusMinutes: 20, startTime: '09:07', note: '笔记', review: '复盘' });
    expect(v6.habits[0].weekdays).toEqual([1, 3, 5]);
    expect(previewImportBackupJSON(JSON.stringify(v6))).toMatchObject({ ok: true, migratedFromVersion: 6, schemaVersion: 8 });

    const v7 = JSON.parse(exportAndroidCompatibleBackupJSON(current.habits, current.dailyLogs, current.goals));
    expect(v7.schemaVersion).toBe(7);
    expect(v7).not.toHaveProperty('focusSessions');
    expect(v7.settings.planner).not.toHaveProperty('intervalMinutes');
    expect(v7.settings.focus.vibrationEnabled).toBe(false);
    expect(v7.dailyLogs[date].tasks[0]).not.toHaveProperty('historicalFocusMinutes');
    expect(v7.dailyLogs[date].tasks[0]).toMatchObject({ priority: 'P3', actualFocusMinutes: 20, startTime: '09:07' });
    expect(previewImportBackupJSON(JSON.stringify(v7))).toMatchObject({ ok: true, migratedFromVersion: 7, schemaVersion: 8 });

    expect(previewImportBackupJSON(JSON.stringify(v6)).faultExport).toBe(false);
    expect(enLocale.backup_desktop_warning).toContain('session records');
    expect(enLocale.backup_desktop_warning).toContain('scheduling precision');
    expect(enLocale.backup_desktop_warning).toContain('retained historical time');
    expect(enLocale.backup_desktop_warning).toContain('focus display mode');
    expect(enLocale.backup_desktop_warning).toContain('vibration preferences');
    expect(enLocale.backup_android_warning).toContain('focus display mode');
    expect(enLocale.backup_android_warning).not.toContain('vibration');
    expect(zhLocale.backup_desktop_warning).toContain('专注默认模式');
    expect(zhLocale.backup_android_warning).toContain('专注默认模式');
    expect(zhLocale.backup_android_warning).not.toContain('振动');
    expect(zhLocale.backup_compatibility_hint).toContain('专注默认模式');
    expect(enLocale.backup_compatibility_hint).toContain('focus display mode');
  });

  it.each([
    ['future version', JSON.stringify({ schemaVersion: 9, habits: [], dailyLogs: {} })],
    ['truncated JSON', '{"schemaVersion":8'],
    ['duplicate focus sessions', (() => {
      const session = { id: 'dup', timerId: 't', taskId: null, taskDate: '2026-12-23', taskName: 'S',
        plannedSeconds: 120, actualFocusSeconds: 1.5, startedAt: 1000, endedAt: 2500, result: 'stopped', measurement: 'measured' };
      return JSON.stringify({ ...JSON.parse(exportBackupJSON([], {})), focusSessions: [session, session] });
    })()],
    ['conflicting pending completion', (() => {
      const session = { id: 'dup', timerId: 't', taskId: null, taskDate: '2026-12-23', taskName: 'S',
        plannedSeconds: 120, actualFocusSeconds: 1.5, startedAt: 1000, endedAt: 2500, result: 'stopped', measurement: 'measured' };
      return JSON.stringify({ ...JSON.parse(exportBackupJSON([], {})), unsavedTimerState: { pendingCompletions: [session] },
        focusSessions: [{ ...session, actualFocusSeconds: 2 }] });
    })()],
  ])('rejects %s without overwriting original business data', async (_name, invalid) => {
    const before = JSON.stringify({
      goals: getStorageItem(KEYS.GOALS), habits: getStorageItem(KEYS.HABITS), logs: getStorageItem(KEYS.DAILY_LOGS),
      points: getStorageItem(KEYS.RECOVERY_POINTS),
    });
    expect(previewImportBackupJSON(invalid).ok).toBe(false);
    expect((await importBackupJSON(invalid, true)).ok).toBe(false);
    expect((await getAllDataJSON())).toBeTruthy();
    expect(JSON.stringify({
      goals: getStorageItem(KEYS.GOALS), habits: getStorageItem(KEYS.HABITS), logs: getStorageItem(KEYS.DAILY_LOGS),
      points: getStorageItem(KEYS.RECOVERY_POINTS),
    })).toBe(before);
  });

  it('deduplicates a pending completion already present in focusSessions and never double counts it', async () => {
    const session = { id: 'same', timerId: 't', taskId: 'task-1', taskDate: '2026-12-18', taskName: 'Read',
      plannedSeconds: 120, actualFocusSeconds: 60.5, startedAt: 1000, endedAt: 61500, result: 'completed', measurement: 'measured' };
    const base = JSON.parse(exportBackupJSON([], {}));
    base.dailyLogs['2026-12-18'] = {
      date: '2026-12-18',
      tasks: [record({ id: 'task-1', date: '2026-12-18', status: 'scheduled', origin: 'habit' })],
    };
    const json = JSON.stringify({ ...base, focusSessions: [session], unsavedTimerState: { pendingCompletions: [session] } });
    expect(previewImportBackupJSON(json).pendingFocusIds).toEqual(['same']);
    expect((await importBackupJSON(json)).ok).toBe(true);
    expect(JSON.parse(getStorageItem(KEYS.FOCUS_SESSIONS)!)).toEqual([session]);
    const task = JSON.parse(getStorageItem(KEYS.DAILY_LOGS)!)['2026-12-18'].tasks[0];
    expect(task.status).toBe('completed');
    expect(task.actualFocusMinutes).toBe(1);
  });

  it('marks fault recovery exports distinctly from normal v8 backups', async () => {
    const normal = previewImportBackupJSON(exportBackupJSON([], {}));
    expect(normal).toMatchObject({ ok: true, faultExport: false });
    expect(normal.message).not.toContain('Fault recovery export');
    const fault = {
      ...JSON.parse(exportBackupJSON([], {})),
      exportKind: 'fault-pending',
      unsavedTimerState: { pendingCompletions: [] },
    };
    const json = JSON.stringify(fault);
    const preview = previewImportBackupJSON(json);
    expect(preview).toMatchObject({ ok: true, faultExport: true, pendingFocusIds: [] });
    expect(preview.message).toContain('Fault recovery export; not a regular full backup');
    const imported = await importBackupJSON(json);
    expect(imported).toMatchObject({ ok: true, faultExport: true });
  });

  it('reports malformed filter details for every category without silently overwriting', () => {
    const payload = JSON.parse(exportBackupJSON([], {}));
    payload.goals = ['bad', { id: 'goal-1', name: 'ok' }, { id: 'goal-1', name: 'dup' }, { id: 2, name: 'num' }, { id: 'g3' }];
    payload.habits = [
      habit(), { id: 'h2', name: 'bad', priority: 'P1', dailyQuota: 1, defaultDurationMinutes: 25, effectiveType: 'range', endDate: '2026-02-30' },
      habit({ id: 'h3', weekdays: 'not-array' }), { id: 'h4' }, habit({ id: 'h5', startDate: 5 }),
    ];
    payload.dailyLogs = {
      '2026-12-18': { date: '2026-12-18', tasks: [
        record({ id: 'valid' }),
        record({ id: 'valid' }),
        record({ id: 'bad-date', date: '2026-02-30' }),
        record({ id: 'wrong-day', date: '2026-12-19' }),
      ] },
      '2026-12-19': { date: '2026-12-19', tasks: [record({ id: 'task-a', date: '2026-12-19', note: 7 })] },
    };
    const result = previewImportBackupJSON(JSON.stringify(payload));
    expect(result.ok).toBe(true);
    expect(result).toMatchObject({
      importedGoalCount: 1, importedHabitCount: 1, importedDayCount: 2, importedTaskCount: 1,
      filteredGoalCount: 4, filteredHabitCount: 4, filteredTaskCount: 4,
    });
    const reasons = result.filteredReasons || [];
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.reduce((sum, item) => sum + item.count, 0)).toBe(12);
    expect(formatImportFilterReasons(reasons, 'en')).toMatch(/duplicate ID/);
    expect(formatImportFilterReasons(reasons, 'zh')).toMatch(/重复 ID/);
  });

  it('preserves optional focusDisplayMode in v8, omits it when unset and in v6/v7, and rejects invalid values', async () => {
    const unsetPayload = JSON.parse(exportBackupJSON([], {}));
    expect(unsetPayload.settings.focus).not.toHaveProperty('focusDisplayMode');
    expect(previewImportBackupJSON(JSON.stringify(unsetPayload))).toMatchObject({ ok: true });

    await setStorageItem(KEYS.FOCUS_SETTINGS, JSON.stringify({
      soundEnabled: true,
      notificationsEnabled: true,
      breakDurationMinutes: 5,
      vibrationEnabled: true,
      focusDisplayMode: 'panel',
    }));
    const v8 = JSON.parse(getAllDataJSON());
    expect(v8.settings.focus.focusDisplayMode).toBe('panel');
    expect(previewImportBackupJSON(JSON.stringify(v8))).toMatchObject({ ok: true });
    expect((await importBackupJSON(JSON.stringify(v8))).ok).toBe(true);
    expect(JSON.parse(getStorageItem(KEYS.FOCUS_SETTINGS)!).focusDisplayMode).toBe('panel');

    const v6 = JSON.parse(exportDesktopCompatibleBackupJSON(v8.habits, v8.dailyLogs, v8.goals));
    const v7 = JSON.parse(exportAndroidCompatibleBackupJSON(v8.habits, v8.dailyLogs, v8.goals));
    expect(v6.settings.focus).not.toHaveProperty('focusDisplayMode');
    expect(v7.settings.focus).not.toHaveProperty('focusDisplayMode');

    const invalid = structuredClone(v8);
    invalid.settings.focus.focusDisplayMode = 'bogus';
    expect(previewImportBackupJSON(JSON.stringify(invalid))).toMatchObject({
      ok: false,
      message: 'Invalid backup setting: focus',
    });
  });
});
