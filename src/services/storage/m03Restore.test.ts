import { exportBackupJSON, importBackupJSON } from './backupService';
import { KEYS, getStorageItem, setStorageItem } from './localStorageStore';
import { createRecoveryPoint } from './recoveryPointService';
import { importDataJSON, restoreDataRecoveryPoint } from '../storage';

const validV4 = JSON.stringify({ schemaVersion: 4, timestamp: '2026-12-23T01:00:00.000Z', goals: [], habits: [], dailyLogs: {} });

const businessDigest = () => JSON.stringify({
  goals: getStorageItem(KEYS.GOALS),
  habits: getStorageItem(KEYS.HABITS),
  logs: getStorageItem(KEYS.DAILY_LOGS),
  sessions: getStorageItem(KEYS.FOCUS_SESSIONS),
  points: getStorageItem(KEYS.RECOVERY_POINTS),
});

describe('M03 restore failure and active-session guards', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.electronAPI;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete window.electronAPI;
    vi.restoreAllMocks();
  });

  it('leaves original data intact when browser recovery-point creation fails before import', async () => {
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'current', name: 'Current' }]));
    await setStorageItem(KEYS.HABITS, JSON.stringify([{ id: 'current-habit', name: 'Current Habit', priority: 'P1',
      dailyQuota: 1, defaultDurationMinutes: 25, effectiveType: 'permanent' }]));
    const before = businessDigest();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === KEYS.RECOVERY_POINTS) throw new Error('quota full while writing recovery point');
      return original.call(this, key, value);
    });
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('quota full');
    expect(businessDigest()).toBe(before);
    expect(getStorageItem(KEYS.RECOVERY_POINTS)).toBeNull();
    expect(localStorage.getItem('mylifeos_business_snapshot')).toBeNull();
  });

  it('leaves current data and old points intact when pre-restore recovery-point creation fails', async () => {
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'old-goal', name: 'Old Goal' }]));
    const oldPoint = createRecoveryPoint('auto-daily', { force: true })!;
    expect(oldPoint).not.toBeNull();
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'new-goal', name: 'New Goal' }]));
    const before = businessDigest();
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === KEYS.RECOVERY_POINTS) throw new Error('quota full while preserving current data');
      return original.call(this, key, value);
    });
    const result = await restoreDataRecoveryPoint(oldPoint.id);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('quota full');
    expect(businessDigest()).toBe(before);
    expect(getStorageItem(KEYS.GOALS)).toContain('new-goal');
    expect(localStorage.getItem('mylifeos_business_snapshot')).toBeNull();
  });

  it.each([
    ['active timer', { active: [{ timerId: 'running' }], recoveries: [], pending: null }, 'Finish the current session'],
    ['pending recovery', { active: [], recoveries: [{ recoveryId: 'r' }], pending: null }, 'Finish the current session'],
    ['pending completion', { active: [], recoveries: [], pending: { pendingCompletions: [{ id: 'p' }] } }, 'Finish the current session'],
    ['unreadable state', { active: null, recoveries: [], pending: null }, 'Cannot verify focus sessions'],
  ])('blocks desktop import on %s before creating a recovery point', async (_name, state, expected) => {
    const stored = new Map<string, string>([
      [KEYS.GOALS, JSON.stringify([{ id: 'keep', name: 'Keep' }])],
      [KEYS.HABITS, '[]'],
      [KEYS.DAILY_LOGS, '{}'],
    ]);
    const invoke = vi.fn(async (channel: string) => {
      if (channel === 'pomodoro-get-active-timers') return state.active;
      if (channel === 'pomodoro-get-pending-recoveries') return state.recoveries;
      if (channel === 'pomodoro-pending-state') return state.pending;
      throw new Error(`Unexpected invoke: ${channel}`);
    });
    const sendSync = vi.fn((channel: string, payload?: { key?: string; value?: string }) => {
      if (channel === 'storage-get-sync') return stored.get(payload!.key!) ?? null;
      if (channel === 'storage-set-sync') { stored.set(payload!.key!, payload!.value!); return { ok: true }; }
      return null;
    });
    window.electronAPI = { invoke, sendSync } as unknown as Window['electronAPI'];
    const before = JSON.stringify(Array.from(stored.entries()));
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(result.message).toContain(expected);
    expect(JSON.stringify(Array.from(stored.entries()))).toBe(before);
    expect(stored.has(KEYS.RECOVERY_POINTS)).toBe(false);
    expect(sendSync).not.toHaveBeenCalledWith('storage-set-sync', expect.anything());
    expect(invoke).not.toHaveBeenCalledWith('storage-commit', expect.anything());
    expect(invoke).not.toHaveBeenCalledWith('storage-flush', undefined);
  });

  it('allows a desktop import after verifying no active or pending sessions remain', async () => {
    const stored = new Map<string, string>([
      [KEYS.GOALS, JSON.stringify([{ id: 'keep', name: 'Keep' }])],
      [KEYS.HABITS, '[]'],
      [KEYS.DAILY_LOGS, '{}'],
    ]);
    const invoke = vi.fn(async (channel: string, payload?: unknown) => {
      if (channel === 'pomodoro-get-active-timers') return [];
      if (channel === 'pomodoro-get-pending-recoveries') return [];
      if (channel === 'pomodoro-pending-state') return null;
      if (channel === 'storage-flush') return { ok: true, state: 'saved', hasPending: false };
      if (channel === 'storage-commit') { return { ok: true }; }
      if (channel === 'storage-pending-snapshot') return Object.fromEntries(stored);
      throw new Error(`Unexpected invoke: ${channel} ${JSON.stringify(payload)}`);
    });
    const sendSync = vi.fn((channel: string, payload?: { key?: string; value?: string }) => {
      if (channel === 'storage-get-sync') return stored.get(payload!.key!) ?? null;
      if (channel === 'storage-set-sync') { stored.set(payload!.key!, payload!.value!); return { ok: true }; }
      return null;
    });
    window.electronAPI = { invoke, sendSync } as unknown as Window['electronAPI'];
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(true);
    expect(stored.get(KEYS.RECOVERY_POINTS)).toBeTruthy();
    expect(JSON.parse(stored.get(KEYS.RECOVERY_POINTS)!)[0].reason).toBe('pre-import');
    expect(invoke).toHaveBeenCalledWith('storage-commit', expect.objectContaining({
      entries: expect.objectContaining({ [KEYS.HABITS]: '[]', [KEYS.DAILY_LOGS]: '{}' }),
    }));
  });

  it('does not overwrite data when a desktop storage commit is rejected', async () => {
    const stored = new Map<string, string>([
      [KEYS.GOALS, JSON.stringify([{ id: 'keep', name: 'Keep' }])],
      [KEYS.HABITS, '[]'],
      [KEYS.DAILY_LOGS, '{}'],
    ]);
    const invoke = vi.fn(async (channel: string) => {
      if (channel === 'pomodoro-get-active-timers' || channel === 'pomodoro-get-pending-recoveries') return [];
      if (channel === 'pomodoro-pending-state') return null;
      if (channel === 'storage-flush') return { ok: true, state: 'saved', hasPending: false };
      if (channel === 'storage-commit') return { ok: false, error: 'Stop the current timer before restoring a backup.' };
      throw new Error(`Unexpected invoke: ${channel}`);
    });
    const sendSync = vi.fn((channel: string, payload?: { key?: string; value?: string }) => {
      if (channel === 'storage-get-sync') return stored.get(payload!.key!) ?? null;
      if (channel === 'storage-set-sync') { stored.set(payload!.key!, payload!.value!); return { ok: true }; }
      return null;
    });
    window.electronAPI = { invoke, sendSync } as unknown as Window['electronAPI'];
    const before = JSON.stringify(Array.from(stored.entries()).filter(([key]) => key !== KEYS.RECOVERY_POINTS));
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(Array.from(stored.entries()).filter(([key]) => key !== KEYS.RECOVERY_POINTS))).toBe(before);
  });

  it('previews without mutating storage and keeps recovery point creation separate from importBackupJSON', async () => {
    await setStorageItem(KEYS.GOALS, JSON.stringify([{ id: 'keep', name: 'Keep' }]));
    const before = businessDigest();
    const backup = exportBackupJSON([], {}, [{ id: 'next', name: 'Next' }]);
    expect((await importBackupJSON(backup)).ok).toBe(true);
    expect(getStorageItem(KEYS.GOALS)).toContain('next');
    expect(businessDigest()).not.toBe(before);
    expect(getStorageItem(KEYS.RECOVERY_POINTS)).toBeNull();
  });
});
