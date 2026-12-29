import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import * as storage from '../services/storage';
import ManualTaskModal from './ManualTaskModal';
import HabitConfig from './HabitConfig';

describe('task duration editing', () => {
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

  const change = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const submit = async () => {
    await act(async () => {
      const forms = Array.from(container.querySelectorAll('form'));
      forms[forms.length - 1]!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  const open = async (kind: 'manual' | 'habit', { openCreate = true } = {}) => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    const addHabit = vi.spyOn(storage, 'addHabit');
    await act(async () => root.render(
      <LanguageProvider>
        {kind === 'manual'
          ? <ManualTaskModal isOpen onClose={onClose} onCreate={onCreate} />
          : <HabitConfig isOpen onClose={onClose} onAdded={vi.fn()} />}
      </LanguageProvider>,
    ));
    if (kind === 'habit' && openCreate) {
      const createBtn = Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === '新增习惯') as HTMLButtonElement;
      await act(async () => { createBtn.click(); });
    }
    const getInputs = () => Array.from(container.querySelectorAll('.rare-duration-input')) as HTMLInputElement[];
    const getToggle = () => container.querySelector('.rare-duration-toggle') as HTMLButtonElement;
    const fillName = async (text: string) => {
      const nameInput = container.querySelector('input[type="text"]') as HTMLInputElement;
      await change(nameInput, text);
    };
    const edit = async () => { await act(async () => { getToggle().click(); }); };
    const savedValues = () => kind === 'manual'
      ? onCreate.mock.calls.map(([task]) => task.durationMinutes)
      : addHabit.mock.calls.map((args) => args[3]);
    return {
      get hours() { return getInputs()[0]; },
      get minutes() { return getInputs()[1]; },
      edit,
      fillName,
      savedValues,
      onClose,
      openCreate: async () => {
        const createBtn = Array.from(container.querySelectorAll('button'))
          .find((b) => b.textContent?.trim() === '新增习惯') as HTMLButtonElement;
        await act(async () => { createBtn.click(); });
      },
    };
  };

  describe.each(['manual', 'habit'] as const)('%s form', kind => {
    it('allows deleting the last digit, retyping, and saving the entered minutes', async () => {
      const form = await open(kind);
      await form.fillName('Duration regression');
      expect(form.minutes.value).toBe('25');
      expect(form.minutes.readOnly).toBe(true);
      await form.edit();
      await change(form.minutes, '2');
      await change(form.minutes, '');
      expect(form.minutes.value).toBe('');
      await change(form.minutes, '40');
      await submit();
      expect(form.savedValues()).toEqual([40]);
      if (kind === 'manual') expect(form.minutes.value).toBe('25');
    });

    it('does not save a blank or zero total while editing', async () => {
      const form = await open(kind);
      await form.fillName('Duration regression');
      await form.edit();
      for (const value of ['', '0']) {
        await change(form.minutes, value);
        await submit();
        expect(form.savedValues()).toEqual([]);
        expect(form.minutes.value).toBe(value);
      }
    });

    it('preserves the valid 1 and 180 minute boundaries', async () => {
      const form = await open(kind);
      await form.fillName('Duration regression');
      await form.edit();
      await change(form.minutes, '1');
      await submit();
      if (kind === 'habit') await form.openCreate();
      await form.fillName('Three hour boundary');
      await form.edit();
      await change(form.hours, '3');
      await submit();
      expect(form.savedValues()).toEqual([1, 180]);
    });

    it('saves hours plus minutes and clamps excess duration to the existing limit', async () => {
      const form = await open(kind);
      await form.fillName('Duration regression');
      await form.edit();
      await change(form.hours, '1'); await change(form.minutes, '30');
      await submit();
      if (kind === 'habit') await form.openCreate();
      await form.fillName('Clamped duration');
      await form.edit();
      await change(form.hours, '3'); await change(form.minutes, '45');
      expect(form.hours.value).toBe('3'); expect(form.minutes.value).toBe('');
      await form.edit();
      await submit();
      expect(form.savedValues()).toEqual([90, 180]);
    });

    it('Escape restores the previous total before a second Escape closes the dialog', async () => {
      const form = await open(kind);
      await form.fillName('Duration regression');
      await form.edit(); await change(form.hours, '1');
      await act(async () => { form.hours.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      expect(form.onClose).not.toHaveBeenCalled();
      expect(form.hours.value).toBe(''); expect(form.minutes.value).toBe('25');
      expect(document.activeElement).toBe(container.querySelector('.rare-duration-toggle'));
      await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
      if (kind === 'manual') {
        expect(form.onClose).toHaveBeenCalledTimes(1);
      } else {
        // First Escape closes the nested create dialog, leaving Manage Habits open until another Escape.
        expect(form.onClose).not.toHaveBeenCalled();
      }
    });
  });

  it('lets an existing habit duration be cleared and replaced without losing its identity', async () => {
    const habit = storage.addHabit('Existing habit', 'P2', 2, 45);
    const updateHabit = vi.spyOn(storage, 'updateHabit');
    const form = await open('habit', { openCreate: false });
    const editBtn = container.querySelector('button[title="编辑习惯"]') as HTMLButtonElement;
    await act(async () => { editBtn.click(); });
    expect(form.minutes.value).toBe('45');
    await form.edit();
    await change(form.minutes, '');
    expect(form.minutes.value).toBe('');
    await submit();
    expect(updateHabit).not.toHaveBeenCalled();
    expect(storage.getHabits()[0].defaultDurationMinutes).toBe(45);
    await change(form.minutes, '30');
    await submit();
    expect(updateHabit).toHaveBeenCalledWith(expect.objectContaining({ id: habit.id, defaultDurationMinutes: 30, priority: 'P2', dailyQuota: 2 }));
    expect(storage.getHabits()).toHaveLength(1);
    expect(storage.getHabits()[0].defaultDurationMinutes).toBe(30);
  });
});
