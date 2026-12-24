import type { Mock } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LanguageProvider } from './contexts/LanguageContext';
import { translations } from './locales';
import { useAppController } from './hooks/useAppController';
import { electronIPC } from './services/electronIPC';
import { TaskOperations, taskOperations } from './services/taskOperations';
import { setActiveTaskIds } from './services/taskActivity';
import { addHabit, deleteHabit, getDailyData, initializeDay, updateHabit, updateTask } from './services/storage';
import { getAllDailyLogs, getDailyLogsSnapshot, saveAllDailyLogs } from './services/storage/dailyLogRepository';
import {
  getStorageItem,
  KEYS,
  setStorageItem,
  setStorageReadOnly,
} from './services/storage/localStorageStore';
import { formatDateLocal } from './services/storage/dateUtils';
import type { Habit, Task } from './types';

vi.mock('./services/electronIPC', () => ({
  electronIPC: {
    getActiveTimers: vi.fn(() => Promise.resolve([])),
    getCompletedFocus: vi.fn(() => Promise.resolve([])),
    getPendingRecoveries: vi.fn(() => Promise.resolve([])),
    resolveRecovery: vi.fn(() => Promise.resolve({ ok: true })),
    onPomodoroUpdate: vi.fn(() => () => undefined),
    onStorageWriteError: vi.fn(() => () => undefined),
    getIsElectron: vi.fn(() => false),
    startPomodoro: vi.fn(() => Promise.resolve({})),
    togglePomodoro: vi.fn(),
    stopPomodoro: vi.fn(),
  },
}));

const getActiveTimersMock = electronIPC.getActiveTimers as unknown as Mock;
const getCompletedFocusMock = electronIPC.getCompletedFocus as unknown as Mock;
const getPendingRecoveriesMock = electronIPC.getPendingRecoveries as unknown as Mock;
const resolveRecoveryMock = electronIPC.resolveRecovery as unknown as Mock;
const onPomodoroUpdateMock = electronIPC.onPomodoroUpdate as unknown as Mock;
const onStorageWriteErrorMock = electronIPC.onStorageWriteError as unknown as Mock;

// initialState in useAppController is evaluated when the module is imported,
// so pin the fake clock to that same calendar day before each test.
const INITIAL_NOW = new Date();
const dateAtOffset = (days: number) => formatDateLocal(
  new Date(INITIAL_NOW.getFullYear(), INITIAL_NOW.getMonth(), INITIAL_NOW.getDate() + days),
);
const TODAY = formatDateLocal(INITIAL_NOW);
const TARGET_DATE = dateAtOffset(1);
const PAST = dateAtOffset(-1);
const RANGE_START = dateAtOffset(-30);
const RANGE_END = dateAtOffset(8);
const MORNING = new Date(INITIAL_NOW.getFullYear(), INITIAL_NOW.getMonth(), INITIAL_NOW.getDate(), 8, 0, 0);

let pomodoroSubscribers = new Set<(data: unknown) => void>();
let storageErrorSubscribers = new Set<(failure: { error?: string }) => void>();

const drainMicrotasks = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let controller: ReturnType<typeof useAppController> | null = null;

const ControllerHarness = () => {
  controller = useAppController();
  return null;
};

const unmountController = async () => {
  if (!root) return;
  const mountedRoot = root;
  const mountedContainer = container;
  root = null;
  container = null;
  await act(async () => {
    mountedRoot.unmount();
    await drainMicrotasks();
  });
  mountedContainer?.remove();
  controller = null;
};

const mountController = async (strict = false) => {
  if (root) await unmountController();
  controller = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const tree = React.createElement(
    LanguageProvider,
    null,
    React.createElement(ControllerHarness),
  );
  const element = strict
    ? React.createElement(React.StrictMode, null, tree)
    : tree;
  await act(async () => {
    root!.render(element);
    await drainMicrotasks();
  });
};

const seedBlockerFixture = () => {
  const blocker: Task = {
    id: 'blocker',
    name: 'Blocker Task',
    origin: 'manual',
    priority: 'none',
    status: 'scheduled',
    date: TODAY,
    startTime: '09:00',
    durationMinutes: 30,
  };
  const candidate: Task = {
    id: 'candidate',
    name: 'Candidate Task',
    origin: 'manual',
    priority: 'none',
    status: 'inbox',
    date: TODAY,
    durationMinutes: 30,
  };
  saveAllDailyLogs({ [TODAY]: { date: TODAY, tasks: [blocker, candidate] } });
  return { blocker, candidate };
};

describe('M07-2 · controller lifecycle and subscriptions', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    setActiveTaskIds([]);
    setStorageReadOnly(false);
    taskOperations.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MORNING);

    pomodoroSubscribers = new Set();
    storageErrorSubscribers = new Set();
    getActiveTimersMock.mockImplementation(() => Promise.resolve([]));
    getCompletedFocusMock.mockImplementation(() => Promise.resolve([]));
    getPendingRecoveriesMock.mockImplementation(() => Promise.resolve([]));
    resolveRecoveryMock.mockImplementation(() => Promise.resolve({ ok: true }));
    onPomodoroUpdateMock.mockImplementation((callback: (data: unknown) => void) => {
      pomodoroSubscribers.add(callback);
      return () => { pomodoroSubscribers.delete(callback); };
    });
    onStorageWriteErrorMock.mockImplementation((callback: (failure: { error?: string }) => void) => {
      storageErrorSubscribers.add(callback);
      return () => { storageErrorSubscribers.delete(callback); };
    });
    localStorage.setItem(KEYS.LANGUAGE, 'zh');
  });

  afterEach(async () => {
    await unmountController();
    document.body.innerHTML = '';
    setActiveTaskIds([]);
    setStorageReadOnly(false);
    taskOperations.clear();
    localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not accumulate listeners/subscriptions or duplicate tasks across repeated mounts and StrictMode', async () => {
    addHabit('Daily Read', 'P1', 2, 25);

    const activeWindowListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const originalAdd = window.addEventListener;
    const originalRemove = window.removeEventListener;
    const addMock = vi.fn((
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (listener && (type === 'mylifeos-storage-restored' || type === 'mylifeos-focus-completed')) {
        let listeners = activeWindowListeners.get(type);
        if (!listeners) {
          listeners = new Set();
          activeWindowListeners.set(type, listeners);
        }
        listeners.add(listener);
      }
      return originalAdd.call(window, type, listener as EventListener, options);
    });
    const removeMock = vi.fn((
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ) => {
      if (listener && (type === 'mylifeos-storage-restored' || type === 'mylifeos-focus-completed')) {
        activeWindowListeners.get(type)?.delete(listener);
      }
      return originalRemove.call(window, type, listener as EventListener, options);
    });
    window.addEventListener = addMock as unknown as typeof window.addEventListener;
    window.removeEventListener = removeMock as unknown as typeof window.removeEventListener;

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const dailyLogWrites = () => setItemSpy.mock.calls.filter(([key]) => key === KEYS.DAILY_LOGS).length;

    try {
      for (let cycle = 0; cycle < 5; cycle += 1) {
        await mountController();
        expect(activeWindowListeners.get('mylifeos-storage-restored')?.size ?? 0).toBe(2);
        expect(activeWindowListeners.get('mylifeos-focus-completed')?.size ?? 0).toBe(1);
        expect(pomodoroSubscribers.size).toBe(1);
        expect(storageErrorSubscribers.size).toBe(1);
        expect(getDailyData(TODAY)?.tasks).toHaveLength(2);

        await unmountController();
        expect(activeWindowListeners.get('mylifeos-storage-restored')?.size ?? 0).toBe(0);
        expect(activeWindowListeners.get('mylifeos-focus-completed')?.size ?? 0).toBe(0);
        expect(pomodoroSubscribers.size).toBe(0);
        expect(storageErrorSubscribers.size).toBe(0);
      }

      await mountController(true);
      expect(activeWindowListeners.get('mylifeos-storage-restored')?.size ?? 0).toBe(2);
      expect(activeWindowListeners.get('mylifeos-focus-completed')?.size ?? 0).toBe(1);
      expect(pomodoroSubscribers.size).toBe(1);
      expect(storageErrorSubscribers.size).toBe(1);
      await unmountController();
      expect(activeWindowListeners.get('mylifeos-storage-restored')?.size ?? 0).toBe(0);
      expect(activeWindowListeners.get('mylifeos-focus-completed')?.size ?? 0).toBe(0);
      expect(pomodoroSubscribers.size).toBe(0);
      expect(storageErrorSubscribers.size).toBe(0);

      const storedTasks = getDailyData(TODAY)?.tasks || [];
      expect(storedTasks).toHaveLength(2);
      expect(new Set(storedTasks.map(task => task.id)).size).toBe(2);
      expect(dailyLogWrites()).toBe(1);
    } finally {
      window.addEventListener = originalAdd;
      window.removeEventListener = originalRemove;
    }
  });

  it('ignores restorePomodoroState results resolving after unmount', async () => {
    let resolveTimers!: (timers: unknown[]) => void;
    const pendingTimers = new Promise<unknown[]>(resolve => { resolveTimers = resolve; });
    getActiveTimersMock.mockImplementationOnce(() => pendingTimers);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await mountController();
    expect(getActiveTimersMock).toHaveBeenCalledTimes(1);

    await unmountController();
    await act(async () => {
      resolveTimers([]);
      await drainMicrotasks();
    });

    expect(getCompletedFocusMock).not.toHaveBeenCalled();
    expect(getPendingRecoveriesMock).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe('M07-3 · domain invariants', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    setActiveTaskIds([]);
    setStorageReadOnly(false);
    taskOperations.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MORNING);

    pomodoroSubscribers = new Set();
    storageErrorSubscribers = new Set();
    getActiveTimersMock.mockImplementation(() => Promise.resolve([]));
    getCompletedFocusMock.mockImplementation(() => Promise.resolve([]));
    getPendingRecoveriesMock.mockImplementation(() => Promise.resolve([]));
    resolveRecoveryMock.mockImplementation(() => Promise.resolve({ ok: true }));
    onPomodoroUpdateMock.mockImplementation((callback: (data: unknown) => void) => {
      pomodoroSubscribers.add(callback);
      return () => { pomodoroSubscribers.delete(callback); };
    });
    onStorageWriteErrorMock.mockImplementation((callback: (failure: { error?: string }) => void) => {
      storageErrorSubscribers.add(callback);
      return () => { storageErrorSubscribers.delete(callback); };
    });
    localStorage.setItem(KEYS.LANGUAGE, 'zh');
  });

  afterEach(async () => {
    await unmountController();
    document.body.innerHTML = '';
    setActiveTaskIds([]);
    setStorageReadOnly(false);
    taskOperations.clear();
    localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('F0: empty configuration fabricates no tasks on initializeDay or controller mount', async () => {
    expect(initializeDay(TODAY)).toEqual({ date: TODAY, tasks: [] });
    expect(getDailyData(TODAY)).toBeNull();

    await mountController();
    expect(controller?.state.dailyData?.tasks).toEqual([]);
    expect(controller?.state.inboxTasks).toEqual([]);
    expect(controller?.state.scheduledTasks).toEqual([]);
    expect(getDailyData(TODAY)).toBeNull();
  });

  const habitScenarios: Array<{
    name: string;
    createHabit: () => Habit;
    deactivate: (habit: Habit) => void;
  }> = [
    {
      name: 'deleteHabit',
      createHabit: () => addHabit('Read', 'P1', 3, 25),
      deactivate: habit => deleteHabit(habit.id),
    },
    {
      name: 'shortened range endDate',
      createHabit: () => addHabit('Range Read', 'P2', 3, 25, 'range', RANGE_START, RANGE_END),
      deactivate: habit => { updateHabit({ ...habit, endDate: PAST }); },
    },
    {
      name: 'weekdays excluding today',
      createHabit: () => addHabit('Weekday Read', 'P3', 3, 25, 'range', RANGE_START, RANGE_END, undefined, [0, 1, 2, 3, 4, 5, 6]),
      deactivate: habit => {
        const todayWeekday = new Date().getDay();
        updateHabit({ ...habit, weekdays: [(todayWeekday + 1) % 7] });
      },
    },
    {
      name: 'converted to a future-start range',
      createHabit: () => addHabit('Future Range', 'P1', 3, 25),
      deactivate: habit => {
        updateHabit({ ...habit, effectiveType: 'range', startDate: TARGET_DATE, endDate: TARGET_DATE });
      },
    },
  ];

  it.each(habitScenarios)('repeated habit entry does not duplicate and $name preserves history', async ({ createHabit, deactivate }) => {
    const habit = createHabit();
    const firstDay = initializeDay(TODAY);
    expect(firstDay.tasks).toHaveLength(3);
    const originalIds = firstDay.tasks.map(task => task.id).sort();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const repeated = initializeDay(TODAY);
      expect(repeated.tasks).toHaveLength(3);
      expect(repeated.tasks.map(task => task.id).sort()).toEqual(originalIds);
    }

    const [completedTask, scheduledTask, notedTask] = firstDay.tasks;
    updateTask({ ...completedTask, status: 'completed', actualFocusMinutes: 20 });
    updateTask({ ...scheduledTask, status: 'scheduled', startTime: '10:00' });
    updateTask({ ...notedTask, note: 'keep note', review: 'keep review' });

    const pastTasks: Task[] = [
      {
        id: 'past-habit-1',
        habitId: habit.id,
        origin: 'habit',
        name: habit.name,
        priority: habit.priority,
        status: 'scheduled',
        date: PAST,
        startTime: '09:00',
        durationMinutes: 25,
      },
      {
        id: 'past-habit-2',
        habitId: habit.id,
        origin: 'habit',
        name: habit.name,
        priority: habit.priority,
        status: 'inbox',
        date: PAST,
        durationMinutes: 25,
      },
    ];
    saveAllDailyLogs({ ...getAllDailyLogs(), [PAST]: { date: PAST, tasks: pastTasks } });
    await setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify([{
      id: 'focus-keep',
      timerId: 'timer-keep',
      taskId: completedTask.id,
      taskDate: TODAY,
      taskName: completedTask.name,
      priority: completedTask.priority,
      plannedSeconds: 1500,
      actualFocusSeconds: 1200,
      startedAt: 1,
      endedAt: 2,
      result: 'completed',
      measurement: 'measured',
    }]));

    const todayBefore = getDailyData(TODAY)!.tasks;
    const pastBefore = getDailyData(PAST)!.tasks;
    const focusBefore = getStorageItem(KEYS.FOCUS_SESSIONS);

    deactivate(habit);

    expect(getDailyData(TODAY)!.tasks).toEqual(todayBefore);
    expect(getDailyData(PAST)!.tasks).toEqual(pastBefore);
    expect(getStorageItem(KEYS.FOCUS_SESSIONS)).toBe(focusBefore);
  });

  it('rejects scheduling conflicts in confirm, drop, and taskOperations while alerting and leaving storage unchanged', async () => {
    const { candidate } = seedBlockerFixture();
    await mountController();
    const before = localStorage.getItem(KEYS.DAILY_LOGS);

    await act(async () => { controller!.actions.handleTaskClick(candidate); });
    await act(async () => { await controller!.actions.handleScheduleConfirm('09:00'); });
    expect(controller!.state.alertConfig.isOpen).toBe(true);
    expect(controller!.state.alertConfig.message).toContain('Blocker Task');
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);
    const storedCandidate = getDailyData(TODAY)!.tasks.find(task => task.id === candidate.id)!;
    expect(storedCandidate.status).toBe('inbox');
    expect(storedCandidate.startTime).toBeUndefined();
    expect(taskOperations.count).toBe(0);

    await act(async () => { controller!.actions.closeAlert(); });
    await act(async () => { await controller!.actions.handleTaskDropToTime(candidate.id, '09:00'); });
    expect(controller!.state.alertConfig.isOpen).toBe(true);
    expect(controller!.state.alertConfig.message).toContain('Blocker Task');
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);

    await expect(
      taskOperations.change(candidate, { date: TODAY, status: 'scheduled', startTime: '09:00' }, 'schedule'),
    ).rejects.toThrow('Scheduling conflict');
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);
    expect(taskOperations.count).toBe(0);
  });

  it('caps undo history at the 20 most recent task operations', async () => {
    const task: Task = {
      id: 'history-task',
      name: 'History Task',
      origin: 'manual',
      priority: 'none',
      status: 'inbox',
      date: TODAY,
      durationMinutes: 25,
    };
    saveAllDailyLogs({ [TODAY]: { date: TODAY, tasks: [task] } });
    const operations = new TaskOperations();
    let current: Task = task;

    for (let index = 0; index < 21; index += 1) {
      const next = current.status === 'inbox'
        ? { ...current, status: 'scheduled' as const, startTime: '23:00' }
        : { ...current, status: 'inbox' as const, startTime: undefined };
      await operations.change(
        current,
        { date: TODAY, status: next.status, startTime: next.startTime },
        'toggle',
      );
      expect(operations.count).toBe(Math.min(index + 1, 20));
      current = getDailyLogsSnapshot()[TODAY].tasks.find(item => item.id === task.id)!;
    }

    expect(operations.count).toBe(20);
    for (let index = 0; index < 20; index += 1) {
      await expect(operations.undo()).resolves.toBe('restored');
      expect(operations.count).toBe(19 - index);
    }
    await expect(operations.undo()).rejects.toThrow('No operation to undo');
  });

  it('falls back to inbox on undo conflict and preserves notes/review edited after the original operation', async () => {
    const original: Task = {
      id: 'undo-target',
      name: 'Undo Target',
      origin: 'manual',
      priority: 'none',
      status: 'scheduled',
      date: TODAY,
      startTime: '09:00',
      durationMinutes: 30,
      note: 'old note',
      review: 'old review',
    };
    saveAllDailyLogs({ [TODAY]: { date: TODAY, tasks: [original] } });
    const operations = new TaskOperations();
    await operations.change(original, { date: TODAY, status: 'inbox', startTime: undefined }, 'unschedule');

    const blocker: Task = {
      id: 'new-blocker',
      name: 'New Blocker',
      origin: 'manual',
      priority: 'none',
      status: 'scheduled',
      date: TODAY,
      startTime: '09:00',
      durationMinutes: 30,
    };
    const logs = getAllDailyLogs();
    logs[TODAY].tasks.push(blocker);
    saveAllDailyLogs(logs);

    const storedTarget = getDailyLogsSnapshot()[TODAY].tasks.find(task => task.id === original.id)!;
    updateTask({ ...storedTarget, note: 'new note', review: 'new review' });

    await expect(operations.undo()).resolves.toBe('inbox');
    const restored = getDailyLogsSnapshot()[TODAY].tasks.find(task => task.id === original.id)!;
    expect(restored).toMatchObject({
      status: 'inbox',
      note: 'new note',
      review: 'new review',
      date: TODAY,
    });
    expect(restored.startTime).toBeUndefined();
    expect(getDailyLogsSnapshot()[TODAY].tasks.find(task => task.id === blocker.id)).toMatchObject({
      status: 'scheduled',
      startTime: '09:00',
    });
  });

  it('clears taskOperations history when storage is replaced', async () => {
    const task: Task = {
      id: 'replace-task',
      name: 'Replace Task',
      origin: 'manual',
      priority: 'none',
      status: 'inbox',
      date: TODAY,
      durationMinutes: 30,
    };
    saveAllDailyLogs({ [TODAY]: { date: TODAY, tasks: [task] } });
    taskOperations.clear();
    await taskOperations.change(task, { date: TODAY, status: 'scheduled', startTime: '10:00' }, 'schedule');
    expect(taskOperations.count).toBe(1);

    window.dispatchEvent(new Event('mylifeos-storage-replaced'));
    expect(taskOperations.count).toBe(0);
  });

  it('F3: active or paused task guard rejects controller and taskOperations delete/reschedule without mutating storage', async () => {
    const task: Task = {
      id: 'active-task',
      name: 'Active Task',
      origin: 'manual',
      priority: 'none',
      status: 'scheduled',
      date: TODAY,
      startTime: '10:00',
      durationMinutes: 30,
    };
    saveAllDailyLogs({ [TODAY]: { date: TODAY, tasks: [task] } });
    const before = localStorage.getItem(KEYS.DAILY_LOGS);
    setActiveTaskIds([task.id]);

    const operations = new TaskOperations();
    await expect(
      operations.change(task, { date: TODAY, status: 'deleted', startTime: undefined }, 'delete'),
    ).rejects.toThrow('End the active or paused session before changing this task.');
    await expect(operations.reschedule([task], TARGET_DATE))
      .rejects.toThrow('End the active or paused session before changing this task.');
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);
    expect(operations.count).toBe(0);

    const pausedTimer = {
      timerId: 'timer-paused',
      taskId: task.id,
      taskName: task.name,
      taskDate: task.date,
      taskPriority: 'none',
      taskDurationMinutes: task.durationMinutes,
      duration: 1800,
      remaining: 600000,
      endTime: Date.now() + 600000,
      elapsed: 0,
      isActive: false,
      isFinished: false,
      isFocusMode: true,
    };
    getActiveTimersMock.mockImplementation((failClosed?: boolean) => (
      Promise.resolve(failClosed ? [pausedTimer] : [])
    ));

    await mountController();
    // The controller restores its active-task set from IPC on mount.
    setActiveTaskIds([task.id]);
    expect(controller?.state.dailyData?.tasks).toHaveLength(1);

    let deleted = true;
    await act(async () => { deleted = await controller!.actions.handleTaskDeleteToday(task.id); });
    expect(deleted).toBe(false);
    expect(controller!.state.alertConfig).toMatchObject({
      isOpen: true,
      message: translations.zh.task_running_action,
    });
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);
    expect(operations.count).toBe(0);

    await act(async () => { controller!.actions.closeAlert(); });
    let rescheduled = true;
    await act(async () => {
      rescheduled = await controller!.actions.handleReschedule(task, TARGET_DATE);
    });
    expect(rescheduled).toBe(false);
    expect(controller!.state.alertConfig).toMatchObject({
      isOpen: true,
      message: translations.zh.reschedule_running,
    });
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);

    await act(async () => { controller!.actions.closeAlert(); });
    let permanentlyDeleted: boolean | undefined = true;
    await act(async () => {
      permanentlyDeleted = controller!.actions.handleTaskDeletePermanent(task.id, 'habit-x', true);
    });
    expect(permanentlyDeleted).toBe(false);
    expect(controller!.state.alertConfig.isOpen).toBe(true);
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBe(before);
  });
});
