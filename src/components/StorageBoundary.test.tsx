import type { Mock } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import StorageBoundary from './StorageBoundary';
import { LanguageProvider } from '../contexts/LanguageContext';
import type { StorageStatus } from '../main/storage-contract';
import * as platformFiles from '../services/platformFiles';
import { previewImportBackupJSON } from '../services/storage/backupService';

describe('desktop save state UI', () => {
  let root: Root;
  let container: HTMLDivElement;
  let statusListener: (status: StorageStatus) => void;
  let status: StorageStatus;
  let invoke: Mock;
  let durableLabel: string;
  const interact = vi.fn();
  const View = () => { const [value] = useState(durableLabel); return <><button>{value}</button><div role="button" tabIndex={0} draggable onClick={interact} onKeyDown={interact} onDragStart={interact}>Custom task</div></>; };
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    status = { state: 'saved', hasPending: false };
    durableLabel = 'Current durable task';
    invoke = vi.fn(async channel => {
      if (channel === 'storage-status') return status;
      if (channel === 'pomodoro-pending-state') return null;
      if (channel === 'storage-pending-snapshot') return {
        mylifeos_habits: '[]', mylifeos_daily_logs: '{}', mylifeos_goals: '[{"id":"pending","name":"Pending goal"}]', mylifeos_lang: 'en',
      };
      if (channel === 'storage-retry') {
        statusListener({ state: 'saved', hasPending: false }); return { ok: true };
      }
      throw new Error(channel);
    });
    window.electronAPI = {
      invoke, sendSync: vi.fn((_channel, payload) => payload.key === 'mylifeos_lang' ? 'en' : null),
      on: vi.fn((_channel, callback) => { statusListener = callback; return () => undefined; }),
    } as unknown as Window['electronAPI'];
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount()); container.remove(); delete window.electronAPI; vi.restoreAllMocks();
  });
  const render = async () => { await act(async () => root.render(<LanguageProvider><StorageBoundary><View /></StorageBoundary></LanguageProvider>)); };

  it('reloads durable UI after failure and allows retry without losing the pending snapshot', async () => {
    await render();
    durableLabel = 'Rolled back task';
    await act(async () => statusListener({ state: 'error', hasPending: true, error: 'disk full' }));
    expect(container.textContent).toContain('Rolled back task');
    expect(container.querySelector('fieldset')?.disabled).toBe(true);
    const custom = container.querySelector('[role=button]')!;
    act(() => {
      custom.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      custom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      custom.dispatchEvent(new Event('dragstart', { bubbles: true }));
    });
    expect(interact).not.toHaveBeenCalled();
    expect(container.querySelector('fieldset')?.hasAttribute('inert')).toBe(true);
    durableLabel = 'Retried task';
    await act(async () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Retry saving')!.click());
    expect(container.textContent).toContain('Retried task');
    expect(container.querySelector('fieldset')?.disabled).toBe(false);
  });

  it('exports the pending snapshot rather than the rolled-back data', async () => {
    vi.spyOn(platformFiles, 'saveJSONFile').mockResolvedValue('D:/test/backup.json');
    await render();
    await act(async () => statusListener({ state: 'error', hasPending: true }));
    await act(async () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Export pending data')!.click());
    const json = JSON.parse((platformFiles.saveJSONFile as Mock).mock.calls[0][0]);
    expect(json.goals[0].id).toBe('pending');
    expect(json.schemaVersion).toBe(8);
    expect(json.exportKind).toBe('fault-pending');
    expect(json.unsavedTimerState).toBeNull();
    expect(previewImportBackupJSON(JSON.stringify(json)).faultExport).toBe(true);
    expect(container.textContent).toContain('fault recovery export, not a regular full backup');
  });

  it('marks unresolved fault exports as diagnostic copies rather than complete backups', async () => {
    vi.spyOn(platformFiles, 'saveJSONFile').mockResolvedValue('D:/test/diagnostic-only.json');
    await render();
    await act(async () => statusListener({ state: 'error', hasPending: true }));
    const base = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (channel: string, payload?: unknown) => {
      if (channel === 'pomodoro-pending-state') {
        return { activeTimers: [{ timerId: 'unfinished' }], pendingRecoveries: [], pendingCompletions: [] };
      }
      return base(channel, payload);
    });
    await act(async () => {
      Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Export pending data')!.click();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const json = JSON.parse((platformFiles.saveJSONFile as Mock).mock.calls[0][0]);
    expect(json.exportKind).toBe('fault-pending');
    expect(json.unsavedTimerState.activeTimers).toHaveLength(1);
    expect(previewImportBackupJSON(JSON.stringify(json)).ok).toBe(false);
    expect(container.textContent).toContain('Diagnostic copy only');
    expect(container.textContent).not.toContain('Pending data exported');
  });

  it('round trips a Windows pending-only completion through the export control', async () => {
    const record = { id: 'F3-win', timerId: 't', taskId: null, taskDate: '2026-12-23', taskName: 'Study',
      plannedSeconds: 120, actualFocusSeconds: 1.5, startedAt: 1000, endedAt: 2500, result: 'completed', measurement: 'measured' };
    const save = vi.spyOn(platformFiles, 'saveJSONFile').mockResolvedValue('D:/test/backup.json');
    await render();
    await act(async () => statusListener({ state: 'error', hasPending: true }));
    invoke.mockResolvedValueOnce({ mylifeos_daily_logs: '{}', mylifeos_lang: 'en' })
      .mockResolvedValueOnce({ activeTimers: [], pendingRecoveries: [], pendingCompletions: [record] });
    await act(async () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Export pending data')!.click());
    const json = save.mock.calls[0][0];
    expect(JSON.parse(json).focusSessions).toEqual([]);
    delete window.electronAPI;
    localStorage.clear();
    const { importBackupJSON } = await import('../services/storage/backupService');
    const { getStorageItem, KEYS } = await import('../services/storage/localStorageStore');
    for (const recover of [true, false]) {
      expect((await importBackupJSON(json, recover)).pendingFocusIds).toEqual(['F3-win']);
      expect(JSON.parse(getStorageItem(KEYS.FOCUS_SESSIONS)!)).toEqual([record]);
    }
    localStorage.clear();
  });

  it('never mounts business UI over unreadable data', async () => {
    status = { state: 'recovery', hasPending: false };
    await render();
    expect(container.textContent).not.toContain('Current durable task');
    expect(container.textContent).toContain('writes are blocked');
    expect(container.querySelector('input[type=file]')).not.toBeNull();
  });
});
