import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS, setStorageItem } from '../services/storage/localStorageStore';
import ManualTaskModal from './ManualTaskModal';
import TaskCard from './TaskCard';
import PrioritySelector from './PrioritySelector';
describe('manual task no-priority presentation', () => {
  let container: HTMLDivElement; let root: Root;
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); container=document.createElement('div'); document.body.appendChild(container); root=createRoot(container);
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  it.each(['zh','en'] as const)('removes manual priority controls and labels the temporary-task icon in %s', async language => {
    setStorageItem(KEYS.LANGUAGE,language);
    await act(async () => root.render(<LanguageProvider><ManualTaskModal isOpen onClose={vi.fn()} onCreate={vi.fn()}/></LanguageProvider>));
    expect(container.querySelector('[role="radiogroup"]')).toBeNull();
    expect(container.textContent).not.toContain('P1');
    await act(async () => root.render(<LanguageProvider><TaskCard task={{id:'manual',name:'Manual',priority:'none',origin:'manual',date:'2026-04-22',durationMinutes:25,status:'inbox'}} onClick={vi.fn()}/></LanguageProvider>));
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(language==='zh'?'无优先级':'No priority');
    expect(container.textContent).not.toMatch(/P[123]/);
  });
  it('keeps the three habit priority choices', async () => {
    await act(async () => root.render(<LanguageProvider><PrioritySelector value="P1" onChange={vi.fn()}/></LanguageProvider>));
    expect(container.querySelectorAll('[role="radio"]')).toHaveLength(3);
  });

  const setInputValue = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const submit = async () => {
    await act(async () => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };

  it('shows an inline name error on invalid submit, keeps the draft and focuses the field', async () => {
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const onCreate = vi.fn();
    await act(async () => root.render(<LanguageProvider><ManualTaskModal isOpen onClose={vi.fn()} onCreate={onCreate}/></LanguageProvider>));
    const nameInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    await setInputValue(nameInput, '   ');
    await submit();

    const error = container.querySelector('[data-slot="field-error"]');
    expect(error?.textContent).toBe('请输入任务名称');
    expect(onCreate).not.toHaveBeenCalled();
    expect(nameInput.getAttribute('aria-invalid')).toBe('true');
    const describedBy = nameInput.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)?.textContent).toBe('请输入任务名称');
    expect(document.activeElement).toBe(nameInput);
    expect(nameInput.value).toBe('   ');

    await setInputValue(nameInput, '整理会议纪要');
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
    await submit();
    expect(onCreate).toHaveBeenCalledWith({
      name: '整理会议纪要',
      durationMinutes: 25,
      goalName: undefined,
      note: undefined,
    });
  });

  it('keeps the duration draft and reports an inline error when the duration is cleared', async () => {
    setStorageItem(KEYS.LANGUAGE, 'zh');
    const onCreate = vi.fn();
    await act(async () => root.render(<LanguageProvider><ManualTaskModal isOpen onClose={vi.fn()} onCreate={onCreate}/></LanguageProvider>));
    const nameInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    await setInputValue(nameInput, '写周报');
    const toggle = container.querySelector('.rare-duration-toggle') as HTMLButtonElement;
    await act(async () => { toggle.click(); });
    const minutes = Array.from(container.querySelectorAll('.rare-duration-input'))[1] as HTMLInputElement;
    await setInputValue(minutes, '');
    await submit();

    const error = container.querySelector('[data-slot="field-error"]');
    expect(error?.textContent).toBe('请输入 1–180 之间的整数分钟');
    expect(onCreate).not.toHaveBeenCalled();
    expect(nameInput.value).toBe('写周报');
    expect(minutes.value).toBe('');
    expect(document.activeElement).toBe(toggle);

    await setInputValue(minutes, '30');
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
    await submit();
    expect(onCreate).toHaveBeenCalledWith({
      name: '写周报',
      durationMinutes: 30,
      goalName: undefined,
      note: undefined,
    });
  });

  it('cancels without creating and clears an existing inline error', async () => {
    setStorageItem(KEYS.LANGUAGE, 'en');
    const onCreate = vi.fn();
    const onClose = vi.fn();
    await act(async () => root.render(<LanguageProvider><ManualTaskModal isOpen onClose={onClose} onCreate={onCreate}/></LanguageProvider>));
    await submit();
    expect(container.querySelector('[data-slot="field-error"]')?.textContent).toBe('Task name is required');

    const cancel = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Cancel')!;
    await act(async () => { cancel.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();
    expect(container.querySelector('[data-slot="field-error"]')).toBeNull();
  });
});
