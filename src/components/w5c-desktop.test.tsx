import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import { applyTheme, writeTheme } from '../services/theme';
import App from '../App';
import DesktopFocusPanel from './DesktopFocusPanel';
import DesktopSettingsView from './DesktopSettingsView';
import DesktopW5CWorkbench from './DesktopW5CWorkbench';
import DesktopProfileW5C from './DesktopProfileW5C';
import type { Task } from '../types';

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 't-1',
  name: '高等数学核心真题',
  date: '2026-12-25',
  priority: 'P1',
  durationMinutes: 60,
  status: 'scheduled',
  startTime: '09:00',
  ...overrides,
});

describe('W5C unified desktop & tablet layout', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('renders 3-destination rail (计划/画像/设置), top-bar search, disabled undo 0/20, and no duplicate +新增', async () => {
    await act(async () => {
      root.render(
        <LanguageProvider>
          <App />
        </LanguageProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });

    const rail = container.querySelector('.w5c-rail');
    expect(rail).not.toBeNull();
    const railLabels = Array.from(rail!.querySelectorAll('.w5c-rail-btn span')).map((el) => el.textContent?.trim());
    // 3 destinations + bottom quick theme toggle (no Search / Habits utility items in rail)
    expect(railLabels.slice(0, 3)).toEqual(['计划', '画像', '设置']);
    expect(railLabels).not.toContain('搜索');
    expect(railLabels).not.toContain('习惯');

    const subbar = container.querySelector('.w5c-subbar');
    expect(subbar).not.toBeNull();
    expect(subbar!.textContent).toContain('搜索');
    expect(subbar!.textContent).toContain('撤销');
    expect(subbar!.textContent).toContain('0/20');
    expect(subbar!.textContent).not.toContain('新增');

    const undoBtn = subbar!.querySelector<HTMLButtonElement>('.w5c-undo-btn');
    expect(undoBtn).not.toBeNull();
    expect(undoBtn!.disabled).toBe(true);
  });

  it('creates one-time manual tasks with chosen duration via the single inline quick-add and covers 08:00-22:00', async () => {
    const onQuickCreateTask = vi.fn();
    const onClickSlot = vi.fn();
    await act(async () => {
      root.render(
        <LanguageProvider>
          <DesktopW5CWorkbench
            selectedDate="2026-12-25"
            isToday
            timelineMode="daytime"
            dailyTasks={[makeTask()]}
            inboxTasks={[]}
            scheduledTasks={[makeTask()]}
            activeTask={null}
            restoredTimerState={null}
            refreshToken={0}
            onQuickCreateTask={onQuickCreateTask}
            onQuickToggleDone={vi.fn()}
            onStartFocus={vi.fn()}
            onOpenCurrentSession={vi.fn()}
            onScheduleTask={vi.fn()}
            onClickSlot={onClickSlot}
            onDropTaskToTime={vi.fn()}
            onDragStart={vi.fn()}
            onOpenSettingsHabits={vi.fn()}
            onSaveTaskNote={vi.fn()}
          />
        </LanguageProvider>,
      );
    });

    // Verify timeline covers 08:00 through 22:00 (14 hour rows + closing 22:00 tick)
    const hourRows = container.querySelectorAll('.w5c-cal-hour');
    expect(hourRows.length).toBe(14);
    expect(hourRows[0].getAttribute('data-timeline-time')).toBe('08:00');
    expect(hourRows[13].getAttribute('data-timeline-time')).toBe('21:00');
    expect(container.querySelector('.w5c-cal-end')?.textContent).toContain('22:00');

    // Select 45m duration chip and submit inline task
    const chip45 = Array.from(container.querySelectorAll<HTMLButtonElement>('.w5c-dur-pill'))
      .find((b) => b.textContent?.trim() === '45m');
    expect(chip45).toBeDefined();
    await act(async () => { chip45!.click(); });

    const input = container.querySelector<HTMLInputElement>('.w5c-quick-add-row input');
    expect(input).not.toBeNull();
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      nativeSetter.call(input!, '回复导师邮件');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector('form.w5c-quick-add')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(onQuickCreateTask).toHaveBeenCalledWith({
      name: '回复导师邮件',
      durationMinutes: 45,
      priority: 'none',
    });

    // Clicking empty evening slot triggers slot picker
    const slot1930 = container.querySelector<HTMLButtonElement>('button[aria-label="排入 19:30"]');
    expect(slot1930).not.toBeNull();
    await act(async () => { slot1930!.click(); });
    expect(onClickSlot).toHaveBeenCalledWith('19:30');
  });

  it('switches Focus Hero artwork cleanly between Day (light) and Night (dark) themes', async () => {
    await act(async () => {
      root.render(
        <LanguageProvider>
          <DesktopFocusPanel
            activeTask={null}
            fallbackTask={makeTask()}
            restoredState={null}
            onStartFocus={vi.fn()}
            onOpenCurrentSession={vi.fn()}
            onToggleComplete={vi.fn()}
          />
        </LanguageProvider>,
      );
    });
    expect(container.querySelector('.w5c-hero.is-day')).not.toBeNull();
    expect(container.querySelector('#hDaySky')).not.toBeNull();

    await act(async () => {
      document.documentElement.classList.add('dark');
      await Promise.resolve();
    });
    expect(container.querySelector('.w5c-hero.is-night')).not.toBeNull();
    expect(container.querySelector('#hNightSky')).not.toBeNull();
  });

  it('unifies Habits, Appearance, Targets and Data inside DesktopSettingsView', async () => {
    const onChangeTheme = vi.fn((pref) => {
      writeTheme(pref);
      applyTheme(pref);
    });
    await act(async () => {
      root.render(
        <LanguageProvider>
          <DesktopSettingsView
            dateEyebrow="2026年12月25日"
            themePreference="light"
            refreshToken={0}
            onChangeTheme={onChangeTheme}
            onOpenHabits={vi.fn()}
            onOpenSettingsDialog={vi.fn()}
            onChangeLanguage={vi.fn()}
          />
        </LanguageProvider>,
      );
    });

    const text = container.textContent || '';
    expect(text).toContain('习惯计划');
    expect(text).toContain('新增习惯');
    expect(text).toContain('管理习惯');
    expect(text).toContain('外观主题');
    expect(text).toContain('计时提示音');
    expect(text).toContain('数据管理');

    const darkBtn = container.querySelector<HTMLButtonElement>('[data-theme-pref="dark"]');
    expect(darkBtn).not.toBeNull();
    await act(async () => { darkBtn!.click(); });
    expect(onChangeTheme).toHaveBeenCalledWith('dark');
  });

  it('renders compact W5C Bento profile with KPI strip, 30/60d matrix toggle, capsule mix bar, and annual heatmap/bars switch', async () => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    setStorageItem(KEYS.DAILY_LOGS, JSON.stringify({
      [todayStr]: {
        date: todayStr,
        tasks: [
          makeTask({ id: 'p-1', date: todayStr, priority: 'P1', durationMinutes: 60, status: 'completed', actualFocusMinutes: 60 }),
          makeTask({ id: 'p-2', date: todayStr, priority: 'P2', durationMinutes: 30, status: 'scheduled', startTime: '15:00' }),
        ],
      },
    }));
    const baseTs = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0, 0).getTime();
    setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify([
      {
        id: 's-1',
        timerId: 'timer-1',
        taskId: 'p-1',
        taskDate: todayStr,
        taskName: '高等数学核心真题',
        priority: 'P1',
        plannedSeconds: 3600,
        actualFocusSeconds: 3600,
        startedAt: baseTs,
        endedAt: baseTs + 3600 * 1000,
        result: 'completed',
        measurement: 'measured',
      },
    ]));

    await act(async () => {
      root.render(
        <LanguageProvider>
          <DesktopProfileW5C refreshToken={1} />
        </LanguageProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });

    expect(container.querySelector('[data-slot="profile-view"]')).not.toBeNull();
    // 4 compact KPI tiles
    expect(container.querySelectorAll('.w5c-kpi-tile').length).toBe(4);
    expect(container.querySelectorAll('.w5c-mat-col').length).toBe(30);

    // Toggle matrix to 60d
    const btn60 = Array.from(container.querySelectorAll<HTMLButtonElement>('.w5c-prof-top-right .w5c-seg-pill button'))
      .find((b) => b.textContent?.includes('60'));
    expect(btn60).toBeDefined();
    await act(async () => { btn60!.click(); });
    expect(container.querySelectorAll('.w5c-mat-col').length).toBe(60);

    // Open day detail modal from readout bar
    const readout = container.querySelector<HTMLButtonElement>('.w5c-readout-bar');
    expect(readout).not.toBeNull();
    await act(async () => { readout!.click(); });
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('完成明细');
    const closeBtn = container.querySelector<HTMLButtonElement>('[aria-label="关闭"]');
    await act(async () => { closeBtn!.click(); });

    // Toggle annual heatmap to monthly bars
    const barsBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.trim() === '月柱');
    expect(barsBtn).toBeDefined();
    await act(async () => { barsBtn!.click(); });
    expect(container.querySelectorAll('.w5c-year-bar-col').length).toBe(12);
  });
});
