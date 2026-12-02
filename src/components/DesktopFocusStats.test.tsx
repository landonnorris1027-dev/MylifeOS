import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import DesktopFocusStats from './DesktopFocusStats';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, getStorageItem, setStorageItem } from '../services/storage/localStorageStore';
import { formatDateLocal } from '../services/storage';

describe('minute precision focus reports', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each(['zh', 'en'] as const)(
    'shows whole minutes in %s reports without changing measured seconds',
    async (language) => {
      setStorageItem(KEYS.LANGUAGE, language);
      const date = formatDateLocal(new Date());
      setStorageItem(
        KEYS.DAILY_LOGS,
        JSON.stringify({
          [date]: {
            date,
            tasks: [
              { id: 'report', name: 'Report task', priority: 'P1', status: 'scheduled', date, durationMinutes: 65 },
            ],
          },
        }),
      );
      const session = {
        id: 's',
        timerId: 't',
        taskId: 'report',
        taskDate: date,
        taskName: 'Report task',
        priority: 'P1',
        plannedSeconds: 3900,
        actualFocusSeconds: 3659.75,
        startedAt: 1000,
        endedAt: 3660750,
        result: 'stopped',
        measurement: 'measured',
      };
      const original = JSON.stringify([session]);
      setStorageItem(KEYS.FOCUS_SESSIONS, original);

      await act(async () => root.render(<LanguageProvider><DesktopFocusStats /></LanguageProvider>));
      expect(container.textContent).toContain(language === 'zh' ? '1小时 0分钟' : '1h 0m');
      expect(container.textContent).not.toMatch(/\d+(?:\.\d+)?(?:s|秒)/);

      const row = Array.from(container.querySelectorAll('tbody tr')).find((r) =>
        r.textContent?.startsWith(date),
      );
      expect(Array.from(row!.querySelectorAll('td')).map((cell) => cell.textContent)).toEqual(['65', '60', '0', '4']);
      expect(getStorageItem(KEYS.FOCUS_SESSIONS)).toBe(original);
    },
  );

  it('exposes the summary and the review rows with list/definition semantics', async () => {
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const date = formatDateLocal(new Date());
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({
        [date]: {
          date,
          tasks: [{ id: 'semantics', name: '语义任务', priority: 'P1', status: 'completed', date, durationMinutes: 25 }],
        },
      }),
    );
    setStorageItem(
      KEYS.FOCUS_SESSIONS,
      JSON.stringify([
        {
          id: 's1',
          timerId: 't1',
          taskId: 'semantics',
          taskDate: date,
          taskName: '语义任务',
          priority: 'P1',
          plannedSeconds: 1500,
          actualFocusSeconds: 1500,
          startedAt: 1000,
          endedAt: 1501000,
          result: 'completed',
          measurement: 'measured',
        },
      ]),
    );
    await act(async () => root.render(<LanguageProvider><DesktopFocusStats /></LanguageProvider>));

    const summary = container.querySelector('.profile-period-summary')!;
    expect(summary.tagName).toBe('DL');
    expect(Array.from(summary.querySelectorAll('dt')).map((node) => node.textContent)).toEqual([
      '实际计时总投入',
      '完成任务数',
      '历史时长（含估算）',
      '时段计划 / 实计',
    ]);

    const list = container.querySelector('.profile-review-list')!;
    expect(list.tagName).toBe('UL');
    expect(list.firstElementChild?.tagName).toBe('LI');
    expect(list.querySelector(':scope > li > details')).not.toBeNull();

    await act(async () => (list.querySelector('summary') as HTMLElement).click());
    const sessions = container.querySelector('.profile-session-list')!;
    expect(sessions.tagName).toBe('UL');
    expect(sessions.querySelectorAll(':scope > li')).toHaveLength(1);
  });

  it('keeps recurring task sessions attached to their own date when expanding a review', async () => {
    setStorageItem(KEYS.LANGUAGE, 'en');
    const today = formatDateLocal(new Date());
    const previous = new Date();
    previous.setDate(previous.getDate() - 1);
    const yesterday = formatDateLocal(previous);
    const task = (date: string) => ({
      id: 'recurring',
      name: `Task ${date}`,
      date,
      priority: 'none',
      status: 'completed',
      durationMinutes: 25,
      origin: 'manual',
    });
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({
        [today]: { date: today, tasks: [task(today)] },
        [yesterday]: { date: yesterday, tasks: [task(yesterday)] },
      }),
    );
    const session = (date: string, seconds: number) => ({
      id: date,
      timerId: date,
      taskId: 'recurring',
      taskDate: date,
      taskName: `Task ${date}`,
      priority: 'none',
      plannedSeconds: 1500,
      actualFocusSeconds: seconds,
      startedAt: 1000,
      endedAt: 501000,
      result: 'completed',
      measurement: 'measured',
    });
    setStorageItem(KEYS.FOCUS_SESSIONS, JSON.stringify([session(today, 300), session(yesterday, 60)]));

    await act(async () => root.render(<LanguageProvider><DesktopFocusStats /></LanguageProvider>));
    const reviews = Array.from(container.querySelectorAll('.profile-review-list details'));
    expect(reviews).toHaveLength(2);

    const current = reviews.find((review) => review.textContent!.includes(`Task ${today}`))!;
    await act(async () => (current.querySelector('summary') as HTMLElement).click());
    const sessions = current.querySelector('.profile-review-detail > div:last-child')!.textContent;
    expect(sessions).toContain('Completed · 0h 5m · Measured');
    expect(sessions).not.toContain('0h 1m');
  });

  it('supports 30d/60d switching, year-month jumping and pagination reset including empty months', async () => {
    setStorageItem(KEYS.LANGUAGE, 'en');
    const now = new Date();
    const date = formatDateLocal(now);
    setStorageItem(
      KEYS.DAILY_LOGS,
      JSON.stringify({
        [date]: {
          date,
          tasks: Array.from({ length: 27 }, (_, index) => ({
            id: `page-${index}`,
            name: `Review task ${index}`,
            date,
            priority: 'none',
            status: 'inbox',
            durationMinutes: 25,
            origin: 'manual',
          })),
        },
      }),
    );
    await act(async () => root.render(<LanguageProvider><DesktopFocusStats /></LanguageProvider>));

    expect(container.querySelectorAll('.focus-history-column')).toHaveLength(30);
    expect(container.querySelectorAll('.profile-review-list details')).toHaveLength(25);

    await act(async () =>
      (container.querySelector('.profile-pagination button:last-child') as HTMLButtonElement).click(),
    );
    expect(container.querySelectorAll('.profile-review-list details')).toHaveLength(2);
    expect(container.querySelector('.profile-pagination')?.textContent).toContain('2 / 2');

    // Switch to 60 days and verify pagination resets + dot matrix expands to 60 columns.
    await act(async () =>
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === '60 days')!.click(),
    );
    expect(container.querySelector('.profile-pagination')?.textContent).toContain('1 / 2');
    expect(container.querySelectorAll('.focus-history-column')).toHaveLength(60);

    // Jump to previous year + January -> dot matrix updates to that month and period review is empty.
    const yearSelect = container.querySelector('select[aria-label="Select year"]') as HTMLSelectElement;
    const prevYear = String(now.getFullYear() - 1);
    await act(async () => {
      yearSelect.value = prevYear;
      yearSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const janBtn = Array.from(container.querySelectorAll('.profile-month-btn')).find(
      (b) => b.textContent === 'Jan',
    ) as HTMLButtonElement;
    await act(async () => janBtn.click());

    expect(janBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.focus-matrix-range')?.textContent).toContain(`${prevYear}`);
    expect(container.querySelector('.profile-review')?.textContent).toContain('No task records in this period');
    expect(container.querySelectorAll('.profile-pagination button:disabled')).toHaveLength(2);
    expect(container.querySelectorAll('.focus-history-column')).toHaveLength(60);
  });
});
