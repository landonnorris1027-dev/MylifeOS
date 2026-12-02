import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import FocusCharts from './FocusCharts';
import { FocusReport } from '../services/focusReports';

describe('30-minute colored focus dot matrix', () => {
  let container: HTMLDivElement, root: Root;
  const report: FocusReport = {
    from: '2026-09-08',
    to: '2026-10-07',
    tasks: [],
    sessions: [],
    measuredSeconds: 1800,
    historicalSeconds: 7200,
    goalSeconds: {},
    prioritySeconds: { P1: 0, P2: 0, P3: 0, none: 0 },
    days: [
      {
        date: '2026-10-05',
        plannedSeconds: 1800,
        measuredSeconds: 1800,
        historicalSeconds: 6000,
        deviationSeconds: 0,
      },
      {
        date: '2026-10-06',
        plannedSeconds: 3600,
        measuredSeconds: 0,
        historicalSeconds: 1200,
        deviationSeconds: -3600,
      },
    ],
  };

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([true, false])(
    'renders 30-day dot matrix with 30m blocks, uncompleted plan cells, keyboard navigation and 60d switch (zh=%s)',
    async (zh) => {
      const change = vi.fn();
      await act(async () =>
        root.render(
          <FocusCharts
            report={report}
            anchor="2026-10-07"
            period="30d"
            onPeriodChange={change}
            zh={zh}
          />,
        ),
      );
      const buttons = Array.from(
        container.querySelectorAll<HTMLButtonElement>('.focus-history-column'),
      );
      expect(buttons).toHaveLength(30);

      const first = buttons.find((button) =>
        button.getAttribute('aria-label')!.startsWith('2026-10-05'),
      )!;
      const second = buttons.find((button) =>
        button.getAttribute('aria-label')!.startsWith('2026-10-06'),
      )!;

      // 1800s measured = 1 block of 30m (unassigned because no typed session); 3600s planned only = 2 planned blocks.
      expect(first.querySelectorAll('.cell-unassigned')).toHaveLength(1);
      expect(first.querySelectorAll('.cell-planned')).toHaveLength(0);
      expect(second.querySelectorAll('.cell-planned')).toHaveLength(2);
      expect(buttons[29].querySelectorAll('.cell-bg')).toHaveLength(20);

      expect(first.getAttribute('aria-label')).toContain(
        zh ? '历史 100 分钟' : 'Historical 100 min',
      );
      expect(container.querySelector('.focus-history-total strong')?.textContent).toBe(
        zh ? '30分钟' : '30m',
      );

      await act(async () => first.focus());
      expect(first.getAttribute('aria-pressed')).toBe('true');

      await act(async () =>
        first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })),
      );
      expect(document.activeElement).toBe(second);
      expect(container.querySelector('[aria-live]')?.textContent).toContain('2026-10-06');
      expect(container.querySelector('.focus-history-tooltip')?.textContent).toContain(
        zh ? '未完成计划60 分钟' : 'Uncompleted plan60 min',
      );

      await act(async () =>
        second.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })),
      );
      expect(document.activeElement).toBe(buttons[29]);

      await act(async () =>
        buttons[29].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      );
      expect(container.querySelector('.focus-history-tooltip')).toBeNull();

      await act(async () =>
        Array.from(container.querySelectorAll('button'))
          .find((button) => button.textContent === (zh ? '近 60 日' : '60 days'))!
          .click(),
      );
      expect(change).toHaveBeenCalledWith('60d');
      expect(container.querySelectorAll('tbody tr')).toHaveLength(30);
    },
  );

  it('shows individual task execution time ranges in the tooltip on focus/hover', async () => {
    const start = new Date(2026, 9, 5, 9, 0, 0).getTime();
    const end = new Date(2026, 9, 5, 9, 30, 0).getTime();
    const richReport: FocusReport = {
      ...report,
      tasks: [
        {
          id: 'task-1',
          date: '2026-10-05',
          name: '数学真题精练',
          priority: 'P1',
          status: 'completed',
          durationMinutes: 30,
          origin: 'habit',
          habitId: 'h-1',
        },
      ],
      sessions: [
        {
          id: 'sess-1',
          timerId: 'timer-1',
          taskId: 'task-1',
          taskDate: '2026-10-05',
          taskName: '数学真题精练',
          priority: 'P1',
          plannedSeconds: 1800,
          actualFocusSeconds: 1800,
          startedAt: start,
          endedAt: end,
          result: 'completed',
          measurement: 'measured',
        },
      ],
    };
    await act(async () =>
      root.render(
        <FocusCharts
          report={richReport}
          anchor="2026-10-07"
          period="60d"
          onPeriodChange={vi.fn()}
          zh
        />,
      ),
    );
    expect(container.querySelectorAll('.focus-history-column')).toHaveLength(60);

    const col = Array.from(container.querySelectorAll<HTMLButtonElement>('.focus-history-column')).find(
      (button) => button.getAttribute('aria-label')!.startsWith('2026-10-05'),
    )!;
    expect(col.querySelectorAll('.cell-P1')).toHaveLength(1);
    await act(async () => col.focus());
    const tooltip = container.querySelector('.focus-history-tooltip')!;
    expect(tooltip.textContent).toContain('09:00–09:30');
    expect(tooltip.textContent).toContain('数学真题精练');
  });
});
