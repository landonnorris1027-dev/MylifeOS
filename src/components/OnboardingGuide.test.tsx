import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import axe from 'axe-core';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import {
  ONBOARDING_KEY,
  hasAnyUserData,
  readOnboardingState,
  shouldAutoOpenOnboarding,
  writeOnboardingState,
} from '../services/onboardingSettings';
import OnboardingGuide from './OnboardingGuide';
import App from '../App';

describe('OnboardingGuide and onboardingSettings', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    setStorageItem(KEYS.LANGUAGE, 'zh');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  it('auto-opens only for an unseen empty library and never modifies backup data keys', () => {
    expect(hasAnyUserData()).toBe(false);
    expect(shouldAutoOpenOnboarding(false)).toBe(true);
    expect(shouldAutoOpenOnboarding(true)).toBe(false);

    writeOnboardingState('skipped');
    expect(readOnboardingState().status).toBe('skipped');
    expect(shouldAutoOpenOnboarding(false)).toBe(false);
    expect(localStorage.getItem(ONBOARDING_KEY)).not.toBeNull();
    expect(localStorage.getItem(KEYS.DAILY_LOGS)).toBeNull();
    expect(localStorage.getItem(KEYS.HABITS)).toBeNull();
    expect(localStorage.getItem(KEYS.FOCUS_SESSIONS)).toBeNull();
  });

  it('steps through all 6 tour screens, switches target views, and supports finish actions', async () => {
    const onClose = vi.fn();
    const onNavigateView = vi.fn();
    const onCreateHabit = vi.fn();
    const onCreateTask = vi.fn();

    await act(async () => {
      root.render(
        <LanguageProvider>
          <OnboardingGuide
            open
            mode="tour"
            onClose={onClose}
            onNavigateView={onNavigateView}
            onCreateHabit={onCreateHabit}
            onCreateTask={onCreateTask}
          />
        </LanguageProvider>,
      );
    });

    expect(container.querySelector('[data-slot="onboarding-guide"]')).not.toBeNull();
    expect(container.textContent).toContain('欢迎使用 MyLifeOS');
    expect(onNavigateView).toHaveBeenCalledWith('planner');

    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs).toHaveLength(6);

    // Jump to step 5 (Read data) -> should navigate to profile and show interactive zones
    await act(async () => { tabs[4].click(); });
    expect(onNavigateView).toHaveBeenCalledWith('profile');
    expect(container.textContent).toContain('顶部 4 个 KPI');

    const zones = Array.from(container.querySelectorAll<HTMLButtonElement>('.ob-zone'));
    expect(zones).toHaveLength(5);
    await act(async () => { zones[1].click(); });
    expect(zones[1].getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('专注投入矩阵');

    // Step 6 -> triggers create habit / create task / complete
    await act(async () => { tabs[5].click(); });
    expect(container.textContent).toContain('数据归你自己');

    const habitBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('创建第一条习惯'));
    expect(habitBtn).toBeDefined();
    await act(async () => { habitBtn!.click(); });
    expect(onCreateHabit).toHaveBeenCalledTimes(1);

    const startBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('开始使用'));
    expect(startBtn).toBeDefined();
    await act(async () => { startBtn!.click(); });
    expect(onClose).toHaveBeenCalledWith('completed');
  });

  it('supports dedicated data-guide mode in English and passes axe', async () => {
    setStorageItem(KEYS.LANGUAGE, 'en');
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        <LanguageProvider>
          <OnboardingGuide open mode="data" onClose={onClose} />
        </LanguageProvider>,
      );
    });

    expect(container.textContent).toContain('How to read your data');
    expect(container.textContent).toContain('Measured vs. Estimated');

    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations.map((v) => v.id)).toEqual([]);

    const gotIt = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Got it');
    await act(async () => { gotIt!.click(); });
    expect(onClose).toHaveBeenCalledWith('completed');
  });

  it('auto-opens once in App on an empty library and can be skipped cleanly', async () => {
    await act(async () => {
      root.render(
        <LanguageProvider>
          <App />
        </LanguageProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });

    expect(container.querySelector('[data-slot="onboarding-guide"]')).not.toBeNull();
    const skipBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === '跳过指引');
    expect(skipBtn).toBeDefined();
    await act(async () => { skipBtn!.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });

    expect(container.querySelector('[data-slot="onboarding-guide"]')).toBeNull();
    expect(readOnboardingState().status).toBe('skipped');
  });

  it('replays from Settings and Profile guide trigger when already completed', async () => {
    writeOnboardingState('completed');
    await act(async () => {
      root.render(
        <LanguageProvider>
          <App />
        </LanguageProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });

    expect(container.querySelector('[data-slot="onboarding-guide"]')).toBeNull();

    // Open Settings view and click Quick tour
    const settingsNav = Array.from(container.querySelectorAll('nav button'))
      .find((el) => el.textContent?.trim() === '设置') as HTMLButtonElement;
    await act(async () => { settingsNav.click(); });
    await act(async () => { await Promise.resolve(); });

    const tourTrigger = container.querySelector<HTMLButtonElement>('[data-slot="onboarding-trigger"]');
    expect(tourTrigger).not.toBeNull();
    await act(async () => { tourTrigger!.click(); });
    expect(container.querySelector('[data-slot="onboarding-guide"]')).not.toBeNull();

    // Close and open Profile -> data guide trigger
    const closeBtn = container.querySelector<HTMLButtonElement>('[aria-label="关闭"]');
    await act(async () => { closeBtn!.click(); });

    const profileNav = Array.from(container.querySelectorAll('nav button'))
      .find((el) => el.textContent?.trim() === '画像') as HTMLButtonElement;
    await act(async () => { profileNav.click(); });
    await act(async () => { await Promise.resolve(); });

    const guideTrigger = container.querySelector<HTMLButtonElement>('[data-slot="data-guide-trigger"]');
    expect(guideTrigger).not.toBeNull();
    await act(async () => { guideTrigger!.click(); });
    expect(container.textContent).toContain('如何看懂画像数据');
  });
});
