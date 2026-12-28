import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import App from '../App';
import { LanguageProvider } from '../contexts/LanguageContext';
import { translations } from '../locales';
import { KEYS, setStorageReadOnly } from '../services/storage/localStorageStore';
import { writeOnboardingState } from '../services/onboardingSettings';
import type { Task } from '../types';
import { useAppShortcuts } from './useAppShortcuts';
import type { UseAppShortcutsOptions } from './useAppShortcuts';

vi.mock('./useAppController', () => ({
  useAppController: () => controllerFixture,
}));

vi.mock('../components/BatchRescheduleModal', () => ({ default: () => null }));
vi.mock('../components/HabitConfig', () => ({ default: () => null }));
vi.mock('../components/ManualTaskModal', () => ({ default: () => null }));
vi.mock('../components/PomodoroTimer', () => ({ default: () => null }));
vi.mock('../components/TimePickerModal', () => ({ default: () => null }));
vi.mock('../components/TaskReviewModal', () => ({ default: () => null }));
vi.mock('../components/CommandPalette', () => ({ default: () => null }));
vi.mock('../components/RescheduleModal', () => ({ default: () => null }));
vi.mock('../components/RecoveryModal', () => ({ default: () => null }));
vi.mock('../components/AlertModal', () => ({ default: () => null }));
vi.mock('../components/ConfirmModal', () => ({ default: () => null }));

const controllerFixture = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  actions: {} as Record<string, ReturnType<typeof vi.fn>>,
}));

type KeyInit = KeyboardEventInit & { keyCode?: number };

const pressKey = (init: KeyInit, target: EventTarget = document.body): KeyboardEvent => {
  const { keyCode, ...eventInit } = init;
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...eventInit });
  if (keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: keyCode });
  target.dispatchEvent(event);
  return event;
};

const makeOptions = (overrides: Partial<UseAppShortcutsOptions> = {}): UseAppShortcutsOptions => ({
  view: 'planner',
  isModalOpen: false,
  undoCount: 1,
  setView: vi.fn(),
  openManualTask: vi.fn(),
  openTaskSearch: vi.fn(),
  handleUndoTaskOperation: vi.fn(),
  openCurrentSession: vi.fn(),
  ...overrides,
});

const HookHarness = ({ options }: { options: UseAppShortcutsOptions }) => {
  useAppShortcuts(options);
  return null;
};

let hookContainer: HTMLDivElement | null = null;
let hookRoot: Root | null = null;

const renderHook = async (options: UseAppShortcutsOptions) => {
  hookContainer = document.createElement('div');
  document.body.appendChild(hookContainer);
  hookRoot = createRoot(hookContainer);
  await act(async () => {
    hookRoot!.render(<HookHarness options={options} />);
  });
};

const unmountHook = async () => {
  if (!hookRoot) return;
  const root = hookRoot;
  const container = hookContainer;
  hookRoot = null;
  hookContainer = null;
  await act(async () => { root.unmount(); });
  container?.remove();
};

const SAMPLE_TASK: Task = {
  id: 'sample-task',
  name: 'Sample task',
  priority: 'none',
  origin: 'manual',
  status: 'inbox',
  date: '2026-12-23',
  durationMinutes: 25,
};

const makeControllerState = (overrides: Record<string, unknown> = {}) => ({
  view: 'planner',
  selectedDate: '2026-12-23',
  dailyData: { date: '2026-12-23', tasks: [] },
  graphRefreshToken: 0,
  timelineMode: 'daytime',
  intervalMinutes: 30,
  autoStartFocus: false,
  undoCount: 1,
  isHabitConfigOpen: false,
  isManualTaskOpen: false,
  isTaskSearchOpen: false,
  reschedulingTask: null,
  undoTask: null,
  activeTask: null,
  restoredTimerState: null,
  pendingRecovery: null,
  isRecoveryModalOpen: false,
  schedulingTask: null,
  reviewingTask: null,
  alertConfig: { isOpen: false, message: '' },
  confirmConfig: { isOpen: false, message: '', onConfirm: () => undefined },
  isToday: true,
  inboxTasks: [],
  scheduledTasks: [],
  progressByPriority: { P1: 0, P2: 0, P3: 0 },
  dayLoadSummary: {
    totalPlannedMinutes: 0,
    inboxMinutes: 0,
    scheduledMinutes: 0,
    completedMinutes: 0,
    freeTimelineMinutes: 0,
    isOverloaded: false,
  },
  formattedDate: '2026年12月23日星期三',
  ...overrides,
});

const actionNames = [
  'setView',
  'setTimelineMode',
  'setIntervalMinutes',
  'handleDirectFocus',
  'openCurrentSession',
  'handleUndoTaskOperation',
  'handleBatchReschedule',
  'openHabitConfig',
  'closeHabitConfig',
  'openManualTask',
  'closeManualTask',
  'openTaskSearch',
  'closeTaskSearch',
  'jumpToTask',
  'openReschedule',
  'closeReschedule',
  'handleReschedule',
  'handleUndoDelete',
  'handleManualTaskCreate',
  'setRestoredTimerState',
  'loadData',
  'changeDate',
  'goToToday',
  'selectDate',
  'handleTaskClick',
  'closeSchedulingModal',
  'openTaskReview',
  'closeTaskReview',
  'handleScheduleConfirm',
  'handleTaskDropToTime',
  'handleTaskComplete',
  'handleTaskDeleteToday',
  'handleTaskDeletePermanent',
  'closeTimer',
  'openRecoveryPrompt',
  'closeRecoveryPrompt',
  'handleRecoveryResumeBreak',
  'handleRecoveryCompleteTask',
  'handleRecoveryDismiss',
  'handleTaskUnschedule',
  'handleTaskReviewSave',
  'closeAlert',
  'closeConfirm',
  'reportStorageError',
] as const;

const makeControllerActions = () =>
  Object.fromEntries(actionNames.map(name => [name, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>;

let appContainer: HTMLDivElement | null = null;
let appRoot: Root | null = null;

const mountApp = async (overrides: Record<string, unknown> = {}) => {
  controllerFixture.state = makeControllerState(overrides);
  controllerFixture.actions = makeControllerActions();
  appContainer = document.createElement('div');
  document.body.appendChild(appContainer);
  appRoot = createRoot(appContainer);
  await act(async () => {
    appRoot!.render(
      <LanguageProvider>
        <App />
      </LanguageProvider>,
    );
  });
};

const unmountApp = async () => {
  if (!appRoot) return;
  const root = appRoot;
  const container = appContainer;
  appRoot = null;
  appContainer = null;
  await act(async () => { root.unmount(); });
  container?.remove();
};

const expectModalShortcutsBlocked = () => {
  const events = [
    pressKey({ key: 'j', ctrlKey: true }),
    pressKey({ key: 'k', ctrlKey: true }),
    pressKey({ key: 'z', ctrlKey: true }),
    pressKey({ key: 'n' }),
  ];
  events.forEach(event => expect(event.defaultPrevented).toBe(false));
  expect(controllerFixture.actions.openCurrentSession).not.toHaveBeenCalled();
  expect(controllerFixture.actions.openTaskSearch).not.toHaveBeenCalled();
  expect(controllerFixture.actions.handleUndoTaskOperation).not.toHaveBeenCalled();
  expect(controllerFixture.actions.openManualTask).not.toHaveBeenCalled();
};

describe('M07-2 · useAppShortcuts', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useRealTimers();
    localStorage.clear();
    setStorageReadOnly(false);
  });

  afterEach(async () => {
    await unmountHook();
    await unmountApp();
    document.body.innerHTML = '';
    localStorage.clear();
    setStorageReadOnly(false);
    vi.restoreAllMocks();
  });

  it.each([
    { name: 'Ctrl', modifier: { ctrlKey: true } },
    { name: 'Meta', modifier: { metaKey: true } },
  ])('$name+J/K/Z invoke each handler exactly once per key press', async ({ modifier }) => {
    const options = makeOptions();
    await renderHook(options);

    const j = pressKey({ key: 'j', ...modifier });
    const k = pressKey({ key: 'k', ...modifier });
    const z = pressKey({ key: 'z', ...modifier });

    expect(j.defaultPrevented).toBe(true);
    expect(k.defaultPrevented).toBe(true);
    expect(z.defaultPrevented).toBe(true);
    expect(options.openCurrentSession).toHaveBeenCalledTimes(1);
    expect(options.openTaskSearch).toHaveBeenCalledTimes(1);
    expect(options.handleUndoTaskOperation).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated keydown events for every shortcut', async () => {
    const options = makeOptions();
    await renderHook(options);

    const events = [
      pressKey({ key: 'j', ctrlKey: true, repeat: true }),
      pressKey({ key: 'k', ctrlKey: true, repeat: true }),
      pressKey({ key: 'z', ctrlKey: true, repeat: true }),
      pressKey({ key: '1', ctrlKey: true, repeat: true }),
      pressKey({ key: '2', ctrlKey: true, repeat: true }),
      pressKey({ key: 'n', repeat: true }),
    ];

    events.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.setView).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'isComposing', flag: { isComposing: true } },
    { name: 'keyCode 229', flag: { keyCode: 229 } },
  ])('ignores every shortcut during IME composition (%s)', async ({ flag }) => {
    const options = makeOptions();
    await renderHook(options);

    const events = [
      pressKey({ key: 'j', ctrlKey: true, ...flag }),
      pressKey({ key: 'k', ctrlKey: true, ...flag }),
      pressKey({ key: 'z', ctrlKey: true, ...flag }),
      pressKey({ key: '1', ctrlKey: true, ...flag }),
      pressKey({ key: '2', ctrlKey: true, ...flag }),
      pressKey({ key: 'n', ...flag }),
    ];

    events.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.setView).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'role=dialog', attributes: { role: 'dialog' } },
    { name: 'role=alertdialog', attributes: { role: 'alertdialog' } },
    { name: 'aria-modal=true', attributes: { 'aria-modal': 'true' } },
  ])('blocks Ctrl+J/K/Z and N while a visible dialog is in the DOM (%s)', async ({ attributes }) => {
    const options = makeOptions();
    await renderHook(options);
    const dialog = document.createElement('div');
    Object.entries(attributes).forEach(([name, value]) => dialog.setAttribute(name, value));
    document.body.appendChild(dialog);

    const blocked = [
      pressKey({ key: 'j', ctrlKey: true }),
      pressKey({ key: 'k', ctrlKey: true }),
      pressKey({ key: 'z', ctrlKey: true }),
      pressKey({ key: 'n' }),
    ];
    blocked.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();

    // Dialogs marked inert by the topmost modal are not visible.
    const inert = document.createElement('div');
    inert.setAttribute('inert', '');
    inert.appendChild(dialog);
    document.body.appendChild(inert);
    pressKey({ key: 'k', ctrlKey: true });
    pressKey({ key: 'n' });
    expect(options.openTaskSearch).toHaveBeenCalledTimes(1);
    expect(options.openManualTask).toHaveBeenCalledTimes(1);
    inert.remove();
    dialog.remove();
  });

  it('blocks Ctrl+J/K/Z and N when React reports a modal is open', async () => {
    const options = makeOptions({ isModalOpen: true });
    await renderHook(options);

    const blocked = [
      pressKey({ key: 'j', ctrlKey: true }),
      pressKey({ key: 'k', ctrlKey: true }),
      pressKey({ key: 'z', ctrlKey: true }),
      pressKey({ key: 'n' }),
    ];
    blocked.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'input',
      mountTarget: () => {
        const element = document.createElement('input');
        document.body.appendChild(element);
        return element;
      },
    },
    {
      name: 'textarea',
      mountTarget: () => {
        const element = document.createElement('textarea');
        document.body.appendChild(element);
        return element;
      },
    },
    {
      name: 'select',
      mountTarget: () => {
        const element = document.createElement('select');
        document.body.appendChild(element);
        return element;
      },
    },
    {
      name: 'contenteditable',
      mountTarget: () => {
        const element = document.createElement('div');
        element.setAttribute('contenteditable', 'true');
        document.body.appendChild(element);
        return element;
      },
    },
    {
      name: 'nested element inside contenteditable',
      mountTarget: () => {
        const element = document.createElement('div');
        element.setAttribute('contenteditable', 'true');
        const child = document.createElement('span');
        child.textContent = 'editable';
        element.appendChild(child);
        document.body.appendChild(element);
        return child;
      },
    },
  ])('blocks Ctrl+J/K/Z and N from editing target $name', async ({ mountTarget }) => {
    const options = makeOptions();
    await renderHook(options);
    const target = mountTarget();

    const blocked = [
      pressKey({ key: 'j', ctrlKey: true }, target),
      pressKey({ key: 'k', ctrlKey: true }, target),
      pressKey({ key: 'z', ctrlKey: true }, target),
      pressKey({ key: 'n' }, target),
    ];
    blocked.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'Alt', flag: { altKey: true } },
    { name: 'Shift', flag: { shiftKey: true } },
  ])('ignores Ctrl+J/K/Z and Ctrl+1/2 when %s is held', async ({ flag }) => {
    const options = makeOptions();
    await renderHook(options);

    const events = [
      pressKey({ key: 'j', ctrlKey: true, ...flag }),
      pressKey({ key: 'k', ctrlKey: true, ...flag }),
      pressKey({ key: 'z', ctrlKey: true, ...flag }),
      pressKey({ key: '1', ctrlKey: true, ...flag }),
      pressKey({ key: '2', ctrlKey: true, ...flag }),
    ];
    events.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.openTaskSearch).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.setView).not.toHaveBeenCalled();
  });

  it('does not call undo when undoCount is zero and uses the latest options after rerender', async () => {
    const options = makeOptions({ undoCount: 0 });
    await renderHook(options);

    pressKey({ key: 'z', ctrlKey: true });
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();

    await act(async () => {
      hookRoot!.render(<HookHarness options={{ ...options, undoCount: 1 }} />);
    });
    pressKey({ key: 'z', ctrlKey: true });
    expect(options.handleUndoTaskOperation).toHaveBeenCalledTimes(1);
  });

  it('keeps Ctrl+K available while storage is read-only and blocks the other shortcuts', async () => {
    setStorageReadOnly(true);
    const options = makeOptions();
    await renderHook(options);

    const k = pressKey({ key: 'k', ctrlKey: true });
    expect(k.defaultPrevented).toBe(true);
    expect(options.openTaskSearch).toHaveBeenCalledTimes(1);

    const blocked = [
      pressKey({ key: 'j', ctrlKey: true }),
      pressKey({ key: 'z', ctrlKey: true }),
      pressKey({ key: '1', ctrlKey: true }),
      pressKey({ key: '2', ctrlKey: true }),
      pressKey({ key: 'n' }),
    ];
    blocked.forEach(event => expect(event.defaultPrevented).toBe(false));
    expect(options.openCurrentSession).not.toHaveBeenCalled();
    expect(options.handleUndoTaskOperation).not.toHaveBeenCalled();
    expect(options.setView).not.toHaveBeenCalled();
    expect(options.openManualTask).not.toHaveBeenCalled();
  });

  it('opens a manual task with N only in the planner view', async () => {
    const options = makeOptions({ view: 'profile' });
    await renderHook(options);

    pressKey({ key: 'n' });
    expect(options.openManualTask).not.toHaveBeenCalled();

    await act(async () => {
      hookRoot!.render(<HookHarness options={{ ...options, view: 'planner' }} />);
    });
    const lower = pressKey({ key: 'n' });
    const upper = pressKey({ key: 'N', shiftKey: true });
    expect(lower.defaultPrevented).toBe(true);
    expect(upper.defaultPrevented).toBe(true);
    expect(options.openManualTask).toHaveBeenCalledTimes(2);
  });

  it('attaches one keydown listener per mount and removes it cleanly across repeated mount/unmount cycles', async () => {
    const activeKeydownListeners = new Set<EventListenerOrEventListenerObject>();
    const originalAdd = window.addEventListener;
    const originalRemove = window.removeEventListener;
    const addSpy = vi.fn((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
      if (type === 'keydown' && listener) activeKeydownListeners.add(listener);
      return originalAdd.call(window, type, listener as EventListener, options);
    });
    const removeSpy = vi.fn((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => {
      if (type === 'keydown' && listener) activeKeydownListeners.delete(listener);
      return originalRemove.call(window, type, listener as EventListener, options);
    });
    window.addEventListener = addSpy as unknown as typeof window.addEventListener;
    window.removeEventListener = removeSpy as unknown as typeof window.removeEventListener;
    try {
      for (let cycle = 0; cycle < 5; cycle += 1) {
        const options = makeOptions();
        await renderHook(options);
        expect(activeKeydownListeners.size).toBe(1);
        pressKey({ key: 'j', ctrlKey: true });
        expect(options.openCurrentSession).toHaveBeenCalledTimes(1);
        await unmountHook();
        expect(activeKeydownListeners.size).toBe(0);
      }

      const options = makeOptions();
      await renderHook(options);
      pressKey({ key: 'j', ctrlKey: true });
      expect(options.openCurrentSession).toHaveBeenCalledTimes(1);
      await unmountHook();
      expect(activeKeydownListeners.size).toBe(0);
    } finally {
      window.addEventListener = originalAdd;
      window.removeEventListener = originalRemove;
    }
  });
});

describe('M07-2 · App-level shortcut routing', () => {
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useRealTimers();
    localStorage.clear();
    writeOnboardingState('completed');
    localStorage.setItem(KEYS.LANGUAGE, 'zh');
    setStorageReadOnly(false);
  });

  afterEach(async () => {
    await unmountApp();
    document.body.innerHTML = '';
    localStorage.clear();
    setStorageReadOnly(false);
    vi.restoreAllMocks();
  });

  it('routes all shortcuts through controller actions when no modal is open', async () => {
    await mountApp();
    const actions = controllerFixture.actions;

    expect(pressKey({ key: 'n' }).defaultPrevented).toBe(true);
    expect(actions.openManualTask).toHaveBeenCalledTimes(1);

    expect(pressKey({ key: 'k', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.openTaskSearch).toHaveBeenCalledTimes(1);

    expect(pressKey({ key: 'j', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.openCurrentSession).toHaveBeenCalledTimes(1);

    expect(pressKey({ key: 'z', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.handleUndoTaskOperation).toHaveBeenCalledTimes(1);

    expect(pressKey({ key: '1', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.setView).toHaveBeenLastCalledWith('planner');
    expect(pressKey({ key: '2', ctrlKey: true }).defaultPrevented).toBe(true);
    expect(actions.setView).toHaveBeenLastCalledWith('profile');
  });

  it.each([
    { name: 'isHabitConfigOpen', override: { isHabitConfigOpen: true } },
    { name: 'isTaskSearchOpen', override: { isTaskSearchOpen: true } },
    { name: 'isManualTaskOpen', override: { isManualTaskOpen: true } },
    { name: 'activeTask', override: { activeTask: SAMPLE_TASK } },
    { name: 'schedulingTask', override: { schedulingTask: SAMPLE_TASK } },
    { name: 'reschedulingTask', override: { reschedulingTask: SAMPLE_TASK } },
    { name: 'reviewingTask', override: { reviewingTask: SAMPLE_TASK } },
    { name: 'isRecoveryModalOpen', override: { isRecoveryModalOpen: true } },
    { name: 'alertConfig.isOpen', override: { alertConfig: { isOpen: true, message: 'alert' } } },
    { name: 'confirmConfig.isOpen', override: { confirmConfig: { isOpen: true, message: 'confirm', onConfirm: () => undefined } } },
  ])('blocks Ctrl+J/K/Z and N while $name is open', async ({ override }) => {
    await mountApp(override);
    expectModalShortcutsBlocked();
  });

  it('blocks Ctrl+J/K/Z and N while the batch reschedule modal is open', async () => {
    await mountApp();
    const label = translations.zh.ui_batch_reschedule;
    const batchButton = Array.from(appContainer!.getElementsByTagName('button'))
      .find(button => button.textContent?.includes(label));
    expect(batchButton).toBeDefined();
    await act(async () => { batchButton!.click(); });
    expectModalShortcutsBlocked();
  });

  it('blocks Ctrl+J/K/Z and N while the settings panel is open', async () => {
    await mountApp();
    // W5C places settings-trigger inside the unified Settings view.
    const settingsNav = Array.from(appContainer!.querySelectorAll('.w5c-rail button'))
      .find(button => button.textContent?.trim() === translations.zh.settings_title);
    expect(settingsNav).toBeDefined();
    await act(async () => { (settingsNav as HTMLButtonElement).click(); });
    const settingsTrigger = Array.from(appContainer!.getElementsByTagName('button'))
      .find(button => button.dataset.slot === 'settings-trigger');
    expect(settingsTrigger).toBeDefined();
    await act(async () => { settingsTrigger!.click(); });
    expectModalShortcutsBlocked();
  });
});
