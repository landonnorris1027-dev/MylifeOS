import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import { DatePicker } from './date-picker';

describe('DatePicker', () => {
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
    vi.restoreAllMocks();
  });

  it('opens a themed calendar dialog, selects a day, clears, and respects min/max bounds', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(
        <LanguageProvider>
          <DatePicker value="2026-12-29" min="2026-12-10" max="2026-12-30" ariaLabel="开始日期" onChange={onChange} />
        </LanguageProvider>,
      );
    });

    const trigger = container.querySelector('[data-slot="date-picker"]') as HTMLButtonElement;
    expect(trigger.textContent).toContain('2026-12-29');
    expect(container.querySelector('input[type="date"]')).toBeNull();

    await act(async () => { trigger.click(); });
    expect(container.querySelector('[data-slot="date-picker-calendar"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="2026-12-09"]')?.hasAttribute('disabled')).toBe(true);
    expect(container.querySelector('[aria-label="2026-12-31"]')?.hasAttribute('disabled')).toBe(true);

    const day20 = container.querySelector('[aria-label="2026-12-20"]') as HTMLButtonElement;
    await act(async () => { day20.click(); });
    expect(onChange).toHaveBeenCalledWith('2026-12-20');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Clear button works when value is present and not required
    await act(async () => { trigger.click(); });
    const clearBtn = Array.from(container.querySelectorAll('.ui-calendar-action'))
      .find((b) => b.textContent === '清除') as HTMLButtonElement;
    await act(async () => { clearBtn.click(); });
    expect(onChange).toHaveBeenCalledWith('');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
