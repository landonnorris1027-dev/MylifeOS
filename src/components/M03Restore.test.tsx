import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import HabitConfig from './HabitConfig';
import { LanguageProvider } from '../contexts/LanguageContext';
import { KEYS } from '../services/storage/localStorageStore';
import * as storage from '../services/storage';
import * as platformFiles from '../services/platformFiles';
import type { ImportDataResult } from '../services/storage/backupService';

const successfulImport: ImportDataResult = {
  ok: true,
  message: '',
  importedHabitCount: 1,
  importedGoalCount: 0,
  importedTaskCount: 1,
  importedSettingCount: 0,
  filteredGoalCount: 0,
  importedDayCount: 1,
  filteredHabitCount: 0,
  filteredTaskCount: 0,
  filteredDayCount: 0,
  filteredReasons: [],
  faultExport: false,
  migratedFromVersion: null,
  schemaVersion: 8,
};

const businessSnapshot = () => JSON.stringify(Object.fromEntries(
  Object.values(KEYS).map(key => [key, localStorage.getItem(key)]),
));

describe('M03 restore review UI: cancellation, blockers, warnings and fault export', () => {
  let container: HTMLDivElement;
  let root: Root;
  let fileContent: string;
  let previewSpy: ReturnType<typeof vi.spyOn>;
  let getAllSpy: ReturnType<typeof vi.spyOn>;
  let importSpy: ReturnType<typeof vi.spyOn>;
  let saveSpy: ReturnType<typeof vi.spyOn>;
  let restoreSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    delete window.electronAPI;
    localStorage.setItem(KEYS.LANGUAGE, 'zh');
    localStorage.setItem(KEYS.GOALS, JSON.stringify([{ id: 'current-goal', name: 'Current Goal' }]));
    localStorage.setItem(KEYS.HABITS, JSON.stringify([{
      id: 'current-habit', name: 'Current Habit', priority: 'P1', dailyQuota: 1,
      defaultDurationMinutes: 25, effectiveType: 'permanent',
    }]));
    localStorage.setItem(KEYS.DAILY_LOGS, JSON.stringify({
      '2026-12-23': { date: '2026-12-23', tasks: [{
        id: 'current-task', name: 'Current Task', priority: 'P1', status: 'inbox',
        date: '2026-12-23', durationMinutes: 25, habitId: 'current-habit', origin: 'habit',
      }] },
    }));
    fileContent = '{"schemaVersion":2}';
    vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
      Object.defineProperty(this, 'result', { configurable: true, value: fileContent });
      this.onload?.({ target: this } as ProgressEvent<FileReader>);
    });
    previewSpy = vi.spyOn(storage, 'previewImportDataJSON').mockReturnValue(successfulImport);
    getAllSpy = vi.spyOn(storage, 'getAllDataJSON').mockReturnValue('{"current":true}');
    importSpy = vi.spyOn(storage, 'importDataJSON').mockResolvedValue(successfulImport);
    saveSpy = vi.spyOn(platformFiles, 'saveJSONFile').mockResolvedValue('D:/Backups/pre.json');
    restoreSpy = vi.spyOn(storage, 'restoreDataRecoveryPoint').mockResolvedValue(successfulImport);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    delete window.electronAPI;
    vi.restoreAllMocks();
  });

  const renderSettings = async () => {
    await act(async () => {
      root.render(
        <LanguageProvider>
          <HabitConfig isOpen section="settings" onClose={vi.fn()} onAdded={vi.fn()} />
        </LanguageProvider>,
      );
    });
  };
  const dispatchFile = async (name: string | null) => {
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const files = name ? [new File([fileContent], name, { type: 'application/json' })] : [];
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  };
  const activeAlertDialogs = () => Array.from(container.querySelectorAll('[role="alertdialog"]'))
    .filter(element => !element.closest('[inert]') && !element.closest('[data-motion-state="closed"]'));
  const confirmDialog = () => activeAlertDialogs()
    .find(element => element.querySelector('[data-modal-cancel]')) as HTMLElement | undefined;
  const alertDialog = () => activeAlertDialogs()
    .find(element => !element.querySelector('[data-modal-cancel]')) as HTMLElement | undefined;
  const clickConfirm = async () => {
    const dialog = confirmDialog();
    expect(dialog).toBeDefined();
    const button = Array.from(dialog!.querySelectorAll('button')).find(item => item.textContent?.trim() === '确认') as HTMLButtonElement;
    expect(button).toBeDefined();
    await act(async () => {
      button.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  };

  it('does nothing when file selection is cancelled', async () => {
    await renderSettings();
    const before = businessSnapshot();
    await dispatchFile(null);
    expect(previewSpy).not.toHaveBeenCalled();
    expect(confirmDialog()).toBeUndefined();
    expect(alertDialog()).toBeUndefined();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
  });

  it('shows filtered counts and reasons before confirmation and cancels with zero overwrite', async () => {
    previewSpy.mockReturnValue({
      ...successfulImport,
      filteredGoalCount: 1,
      filteredTaskCount: 2,
      filteredReasons: [
        { entity: 'goal', reason: 'duplicate-id', count: 1 },
        { entity: 'task', reason: 'invalid-date', count: 2 },
      ],
    } as unknown as ImportDataResult);
    await renderSettings();
    const before = businessSnapshot();
    await dispatchFile('filtered.json');
    const dialog = confirmDialog();
    expect(dialog).toBeDefined();
    expect(dialog!.textContent).toContain('恢复预览：');
    expect(dialog!.textContent).toContain('已过滤 0 条无效习惯和 2 条无效任务');
    expect(dialog!.textContent).toContain('过滤明细：');
    expect(dialog!.textContent).toContain('目标: 重复 ID x1');
    expect(dialog!.textContent).toContain('任务: 日期无效 x2');
    const cancel = dialog!.querySelector('[data-modal-cancel]') as HTMLButtonElement;
    expect(cancel.textContent).toBe('取消');
    await act(async () => { cancel.click(); await Promise.resolve(); });
    expect(confirmDialog()).toBeUndefined();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
  });

  it('stops without overwriting when the pre-restore backup is cancelled or fails', async () => {
    saveSpy.mockResolvedValueOnce(null);
    await renderSettings();
    const before = businessSnapshot();
    await dispatchFile('backup.json');
    await clickConfirm();
    expect(saveSpy).toHaveBeenCalledWith('{"current":true}', expect.stringMatching(/^mylifeos_pre_restore_/));
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
    expect(container.textContent).toContain('未能创建当前数据备份，已停止恢复。');

    act(() => root.unmount());
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    saveSpy.mockRejectedValueOnce(new Error('disk full'));
    await renderSettings();
    await dispatchFile('backup.json');
    await clickConfirm();
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
    expect(container.textContent).toContain('未能创建当前数据备份，已停止恢复。');
  });

  it('blocks import before confirmation when an active session exists', async () => {
    window.electronAPI = {
      invoke: vi.fn(async (channel: string) => {
        if (channel === 'pomodoro-get-active-timers') return [{ timerId: 'active' }];
        if (channel === 'pomodoro-get-pending-recoveries') return [];
        if (channel === 'pomodoro-pending-state') return null;
        throw new Error(`Unexpected invoke: ${channel}`);
      }),
    } as unknown as Window['electronAPI'];
    await renderSettings();
    const before = businessSnapshot();
    await dispatchFile('active.json');
    expect(previewSpy).toHaveBeenCalledTimes(1);
    expect(confirmDialog()).toBeUndefined();
    expect(alertDialog()?.textContent || '').toContain('请先结束当前专注或休息，再导入或恢复');
    expect(saveSpy).not.toHaveBeenCalled();
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
  });

  it('rechecks active sessions before the pre-restore backup at confirmation time', async () => {
    await renderSettings();
    const before = businessSnapshot();
    await dispatchFile('backup.json');
    expect(confirmDialog()).toBeDefined();
    window.electronAPI = {
      invoke: vi.fn(async (channel: string) => {
        if (channel === 'pomodoro-get-active-timers') return [{ timerId: 'started-later' }];
        if (channel === 'pomodoro-get-pending-recoveries') return [];
        if (channel === 'pomodoro-pending-state') return null;
        throw new Error(`Unexpected invoke: ${channel}`);
      }),
    } as unknown as Window['electronAPI'];
    await clickConfirm();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(importSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
    expect(container.textContent).toContain('请先结束当前专注或休息，再导入或恢复');
  });

  it('stops recovery-point restore when the pre-restore external backup is cancelled', async () => {
    const point = {
      id: 'auto-daily_test', createdAt: '2026-12-23T01:00:00.000Z', reason: 'auto-daily',
      habitCount: 1, dayCount: 1, backupJson: '{"schemaVersion":8}',
    };
    localStorage.setItem(KEYS.RECOVERY_POINTS, JSON.stringify([point]));
    saveSpy.mockResolvedValueOnce(null);
    await renderSettings();
    const before = businessSnapshot();
    const restoreButton = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.trim() === '恢复') as HTMLButtonElement;
    expect(restoreButton).toBeDefined();
    await act(async () => { restoreButton.click(); });
    expect(confirmDialog()?.textContent).toContain('要恢复');
    await clickConfirm();
    expect(getAllSpy).toHaveBeenCalled();
    expect(saveSpy).toHaveBeenCalledWith('{"current":true}', expect.stringMatching(/^mylifeos_pre_restore_/));
    expect(restoreSpy).not.toHaveBeenCalled();
    expect(businessSnapshot()).toBe(before);
    expect(container.textContent).toContain('未能创建当前数据备份，已停止恢复。');
  });

  it('saves full v8 first, warns with exact losses including none to P3, and writes distinct compatible filenames', async () => {
    getAllSpy.mockRestore();
    localStorage.setItem(KEYS.GOALS, JSON.stringify([{ id: 'goal-1', name: '目标' }]));
    localStorage.setItem(KEYS.HABITS, JSON.stringify([{
      id: 'habit-1', goalId: 'goal-1', name: '数学', priority: 'P1', dailyQuota: 1,
      defaultDurationMinutes: 25, effectiveType: 'permanent', weekdays: [1, 3, 5],
    }]));
    localStorage.setItem(KEYS.DAILY_LOGS, JSON.stringify({
      '2026-12-23': { date: '2026-12-23', tasks: [{
        id: 'manual-1', origin: 'manual', name: '打印', priority: 'none', status: 'completed',
        date: '2026-12-23', durationMinutes: 25, actualFocusMinutes: 20, historicalFocusMinutes: 18,
        startTime: '09:07', note: '笔记', review: '复盘',
      }] },
    }));
    localStorage.setItem(KEYS.FOCUS_SESSIONS, JSON.stringify([{
      id: 's', timerId: 't', taskId: null, taskDate: '2026-12-23', taskName: 'Deleted', plannedSeconds: 120,
      actualFocusSeconds: 1.5, startedAt: 1000, endedAt: 2500, result: 'stopped', measurement: 'measured',
    }]));
    localStorage.setItem(KEYS.FOCUS_SETTINGS, JSON.stringify({
      soundEnabled: false, notificationsEnabled: true, breakDurationMinutes: 10, vibrationEnabled: false,
    }));
    localStorage.setItem(KEYS.PLANNER_SETTINGS, JSON.stringify({ timelineMode: 'fullDay', intervalMinutes: 30 }));
    await renderSettings();
    expect(container.textContent).toContain('完整 v8 备份包含会话、排期精度、撤销保留的历史时长、可选专注默认模式与手动任务无优先级');

    saveSpy.mockResolvedValueOnce('D:/Backups/full-v8-for-v6.json').mockResolvedValueOnce('D:/Backups/v6.json');
    const v6Button = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.3')) as HTMLButtonElement;
    expect(v6Button).toBeDefined();
    await act(async () => { v6Button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    const fullBeforeV6 = JSON.parse(saveSpy.mock.calls[0][0] as string);
    expect(saveSpy.mock.calls[0][1]).toMatch(/^mylifeos_backup_\d{4}-\d{2}-\d{2}_v8\.json$/);
    expect(fullBeforeV6.schemaVersion).toBe(8);
    expect(confirmDialog()?.textContent).toContain('D:/Backups/full-v8-for-v6.json');
    expect(confirmDialog()?.textContent).toContain('不携带会话记录、排期精度、撤销保留的历史时长、专注默认模式及振动设置，且手动任务无优先级会映射为 P3');
    await clickConfirm();
    expect(saveSpy).toHaveBeenCalledTimes(2);
    const v6 = JSON.parse(saveSpy.mock.calls[1][0] as string);
    expect(saveSpy.mock.calls[1][1]).toMatch(/^mylifeos_backup_\d{4}-\d{2}-\d{2}_v6_desktop\.json$/);
    expect(v6.schemaVersion).toBe(6);
    expect(v6).not.toHaveProperty('focusSessions');
    expect(v6.settings.planner).not.toHaveProperty('intervalMinutes');
    expect(v6.settings.focus).not.toHaveProperty('vibrationEnabled');
    expect(v6.dailyLogs['2026-12-23'].tasks[0]).not.toHaveProperty('historicalFocusMinutes');
    expect(v6.dailyLogs['2026-12-23'].tasks[0].priority).toBe('P3');

    saveSpy.mockResolvedValueOnce('D:/Backups/full-v8-for-v7.json').mockResolvedValueOnce('D:/Backups/v7.json');
    const v7Button = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.4')) as HTMLButtonElement;
    await act(async () => { v7Button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(3);
    expect(saveSpy.mock.calls[2][1]).toMatch(/^mylifeos_backup_\d{4}-\d{2}-\d{2}_v8\.json$/);
    expect(JSON.parse(saveSpy.mock.calls[2][0] as string).schemaVersion).toBe(8);
    const warning = confirmDialog()?.textContent || '';
    expect(warning).toContain('D:/Backups/full-v8-for-v7.json');
    expect(warning).toContain('不携带会话记录、排期精度、撤销保留的历史时长及专注默认模式，且手动任务无优先级会映射为 P3');
    expect(warning).not.toContain('振动');
    await clickConfirm();
    expect(saveSpy).toHaveBeenCalledTimes(4);
    const v7 = JSON.parse(saveSpy.mock.calls[3][0] as string);
    expect(saveSpy.mock.calls[3][1]).toMatch(/^mylifeos_backup_\d{4}-\d{2}-\d{2}_v7_android\.json$/);
    expect(v7.schemaVersion).toBe(7);
    expect(v7).not.toHaveProperty('focusSessions');
    expect(v7.settings.planner).not.toHaveProperty('intervalMinutes');
    expect(v7.settings.focus.vibrationEnabled).toBe(false);
    expect(v7.dailyLogs['2026-12-23'].tasks[0]).not.toHaveProperty('historicalFocusMinutes');
    expect(v7.dailyLogs['2026-12-23'].tasks[0].priority).toBe('P3');
  });

  it('stops compatible export when full v8 backup is canceled, fails, or warning is declined', async () => {
    getAllSpy.mockRestore();
    await renderSettings();
    const v6Button = () => Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.3')) as HTMLButtonElement;

    saveSpy.mockResolvedValueOnce(null);
    await act(async () => { v6Button().click(); await Promise.resolve(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(confirmDialog()).toBeUndefined();
    expect(alertDialog()?.textContent).toContain('已取消或未完成完整 v8 备份，已停止导出兼容备份。');

    saveSpy.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => { v6Button().click(); await Promise.resolve(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(confirmDialog()).toBeUndefined();
    expect(alertDialog()?.textContent).toContain('disk full');

    saveSpy.mockResolvedValueOnce('D:/Backups/full-only.json');
    const v7Button = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.4')) as HTMLButtonElement;
    await act(async () => { v7Button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(3);
    const dialog = confirmDialog();
    expect(dialog?.textContent).toContain('D:/Backups/full-only.json');
    const cancel = dialog!.querySelector('[data-modal-cancel]') as HTMLButtonElement;
    await act(async () => { cancel.click(); await Promise.resolve(); });
    expect(saveSpy).toHaveBeenCalledTimes(3);
    expect(confirmDialog()).toBeUndefined();
  });

  it('shows exact compatible loss warnings in English including none to P3', async () => {
    getAllSpy.mockRestore();
    localStorage.setItem(KEYS.LANGUAGE, 'en');
    await renderSettings();
    saveSpy.mockResolvedValueOnce('D:/Backups/full-en.json');
    const v6Button = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.3')) as HTMLButtonElement;
    await act(async () => { v6Button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(confirmDialog()?.textContent).toContain('maps manual task priority none to P3');
    expect(confirmDialog()?.textContent).toContain('vibration preferences');
    const cancel = confirmDialog()!.querySelector('[data-modal-cancel]') as HTMLButtonElement;
    await act(async () => { cancel.click(); await Promise.resolve(); });

    saveSpy.mockResolvedValueOnce('D:/Backups/full-en-v7.json');
    const v7Button = Array.from(container.querySelectorAll('button')).find(button => button.textContent?.includes('0.1.4')) as HTMLButtonElement;
    await act(async () => { v7Button.click(); await Promise.resolve(); await Promise.resolve(); });
    expect(confirmDialog()?.textContent).toContain('maps manual task priority none to P3');
    expect(confirmDialog()?.textContent).not.toContain('vibration');
  });
});
