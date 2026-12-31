import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import { writeOnboardingState } from '../services/onboardingSettings';
import { formatDateLocal } from '../services/storage';
import { electronIPC, type PomodoroUpdateData } from '../services/electronIPC';
import { clearToasts } from '../ui';

vi.mock('../services/platform', () => ({ isAndroid: vi.fn(() => false) }));

const createMobileMatchMedia = () => (query: string): MediaQueryList => ({
  matches: query === '(max-width: 767px)',
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(() => false),
});

describe('mobile active focus hero card', () => {
  let container: HTMLDivElement;
  let root: Root;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    clearToasts();
    writeOnboardingState('completed');
    setStorageItem(KEYS.LANGUAGE, 'zh');
    document.documentElement.classList.remove('dark');
    document.documentElement.dataset.theme = 'light';
    window.matchMedia = vi.fn(createMobileMatchMedia());
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.matchMedia = originalMatchMedia;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('replaces the simple mobile pill with the day/night focus hero card when returning to planner', async () => {
    const today = formatDateLocal(new Date());
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({
        [today]: {
          date: today,
          tasks: [
            {
              id: 't-cet6',
              name: '六级词汇',
              priority: 'P1',
              status: 'scheduled',
              date: today,
              startTime: '18:00',
              durationMinutes: 45,
              origin: 'manual',
            },
          ],
        },
      }),
    );

    const activeTimer: PomodoroUpdateData = {
      timerId: 'timer_cet6_1',
      duration: 45 * 60,
      remaining: (44 * 60 + 29) * 1000,
      endTime: Date.now() + (44 * 60 + 29) * 1000,
      elapsed: 31,
      isFinished: false,
      isActive: true,
      isFocusMode: true,
      notificationsEnabled: true,
      taskId: 't-cet6',
      taskName: '六级词汇',
      taskDate: today,
      taskPriority: 'P1',
      taskDurationMinutes: 45,
    };

    const updateListeners = new Set<(data: PomodoroUpdateData) => void>();
    vi.spyOn(electronIPC, 'getActiveTimers').mockResolvedValue([activeTimer]);
    vi.spyOn(electronIPC, 'getPendingRecoveries').mockResolvedValue([]);
    vi.spyOn(electronIPC, 'getCompletedFocus').mockResolvedValue([]);
    vi.spyOn(electronIPC, 'onPomodoroUpdate').mockImplementation((listener) => {
      updateListeners.add(listener);
      return () => { updateListeners.delete(listener); };
    });

    await act(async () => {
      root.render(
        <LanguageProvider>
          <App />
        </LanguageProvider>,
      );
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Close the full-screen PomodoroTimer overlay to return to the mobile planner.
    const closeBtn = container.querySelector('.motion-focus-close') as HTMLButtonElement | null;
    expect(closeBtn).not.toBeNull();
    await act(async () => {
      closeBtn!.click();
    });

    // Day-mode illustrated hero card replaces the plain session pill.
    expect(container.querySelector('.h-live-session-pill')).toBeNull();
    const heroWrapper = container.querySelector('.h-mobile-focus-hero');
    expect(heroWrapper).not.toBeNull();
    expect(heroWrapper?.querySelector('.w5c-hero.is-day')).not.toBeNull();
    expect(heroWrapper?.querySelector('#hDaySky')).not.toBeNull();
    expect(heroWrapper?.textContent).toContain('六级词汇');
    expect(heroWrapper?.querySelector('.w5c-hero-timer')?.textContent).toBe('44:29');
    expect(heroWrapper?.querySelector('.w5c-hero-progress')).not.toBeNull();
    expect(heroWrapper?.textContent).toContain('暂停');
    expect(heroWrapper?.textContent).toContain('完成');
    expect(heroWrapper?.textContent).toContain('展开');

    // Live countdown advances second-by-second.
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(heroWrapper?.querySelector('.w5c-hero-timer')?.textContent).toBe('44:27');

    // Switching to dark mode switches the card to the night-sky illustration.
    await act(async () => {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.theme = 'dark';
      await Promise.resolve();
    });
    expect(heroWrapper?.querySelector('.w5c-hero.is-night')).not.toBeNull();
    expect(heroWrapper?.querySelector('#hNightSky')).not.toBeNull();

    // Pause inline toggles the button label cleanly.
    const pauseBtn = heroWrapper?.querySelector('.w5c-hpri') as HTMLButtonElement;
    await act(async () => {
      pauseBtn.click();
    });
    expect(heroWrapper?.textContent).toContain('继续');

    // Expand reopens the full-screen day/night PomodoroTimer overlay.
    const expandBtn = Array.from(heroWrapper?.querySelectorAll('.w5c-hsec') || [])
      .find((btn) => btn.textContent?.includes('展开')) as HTMLButtonElement | undefined;
    expect(expandBtn).not.toBeUndefined();
    await act(async () => {
      expandBtn!.click();
      await Promise.resolve();
    });
    expect(container.querySelector('.motion-focus-overlay')).not.toBeNull();

    // Close again, then mark completed focus session via update listener: hero disappears.
    const closeAgain = container.querySelector('.motion-focus-close') as HTMLButtonElement | null;
    await act(async () => {
      closeAgain!.click();
    });
    expect(container.querySelector('.h-mobile-focus-hero')).not.toBeNull();

    await act(async () => {
      updateListeners.forEach((listener) => listener({
        ...activeTimer,
        remaining: 0,
        isActive: false,
        isFinished: true,
        completionPersisted: true,
      }));
      await Promise.resolve();
    });
    expect(container.querySelector('.h-mobile-focus-hero')).toBeNull();
  });
});
