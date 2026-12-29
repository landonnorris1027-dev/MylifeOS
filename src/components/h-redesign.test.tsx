import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import { formatDateLocal } from '../services/storage';
import QuickNewSheet from './QuickNewSheet';
import QuickScheduleSheet from './QuickScheduleSheet';
import SlotPickSheet from './SlotPickSheet';
import MobileProfileH from './MobileProfileH';
import MobileSettingsView from './MobileSettingsView';
import AppearanceSheet from './AppearanceSheet';
import PreferencesSettings from './PreferencesSettings';
import PomodoroTimer from './PomodoroTimer';
import { DEFAULT_FOCUS_SETTINGS } from '../services/focusSettings';
import { DEFAULT_PROFILE_SETTINGS } from '../services/profileSettings';
import { DEFAULT_DESKTOP_SETTINGS } from '../services/desktopSettings';
import { DEFAULT_PLANNER_SETTINGS } from '../services/plannerSettings';
import type { Task } from '../types';

vi.mock('../services/platform', () => ({ isAndroid: vi.fn(() => false) }));

describe('H-version UI components', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    document.documentElement.classList.remove('dark');
    document.documentElement.dataset.theme = 'light';
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('QuickNewSheet opens on 临时任务 without priority selector, switches to 习惯 with P1/P2/P3', async () => {
    const onCreateTask = vi.fn();
    await act(async () => {
      root.render(
        <LanguageProvider>
          <QuickNewSheet
            open
            onClose={vi.fn()}
            onCreateTask={onCreateTask}
            onHabitAdded={vi.fn()}
            onManageHabits={vi.fn()}
            onError={vi.fn()}
          />
        </LanguageProvider>,
      );
    });
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe('临时任务');
    expect(container.querySelector('.h-prio-pills')).toBeNull();
    expect(container.querySelectorAll('.h-dur-pills button')).toHaveLength(4);
    expect(container.textContent).toContain('管理已有习惯 (0)');

    const habitTab = Array.from(container.querySelectorAll('[role="tab"]'))
      .find((b) => b.textContent === '习惯') as HTMLButtonElement;
    await act(async () => { habitTab.click(); });
    // Now renders the full HabitForm with semantic PrioritySelector radios, goal input, duration picker, and effective mode.
    expect(container.querySelectorAll('[role="radiogroup"] [role="radio"]')).toHaveLength(3);
    expect(container.querySelector('.rare-duration-surface')).not.toBeNull();
    expect(container.textContent).toContain('长期生效');
    expect(container.textContent).toContain('日期范围');
    expect(container.textContent).toContain('自选星期');
  });

  it('QuickScheduleSheet shows 4-col grid with non-half-hour edge, unplan button and collapsed custom fold', async () => {
    const scheduled: Task = {
      id: 's1', name: '阅读笔记', priority: 'P1', status: 'scheduled',
      date: '2099-12-24', startTime: '14:30', durationMinutes: 25, origin: 'habit', habitId: 'h1',
    };
    const editing: Task = {
      id: 's2', name: '研究计划', priority: 'P3', status: 'scheduled',
      date: '2099-12-24', startTime: '16:00', durationMinutes: 45, origin: 'habit', habitId: 'h2',
    };
    const onConfirm = vi.fn();
    const onUnschedule = vi.fn();

    await act(async () => {
      root.render(
        <LanguageProvider>
          <QuickScheduleSheet
            task={editing}
            dailyTasks={[scheduled, editing]}
            timelineMode="daytime"
            onConfirm={onConfirm}
            onUnschedule={onUnschedule}
            onClose={vi.fn()}
          />
        </LanguageProvider>,
      );
    });

    const edgeBtn = Array.from(container.querySelectorAll('.h-slot-grid button'))
      .find((b) => b.textContent === '14:55') as HTMLButtonElement;
    expect(edgeBtn).toBeDefined();
    await act(async () => { edgeBtn.click(); });
    expect(onConfirm).toHaveBeenCalledWith(editing, '14:55');

    const fold = container.querySelector('details.h-exact-fold') as HTMLDetailsElement;
    expect(fold.open).toBe(false);

    const unplan = container.querySelector('.h-unplan-btn') as HTMLButtonElement;
    await act(async () => { unplan.click(); });
    expect(onUnschedule).toHaveBeenCalledWith(editing);
  });

  it('SlotPickSheet schedules a fitting task on one tap', async () => {
    const task: Task = {
      id: 'i1', name: '回复导师邮件', priority: 'none', status: 'inbox',
      date: '2099-12-24', durationMinutes: 10, origin: 'manual',
    };
    const onPickTask = vi.fn();
    await act(async () => {
      root.render(
        <LanguageProvider>
          <SlotPickSheet
            slotTime="16:30"
            fittingTasks={[task]}
            onPickTask={onPickTask}
            onClose={vi.fn()}
          />
        </LanguageProvider>,
      );
    });
    const pick = container.querySelector('.h-slot-pick-item') as HTMLButtonElement;
    expect(pick.textContent).toContain('16:30 – 16:40');
    await act(async () => { pick.click(); });
    expect(onPickTask).toHaveBeenCalledWith(task, '16:30');
  });

  it('PomodoroTimer updates day/night hero SVG scene when document theme switches', async () => {
    const task: Task = {
      id: 'p1', name: '高数真题', priority: 'P1', status: 'scheduled',
      date: '2099-12-24', durationMinutes: 25,
    };
    await act(async () => {
      root.render(
        <LanguageProvider>
          <PomodoroTimer task={task} onClose={vi.fn()} onComplete={vi.fn()} onSessionStateChange={vi.fn()} />
        </LanguageProvider>,
      );
    });
    expect(container.querySelector('.h-hero-panel.is-day')).not.toBeNull();
    expect(container.querySelector('#hDaySky')).not.toBeNull();

    await act(async () => {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.theme = 'dark';
      await Promise.resolve();
    });
    expect(container.querySelector('.h-hero-panel.is-night')).not.toBeNull();
    expect(container.querySelector('#hNightSky')).not.toBeNull();
  });

  it('MobileProfileH renders fixed 30d matrix, interactive day breakdown, sparkline, floating pill mix, and heatmap toggle', async () => {
    const today = formatDateLocal(new Date());
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({
        [today]: {
          date: today,
          tasks: [
            { id: 't1', name: '线性代数错题', priority: 'P1', status: 'completed', date: today, startTime: '09:00', durationMinutes: 30, origin: 'habit', habitId: 'h1' },
            { id: 't2', name: '英语精读', priority: 'P2', status: 'scheduled', date: today, startTime: '10:00', durationMinutes: 45, origin: 'habit', habitId: 'h2' },
          ],
        },
      }),
    );

    await act(async () => {
      root.render(<LanguageProvider><MobileProfileH /></LanguageProvider>);
    });

    // Fixed 30d matrix, NO removed legacy sections
    expect(container.querySelectorAll('.h-dp-col')).toHaveLength(30);
    expect(container.textContent).toContain('近 30 日');
    expect(container.textContent).not.toContain('近 60 日');
    expect(container.textContent).not.toContain('查看时段每日明细表');
    expect(container.textContent).not.toContain('时段复盘');

    // Open day breakdown popup from bottom readout bar
    const readout = container.querySelector('.h-fg-readout') as HTMLButtonElement;
    await act(async () => { readout.click(); });
    expect(container.textContent).toContain('完成明细');
    expect(container.textContent).toContain('线性代数错题');
    expect(container.querySelector('.h-day-pop-chip.muted')).toBeNull();

    // Switch shared range to 当日 -> sparkline shows P1 · P2 · P3 完成度
    const closeBtn = container.querySelector('[aria-label="关闭"]') as HTMLButtonElement;
    await act(async () => { closeBtn.click(); });
    const dayBtn = Array.from(container.querySelectorAll('.h-dp-seg button'))
      .find((b) => b.textContent === '当日') as HTMLButtonElement;
    await act(async () => { dayBtn.click(); });
    expect(container.textContent).toContain('P1 · P2 · P3 完成度');

    // Chinese annual heatmap weekday axis
    expect(Array.from(container.querySelectorAll('.h-dp-week-axis span')).map((el) => el.textContent))
      .toEqual(['一', '', '三', '', '五', '', '']);

    // Switch annual focus to 月柱
    const barsBtn = Array.from(container.querySelectorAll('.h-dp-seg button'))
      .find((b) => b.textContent === '月柱') as HTMLButtonElement;
    await act(async () => { barsBtn.click(); });
    expect(container.querySelectorAll('.h-dp-bar-col')).toHaveLength(12);

    // English annual heatmap weekday axis
    setStorageItem(KEYS.LANGUAGE, 'en');
    await act(async () => {
      root.render(<LanguageProvider key="en"><MobileProfileH refreshToken={2} /></LanguageProvider>);
    });
    expect(Array.from(container.querySelectorAll('.h-dp-week-axis span')).map((el) => el.textContent))
      .toEqual(['Mon', '', 'Wed', '', 'Fri', '', '']);
  });

  it('separates 外观 sheet from 设置 and removes duplicate 外观 section inside PreferencesSettings', async () => {
    const onOpenAppearance = vi.fn();
    const onOpenSettings = vi.fn();
    await act(async () => {
      root.render(
        <LanguageProvider>
          <MobileSettingsView
            habitCount={3}
            dateEyebrow="12月24日 星期四"
            themePreference="light"
            onAddHabit={vi.fn()}
            onManageHabits={vi.fn()}
            onOpenAppearance={onOpenAppearance}
            onOpenSettings={onOpenSettings}
          />
        </LanguageProvider>,
      );
    });
    expect(container.textContent).not.toContain('重置演示数据');
    expect(container.textContent).toContain('外观');
    expect(container.textContent).toContain('设置');

    await act(async () => {
      root.render(
        <LanguageProvider>
          <AppearanceSheet open preference="light" onChange={vi.fn()} onClose={vi.fn()} />
        </LanguageProvider>,
      );
    });
    const darkBtn = container.querySelector('[data-theme-pref="dark"]') as HTMLButtonElement;
    await act(async () => { darkBtn.click(); });
    expect(localStorage.getItem('mylifeos_theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await act(async () => {
      root.render(
        <LanguageProvider>
          <PreferencesSettings
            hideAppearance
            focusSettings={DEFAULT_FOCUS_SETTINGS}
            profileSettings={DEFAULT_PROFILE_SETTINGS}
            desktopSettings={DEFAULT_DESKTOP_SETTINGS}
            plannerSettings={DEFAULT_PLANNER_SETTINGS}
            handleFocusSettingsChange={vi.fn()}
            handleProfileSettingsChange={vi.fn()}
            handleDesktopSettingsChange={vi.fn()}
            handlePlannerSettingsChange={vi.fn()}
          />
        </LanguageProvider>,
      );
    });
    expect(container.querySelector('a[href="#settings-appearance"]')).toBeNull();
    expect(container.querySelector('#settings-appearance')).toBeNull();
    expect(container.querySelector('a[href="#settings-profile"]')).not.toBeNull();
  });
});
