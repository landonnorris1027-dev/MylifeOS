import fs from 'fs';
import { randomUUID } from 'crypto';
import { AppDataStore } from './app-data-store';
import { readJsonWithBackup, writeTextAtomically, archiveCorruptFile } from './durable-file';
import { isPersistedTimerState } from './persisted-state-validation';
import { normalizePersistedTimerForRestore } from './electron-timer-restore';
import { FocusSession, sameFocusSession, FOCUS_SESSIONS_KEY, validateFocusSessions, isSessionId, isSessionTimestamp, isTaskDate } from './focus-session';
import type { PomodoroTimerData, PomodoroRecoveryData, PomodoroRecoveryAction } from './types';
import type { StorageStatus } from './storage-contract';

export interface FocusTimer extends PomodoroTimerData {
  sessionId: string;
  goalId?: string;
  startedAt: number;
  remaining: number;
  endTime: number;
  isActive: boolean;
  isFinished: boolean;
  completionPersisted?: boolean;
  actualFocusSeconds?: number;
  measurement?: 'measured' | 'estimated';
  lastObservedAt?: number;
  stopped?: boolean;
  taskMissing?: boolean;
  elapsed: number;
}
interface FocusState {
  activeTimers: FocusTimer[];
  pendingRecoveries: PomodoroRecoveryData[];
  pendingCompletions: FocusSession[];
  completedChoices: FocusTimer[];
}
interface Options {
  filePath: string;
  store: AppDataStore;
  now?: () => number;
  onChange?: () => void;
  onUpdate?: (timer: FocusTimer) => void;
}
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const localDate = (timestamp: number) => {
  const d = new Date(timestamp);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
/** Missing metadata is supported for legacy files; supplied metadata must be usable. */
function isTimerMetadata(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const t = value as Record<string, unknown>;
  const optional = (key: string, validate: (v: unknown) => boolean, nullable = false) =>
    t[key] === undefined || nullable && t[key] === null || validate(t[key]);
  const seconds = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 86400;
  return optional('sessionId', isSessionId) && optional('timerId', isSessionId)
    && ['startedAt', 'endTime', 'expiredAt', 'lastObservedAt'].every(key => optional(key, isSessionTimestamp))
    && optional('measurement', v => v === 'measured' || v === 'estimated')
    && ['duration', 'originalDuration'].every(key => optional(key, seconds))
    && optional('remaining', v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 86400000)
    && ['taskId', 'taskHabitId'].every(key => optional(key, isSessionId, true))
    && optional('goalId', isSessionId)
    && optional('taskDate', isTaskDate, true)
    && optional('taskName', v => typeof v === 'string' && v.length <= 2000, true)
    && optional('taskPriority', v => ['P1', 'P2', 'P3', 'none'].includes(String(v)), true)
    && optional('taskDurationMinutes', v => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 1440, true)
    && optional('breakDurationSeconds', seconds, true)
    && ['isActive', 'isFinished', 'isFocusMode', 'notificationsEnabled', 'soundEnabled', 'vibrationEnabled', 'completionPersisted', 'stopped', 'taskMissing']
      .every(key => optional(key, v => typeof v === 'boolean'))
    && optional('actualFocusSeconds', v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number(t.duration))
    && optional('notificationMessages', v => !!v && typeof v === 'object' && !Array.isArray(v)
      && Object.values(v).every(message => typeof message === 'string' && message.length <= 2000), true);
}
export function isFocusState(value: unknown): boolean {
  if (!isPersistedTimerState(value)) return false;
  if (Array.isArray(value)) return value.every(isTimerMetadata);
  const state = value as Partial<FocusState>;
  try {
    if (!state.activeTimers?.every(isTimerMetadata)
      || (state.pendingRecoveries !== undefined && !state.pendingRecoveries.every(isTimerMetadata))) return false;
    if (state.pendingCompletions !== undefined) validateFocusSessions(state.pendingCompletions);
    return state.completedChoices === undefined || (Array.isArray(state.completedChoices)
      && state.completedChoices.every(t => isTimerMetadata(t) && t.completionPersisted === true
        && isSessionId(t.sessionId) && isSessionTimestamp(t.startedAt) && isTaskDate(t.taskDate)));
  } catch { return false; }
}

const FORWARD_JUMP_TOLERANCE_MS = 60_000;
const OBSERVATION_PERSIST_INTERVAL_MS = 5_000;

/** Owns acknowledged timer transitions and the replayable completion outbox. */
export class DurableFocusRuntime {
  private state: FocusState = { activeTimers: [], pendingRecoveries: [], pendingCompletions: [], completedChoices: [] };
  private candidate: FocusState | null = null;
  private error: string | undefined;
  private recovery = false;
  private readonly now: () => number;
  private readonly highWater = new Map<string, number>();
  private readonly clockSkewed = new Set<string>();
  constructor(private readonly options: Options) {
    this.now = options.now || Date.now;
    const result = readJsonWithBackup(options.filePath, fs, isFocusState);
    if (!result) {
      this.recovery = fs.existsSync(options.filePath) || fs.existsSync(options.filePath + '.bak');
      if (this.recovery) this.error = 'Timer state and backup are unreadable; preserve or restore timer state before continuing.';
      return;
    }
    if (result.recoveredFromBackup && fs.existsSync(options.filePath)) {
      try { archiveCorruptFile(options.filePath); }
      catch (error) {
        this.recovery = true;
        this.error = error instanceof Error ? error.message : 'Unable to archive damaged timer state';
        return;
      }
    }
    const raw: Partial<FocusState> = Array.isArray(result.value) ? { activeTimers: result.value } : result.value as Partial<FocusState>;
    this.state.pendingRecoveries = copy(raw.pendingRecoveries || []);
    this.state.pendingCompletions = copy(raw.pendingCompletions || []);
    this.state.completedChoices = copy(raw.completedChoices || []);
    const restoredAt = this.now();
    for (const old of raw.activeTimers || []) {
      const restore = normalizePersistedTimerForRestore(old, restoredAt);
      const duration = old.duration || (old.taskDurationMinutes || 0) * 60 || Math.max(1, Math.ceil(restore.remaining / 1000));
      const hasStartedAt = typeof old.startedAt === 'number' && Number.isFinite(old.startedAt) && old.startedAt >= 0;
      const durationMs = duration * 1000;
      const rawRemaining = old.isActive && typeof old.endTime === 'number'
        ? Math.max(0, old.endTime - restoredAt)
        : restore.remaining;
      const forwardExpired = Boolean(old.isActive) && typeof old.endTime === 'number'
        && restoredAt - old.endTime > FORWARD_JUMP_TOLERANCE_MS;
      const rolledBack = (hasStartedAt && restoredAt < old.startedAt!)
        || (typeof old.lastObservedAt === 'number' && restoredAt < old.lastObservedAt)
        || (Boolean(old.isActive) && (
          rawRemaining > durationMs
          || (typeof old.remaining === 'number' && rawRemaining > old.remaining)
        ));
      const remaining = rolledBack && !restore.shouldRecover
        ? Math.min(typeof old.remaining === 'number' ? Math.min(durationMs, Math.max(0, old.remaining)) : durationMs, rawRemaining)
        : Math.min(durationMs, restore.remaining);
      const endTime = rolledBack && !restore.shouldRecover ? restoredAt + remaining : restore.endTime;
      const measurement: 'measured' | 'estimated' = (hasStartedAt && old.measurement !== 'estimated' && !rolledBack && !forwardExpired) ? 'measured' : 'estimated';
      const lastObservedAt = typeof old.lastObservedAt === 'number' && Number.isFinite(old.lastObservedAt)
        ? Math.max(old.lastObservedAt, restoredAt)
        : restoredAt;
      const sessionId = old.sessionId || randomUUID();
      if (measurement === 'estimated') this.clockSkewed.add(sessionId);
      this.highWater.set(sessionId, lastObservedAt);
      const t = { ...old, duration, timerId: old.timerId || randomUUID(), sessionId,
        startedAt: hasStartedAt ? old.startedAt! : restoredAt, ...restore, remaining, endTime,
        measurement, lastObservedAt, isFocusMode: old.isFocusMode ?? true, isFinished: false,
        elapsed: Math.max(0, durationMs - remaining) } as FocusTimer;
      if (restore.shouldRecover) {
        this.state.pendingRecoveries.push({ ...t, recoveryId: t.sessionId + '_recovery',
          mode: t.isFocusMode ? 'focus' : 'break', reason: 'expired_while_offline',
          originalDuration: t.duration, expiredAt: restoredAt });
      } else this.state.activeTimers.push(t);
    }
    // Migration and replay happen explicitly after the main-process stores are ready.
  }
  initialize(): void {
    if (this.recovery) return;
    if (this.state.activeTimers.length || this.state.pendingRecoveries.length || this.state.pendingCompletions.length) {
      this.save(copy(this.state));
      this.replay();
    }
  }
  status(): StorageStatus {
    return { state: this.recovery ? 'recovery' : this.error ? 'error' : 'saved',
      hasPending: !!this.candidate || this.state.pendingCompletions.length > 0, error: this.error };
  }
  pending(): FocusState | null { return this.candidate ? copy(this.candidate) : this.state.pendingCompletions.length ? copy(this.state) : null; }
  active(): FocusTimer[] { return this.state.activeTimers.map(t => this.sample(t)); }
  recoveries(): PomodoroRecoveryData[] { return copy(this.state.pendingRecoveries); }
  completed(): FocusTimer[] { return copy(this.state.completedChoices); }
  private archiveUnreadableSources(): void {
    for (const source of [this.options.filePath, this.options.filePath + '.bak']) {
      if (!fs.existsSync(source)) continue;
      archiveCorruptFile(source);
    }
  }
  abandonForRestore(): void {
    // Explicit abandonment preserves every retry/replay input before clearing it.
    if (this.recovery) this.archiveUnreadableSources();
    const archive = this.options.filePath + '.abandoned-' + randomUUID();
    writeTextAtomically(archive, JSON.stringify(this.candidate || this.state), fs, isFocusState);
    this.save({ activeTimers: [], pendingRecoveries: [], pendingCompletions: [], completedChoices: [] });
    this.recovery = false;
    this.options.onChange?.();
  }
  prepareRestore(recover: boolean): void {
    if (this.blocksRestore()) throw new Error('End or resolve current sessions before restoring.');
    if (this.recovery) {
      if (!recover) throw new Error(this.error);
      this.archiveUnreadableSources();
    }
    const next = copy(this.state); next.completedChoices = [];
    this.save(next); this.recovery = false; this.options.onChange?.();
  }
  blocksRestore(): boolean { return this.state.activeTimers.length > 0 || this.state.pendingCompletions.length > 0 || this.state.pendingRecoveries.length > 0 || !!this.candidate; }
  private sample(t: FocusTimer): FocusTimer {
    const now = this.now();
    const durationMs = t.duration * 1000;
    const prevHighWater = Math.max(t.lastObservedAt ?? 0, this.highWater.get(t.sessionId) ?? 0);
    const rawRemaining = t.isActive ? Math.max(0, t.endTime - now) : t.remaining;
    const rolledBack = (prevHighWater > 0 && now < prevHighWater)
      || (Number.isFinite(t.startedAt) && now < t.startedAt)
      || (t.isActive && (
        rawRemaining > durationMs
        || rawRemaining > t.remaining
      ));
    const forwardJumped = t.isActive && now - t.endTime > FORWARD_JUMP_TOLERANCE_MS;
    if (rolledBack || forwardJumped) this.clockSkewed.add(t.sessionId);
    const lastObservedAt = Math.max(prevHighWater, now);
    this.highWater.set(t.sessionId, lastObservedAt);
    const measurement: 'measured' | 'estimated' =
      (t.measurement === 'estimated' || this.clockSkewed.has(t.sessionId)) ? 'estimated' : 'measured';
    const remaining = t.isActive
      ? Math.min(durationMs, rolledBack || this.clockSkewed.has(t.sessionId) ? Math.min(rawRemaining, t.remaining) : rawRemaining)
      : Math.min(durationMs, Math.max(0, t.remaining));
    return { ...t, remaining, elapsed: Math.max(0, durationMs - remaining), measurement, lastObservedAt };
  }
  private freeze(state: FocusState): FocusState {
    return { ...state, activeTimers: state.activeTimers.map(t => ({ ...this.sample(t), isActive: false })) };
  }
  private save(next: FocusState): void {
    try {
      writeTextAtomically(this.options.filePath, JSON.stringify(next, null, 2), fs, isFocusState);
      this.state = next; this.candidate = null; this.error = undefined;
      this.options.onChange?.();
    } catch (e) {
      this.candidate = this.freeze(next);
      this.state = this.freeze(this.state);
      this.error = e instanceof Error ? e.message : String(e);
      this.options.onChange?.();
      throw new Error(this.error);
    }
  }
  private ensureWritable(): void {
    if (this.error || this.recovery || ['error', 'recovery'].includes(this.options.store.getStatus().state)) {
      throw new Error(this.error || 'Restore storage before changing a timer');
    }
  }
  start(data: PomodoroTimerData): FocusTimer {
    this.ensureWritable();
    if (!data || typeof data.timerId !== 'string' || !data.timerId || data.timerId.length > 240
      || !Number.isFinite(data.duration) || data.duration <= 0 || data.duration > 86400
      || typeof data.isFocusMode !== 'boolean' || !isTimerMetadata(data)) throw new Error('Invalid timer request');
    const existing = this.state.activeTimers.find(t => t.timerId === data.timerId);
    if (existing) return this.sample(existing);
    if (this.state.activeTimers.length) throw new Error('An existing session is already running or paused');
    const entries = this.options.store.snapshot();
    const task = JSON.parse(entries.mylifeos_daily_logs || '{}')[data.taskDate || '']?.tasks?.find((t: { id: string }) => t.id === data.taskId);
    const startedAt = this.now();
    const sessionId = randomUUID();
    this.highWater.set(sessionId, startedAt);
    const t: FocusTimer = { ...copy(data), goalId: task?.goalId, sessionId, startedAt,
      remaining: data.duration * 1000, endTime: startedAt + data.duration * 1000,
      measurement: 'measured', lastObservedAt: startedAt,
      isActive: true, isFinished: false, elapsed: 0 };
    const next = copy(this.state);
    next.activeTimers.push(t);
    next.completedChoices = next.completedChoices.filter(c => data.timerId !== c.timerId + '_break');
    this.save(next);
    this.options.onUpdate?.(t);
    return copy(t);
  }
  toggle(timerId: string): FocusTimer | undefined {
    this.ensureWritable();
    const current = this.state.activeTimers.find(v => v.timerId === timerId);
    if (!current) return undefined;
    if (current.isActive && this.now() >= current.endTime) {
      return this.complete(timerId);
    }
    const next = copy(this.state), t = next.activeTimers.find(v => v.timerId === timerId)!;
    Object.assign(t, this.sample(t));
    t.isActive = !t.isActive;
    if (t.isActive) t.endTime = this.now() + t.remaining;
    this.save(next); this.options.onUpdate?.(copy(t)); return copy(t);
  }
  private session(t: FocusTimer, result: FocusSession['result']): FocusSession {
    const entries = this.options.store.snapshot();
    const logs = JSON.parse(entries.mylifeos_daily_logs || '{}');
    const task = logs[t.taskDate || '']?.tasks?.find((v: { id: string }) => v.id === t.taskId);
    const sampled = this.sample(t);
    const now = this.now();
    const isNaturalComplete = result === 'completed' && t.isActive && now >= t.endTime;
    const endedAt = Math.max(t.startedAt, isNaturalComplete ? t.endTime : now);
    const priority = task && (task.origin === 'manual' || !task.habitId)
      ? 'none'
      : (t.taskPriority || task?.priority || undefined);
    return { id: t.sessionId, timerId: t.timerId, taskId: t.taskId || null,
      taskDate: t.taskDate || localDate(t.startedAt), taskName: t.taskName || null,
      taskHabitId: t.taskHabitId || task?.habitId, goalId: t.goalId || task?.goalId,
      priority, notificationsEnabled: t.notificationsEnabled, plannedSeconds: t.duration,
      actualFocusSeconds: Math.min(t.duration, Math.max(0, sampled.elapsed / 1000)),
      startedAt: t.startedAt, endedAt, result, measurement: sampled.measurement || 'measured' };
  }
  complete(timerId: string, result: FocusSession['result'] = 'completed'): FocusTimer | undefined {
    this.ensureWritable();
    const t = this.state.activeTimers.find(v => v.timerId === timerId);
    if (!t) return this.state.completedChoices.find(v => v.timerId === timerId);
    const next = copy(this.state);
    next.activeTimers = next.activeTimers.filter(v => v.timerId !== timerId);
    if (t.isFocusMode) next.pendingCompletions.push(this.session(t, result));
    if (!t.isFocusMode) {
      this.save(next);
      const finished = { ...t, remaining: 0, isActive: false, isFinished: true };
      this.options.onUpdate?.(finished); return finished;
    }
    this.save(next);
    this.replay();
    return this.state.completedChoices.find(v => v.timerId === timerId);
  }
  stop(timerId: string): void {
    const active = this.state.activeTimers.find(t => t.timerId === timerId);
    if (active?.isFocusMode) { this.complete(timerId, 'stopped'); return; }
    this.ensureWritable();
    const next = copy(this.state);
    next.activeTimers = next.activeTimers.filter(t => t.timerId !== timerId);
    next.completedChoices = next.completedChoices.filter(t => t.timerId !== timerId);
    this.save(next);
    if (active) this.options.onUpdate?.({ ...this.sample(active), isActive: false, isFinished: false, stopped: true });
  }
  replay(): void {
    for (const session of [...this.state.pendingCompletions]) {
      const entries = this.options.store.snapshot();
      const sessions = validateFocusSessions(JSON.parse(entries[FOCUS_SESSIONS_KEY] || '[]'));
      const logs = JSON.parse(entries.mylifeos_daily_logs || '{}');
      const task = logs[session.taskDate]?.tasks?.find((t: { id: string }) => t.id === session.taskId);
      const existing = sessions.find(s => s.id === session.id);
      if (existing && !sameFocusSession(existing, session)) {
        this.error = 'Conflicting focus session. Export pending data before resolving this conflict.';
        this.options.onChange?.();
        throw new Error(this.error);
      }
      if (!existing) {
        if (task && session.result === 'completed') {
          if (task.origin === 'manual' || !task.habitId) task.priority = 'none';
          task.status = 'completed';
          task.actualFocusMinutes = Math.max(1, Math.round(session.actualFocusSeconds / 60));
        }
        const committed = this.options.store.commit({
          ...entries, mylifeos_daily_logs: JSON.stringify(logs),
          [FOCUS_SESSIONS_KEY]: JSON.stringify([...sessions, session]),
        });
        if (!committed.ok) {
          this.error = committed.error || 'Focus completion could not be saved';
          this.options.onChange?.(); throw new Error(this.error);
        }
      }
      const next = copy(this.state);
      next.pendingCompletions = next.pendingCompletions.filter(s => s.id !== session.id);
      const finished: FocusTimer = { timerId: session.timerId, sessionId: session.id,
        duration: session.plannedSeconds, isFocusMode: true, remaining: 0, endTime: session.endedAt,
        startedAt: session.startedAt, elapsed: session.actualFocusSeconds * 1000,
        actualFocusSeconds: session.actualFocusSeconds, isActive: false, taskMissing: !!session.taskId && !task,
        isFinished: session.result === 'completed', stopped: session.result === 'stopped',
        completionPersisted: true, notificationsEnabled: session.notificationsEnabled, taskId: session.taskId || undefined,
        taskDate: session.taskDate, taskName: session.taskName || undefined,
        taskHabitId: session.taskHabitId || undefined, taskPriority: session.priority,
        taskDurationMinutes: Math.max(1, Math.round(session.plannedSeconds / 60)) };
      if (session.result === 'completed') {
        next.completedChoices = [...next.completedChoices.filter(t => t.sessionId !== session.id), finished].slice(-10);
      }
      this.save(next);
      this.options.onUpdate?.(finished);
    }
  }
  retry(): void {
    if (this.recovery) throw new Error(this.error);
    if (this.candidate) this.save(copy(this.candidate));
    const result = this.options.store.flush();
    if (!result.ok) throw new Error(result.error);
    this.error = undefined;
    this.replay(); this.options.onChange?.();
  }
  pauseForStorageFailure(): void {
    if (!this.state.activeTimers.some(t => t.isActive)) return;
    try { this.save(this.freeze(copy(this.state))); } catch { /* Candidate retained by save. */ }
    this.state.activeTimers.forEach(t => this.options.onUpdate?.(copy(t)));
  }
  tick(): void {
    if (this.error || this.recovery) return;
    for (const t of [...this.state.activeTimers]) {
      if (!t.isActive) continue;
      const sampled = this.sample(t);
      if (sampled.remaining <= 0) {
        try { this.complete(t.timerId); } catch { /* Retry/export is available through storage status. */ }
      } else if (sampled.measurement === 'estimated' && t.measurement !== 'estimated') {
        const next = copy(this.state);
        const target = next.activeTimers.find(v => v.timerId === t.timerId);
        if (target) {
          target.measurement = 'estimated';
          target.remaining = sampled.remaining;
          target.endTime = this.now() + sampled.remaining;
          target.lastObservedAt = sampled.lastObservedAt;
          try { this.save(next); } catch { /* Retained in memory / retryable. */ }
        }
        this.options.onUpdate?.(sampled);
      } else if ((sampled.lastObservedAt ?? 0) - (t.lastObservedAt ?? 0) >= OBSERVATION_PERSIST_INTERVAL_MS) {
        const next = copy(this.state);
        const target = next.activeTimers.find(v => v.timerId === t.timerId);
        if (target) {
          target.lastObservedAt = sampled.lastObservedAt;
          try { this.save(next); } catch { /* Retained in memory / retryable. */ }
        }
        this.options.onUpdate?.(sampled);
      } else this.options.onUpdate?.(sampled);
    }
  }
  resolve(recoveryId: string, action: PomodoroRecoveryAction | 'complete'): { ok: boolean; resumedTimer?: FocusTimer } {
    this.ensureWritable();
    const recovery = this.state.pendingRecoveries.find(r => r.recoveryId === recoveryId);
    if (!recovery) return { ok: false };
    if ((action === 'complete' || action === 'resume-break') && recovery.mode === 'focus') {
      const entries = this.options.store.snapshot();
      const sessions = validateFocusSessions(JSON.parse(entries[FOCUS_SESSIONS_KEY] || '[]'));
      const recoveryTimer = recovery as Partial<FocusTimer>;
      const recoveredSessionId = isSessionId(recoveryTimer.sessionId) ? recoveryTimer.sessionId : recovery.recoveryId;
      if (!sessions.some(s => s.id === recoveredSessionId || s.id === recovery.recoveryId)) {
        const next = copy(this.state);
        const duration = recovery.originalDuration || (recovery.taskDurationMinutes || 1) * 60;
        const startedAt = isSessionTimestamp(recoveryTimer.startedAt)
          ? recoveryTimer.startedAt
          : (isSessionTimestamp(recoveryTimer.endTime) ? Math.max(0, recoveryTimer.endTime - duration * 1000) : (recovery.expiredAt || this.now()));
        const endedAt = Math.max(startedAt, isSessionTimestamp(recoveryTimer.endTime) ? recoveryTimer.endTime : (recovery.expiredAt || this.now()));
        const estimated: FocusTimer = { ...recovery, timerId: recovery.timerId,
          sessionId: recoveredSessionId, duration,
          startedAt, remaining: 0, endTime: endedAt,
          isFocusMode: true, isActive: false, isFinished: true, elapsed: duration * 1000, measurement: 'estimated' } as FocusTimer;
        if (!next.pendingCompletions.some(s => s.id === recoveredSessionId || s.id === recovery.recoveryId)) {
          next.pendingCompletions.push({ ...this.session(estimated, 'completed'),
            actualFocusSeconds: estimated.duration, endedAt, measurement: 'estimated' });
        }
        this.save(next);
        this.replay();
      }
    }
    // Consume recovery only in the same durable write as the resulting state.
    const next = copy(this.state);
    next.pendingRecoveries = next.pendingRecoveries.filter(r => r.recoveryId !== recoveryId);
    let resumedTimer: FocusTimer | undefined;
    if (action === 'resume-break' || action === 'restart-break') {
      const duration = recovery.breakDurationSeconds || 300;
      resumedTimer = { timerId: recovery.timerId.replace(/_break$/, '') + '_break',
        sessionId: randomUUID(), startedAt: this.now(), duration, isFocusMode: false,
        remaining: duration * 1000, endTime: this.now() + duration * 1000,
        isActive: true, isFinished: false, elapsed: 0,
        taskId: recovery.taskId || undefined, taskDate: recovery.taskDate || undefined,
        taskName: recovery.taskName || undefined, taskPriority: recovery.taskPriority as FocusTimer['taskPriority'] || undefined,
        taskDurationMinutes: recovery.taskDurationMinutes || undefined,
        notificationsEnabled: recovery.notificationsEnabled };
      next.activeTimers.push(resumedTimer);
      next.completedChoices = next.completedChoices.filter(t => t.timerId !== recovery.timerId);
    }
    this.save(next);
    if (resumedTimer) this.options.onUpdate?.(resumedTimer);
    return { ok: true, resumedTimer };
  }
}
