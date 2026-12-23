const native = vi.hoisted(() => ({
  flushNativeWrites: vi.fn(),
  refreshNativeTimers: vi.fn(),
  commitNativeEntries: vi.fn(),
  getNativeItem: vi.fn(),
  setNativeItem: vi.fn(),
}));
vi.mock('../platform', () => ({ isAndroid: () => true }));
vi.mock('../nativeRuntime', () => ({ ...native }));

import { KEYS, getStorageItem } from './localStorageStore';
import { createRecoveryPoint, getRecoveryPoints, restoreRecoveryPoint } from './recoveryPointService';
import { importDataJSON } from '../storage';

const validV4 = JSON.stringify({ schemaVersion: 4, timestamp: '2026-12-23T01:00:00.000Z', goals: [], habits: [], dailyLogs: {} });

describe('M03 Android restore guards and recovery-point failure', () => {
  let entries: Record<string, string>;
  let sessions: Array<{ state: string }>;
  let failure: string | null;
  let failNextRecoveryWrite: boolean;
  let refreshFailure: string | null;
  let commitCalls: number;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    entries = {
      [KEYS.GOALS]: JSON.stringify([{ id: 'keep', name: 'Keep' }]),
      [KEYS.HABITS]: '[]',
      [KEYS.DAILY_LOGS]: '{}',
    };
    sessions = [];
    failure = null;
    failNextRecoveryWrite = false;
    refreshFailure = null;
    commitCalls = 0;
    native.getNativeItem.mockImplementation((key: string) => entries[key] ?? null);
    native.setNativeItem.mockImplementation(async (key: string, value: string) => {
      // The runtime records asynchronous write failures; flush acknowledges or rejects them.
      if (failNextRecoveryWrite && key === KEYS.RECOVERY_POINTS) {
        failNextRecoveryWrite = false;
        failure = 'disk full';
        return;
      }
      entries[key] = value;
    });
    native.flushNativeWrites.mockImplementation(async () => {
      if (failure) throw new Error(failure);
    });
    native.refreshNativeTimers.mockImplementation(async () => {
      if (refreshFailure) throw new Error(refreshFailure);
      return sessions;
    });
    native.commitNativeEntries.mockImplementation(async (next: Record<string, string>) => {
      commitCalls += 1;
      entries = { ...entries, ...next };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['running', 'paused'])('blocks importDataJSON on %s session before writing a recovery point', async state => {
    sessions = [{ state }];
    const before = JSON.stringify(entries);
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Finish the current session');
    expect(JSON.stringify(entries)).toBe(before);
    expect(native.setNativeItem).not.toHaveBeenCalled();
    expect(commitCalls).toBe(0);
  });

  it('blocks importDataJSON when the session state cannot be read', async () => {
    refreshFailure = 'query failed';
    const before = JSON.stringify(entries);
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('query failed');
    expect(JSON.stringify(entries)).toBe(before);
    expect(native.setNativeItem).not.toHaveBeenCalled();
    expect(commitCalls).toBe(0);
  });

  it('keeps business data unchanged when Android pre-import recovery-point write fails', async () => {
    failNextRecoveryWrite = true;
    const before = JSON.stringify(entries);
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('disk full');
    expect(JSON.stringify(entries)).toBe(before);
    expect(entries[KEYS.RECOVERY_POINTS]).toBeUndefined();
    expect(commitCalls).toBe(0);
  });

  it('blocks restoreRecoveryPoint with an active session before saving a pre-restore point', async () => {
    const point = createRecoveryPoint('auto-daily', { force: true })!;
    expect(point).not.toBeNull();
    const entriesBefore = JSON.stringify(entries);
    const setCallsBefore = native.setNativeItem.mock.calls.length;
    sessions = [{ state: 'paused' }];
    const result = await restoreRecoveryPoint(point.id);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Finish the current session');
    expect(JSON.stringify(entries)).toBe(entriesBefore);
    expect(native.setNativeItem).toHaveBeenCalledTimes(setCallsBefore);
    expect(commitCalls).toBe(0);
  });

  it('keeps current data unchanged when pre-recovery-restore point write fails', async () => {
    const point = createRecoveryPoint('auto-daily', { force: true })!;
    failNextRecoveryWrite = true;
    const entriesBefore = JSON.stringify(entries);
    const result = await restoreRecoveryPoint(point.id);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('disk full');
    expect(JSON.stringify(entries)).toBe(entriesBefore);
    expect(commitCalls).toBe(0);
  });

  it('commits a recovery point then the complete snapshot when no session is active', async () => {
    const result = await importDataJSON(validV4);
    expect(result.ok).toBe(true);
    expect(commitCalls).toBe(1);
    expect(JSON.parse(entries[KEYS.RECOVERY_POINTS])[0].reason).toBe('pre-import');
    expect(entries[KEYS.GOALS]).toBe('[]');
    expect(getStorageItem(KEYS.GOALS)).toBe('[]');
    expect(getRecoveryPoints()).toHaveLength(1);
  });
});
