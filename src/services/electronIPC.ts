import type { FocusRuntime } from './platformAdapters';
import { setActiveTaskIds } from './taskActivity';
import type { TaskPriority } from '../types';
import { isAndroid } from './platform';
import { NativePomodoroManager } from './nativePomodoro';
import { setNativeTimerVisible } from './nativeReminder';
import type {
  PomodoroNotificationMessages,
  PomodoroRecoveryAction,
  PomodoroRecoveryData,
  PomodoroTimerData,
} from '../main/types';

export type { PomodoroNotificationMessages, PomodoroRecoveryAction, PomodoroRecoveryData, PomodoroTimerData };

export interface PomodoroUpdateData {
  timerId: string;
  duration: number;
  remaining: number;
  endTime: number;
  elapsed: number;
  isFinished: boolean;
  suppressCompletionAlert?: boolean;
  completionPersisted?: boolean;
  sessionId?: string;
  actualFocusSeconds?: number;
  isActive?: boolean;
  stopped?: boolean;
  taskMissing?: boolean;
  isFocusMode?: boolean;
  notificationsEnabled?: boolean;
  breakDurationSeconds?: number | null;
  taskId?: string | null;
  taskHabitId?: string | null;
  taskName?: string | null;
  taskDate?: string | null;
  taskPriority?: string | null;
  taskDurationMinutes?: number | null;
  notificationMessages?: PomodoroNotificationMessages | null;
}

export interface PomodoroRecoveryResolution {
  ok: boolean;
  resumedTimer?: PomodoroUpdateData;
}

export interface StorageWriteFailure {
  error?: string;
}
interface BrowserTimer {
  timerId: string;
  endTime: number;
  remaining: number;
  isActive: boolean;
  duration: number;
  intervalId: ReturnType<typeof setInterval> | null;
  isFocusMode: boolean;
  notificationsEnabled: boolean;
  breakDurationSeconds?: number | null;
  taskId?: string | null;
  taskHabitId?: string | null;
  taskName?: string | null;
  taskDate?: string | null;
  taskPriority?: TaskPriority | null;
  taskDurationMinutes?: number | null;
  notificationMessages?: PomodoroNotificationMessages | null;
}

class ElectronIPCHandler {
  private isElectron: boolean;
  private nativeTimers: NativePomodoroManager | null;
  private browserTimers: Map<string, BrowserTimer> = new Map();
  private activity = new Map<string, string>();
  private updateCallbacks: Set<(data: PomodoroUpdateData) => void> = new Set();

  constructor() {
    this.isElectron = typeof window !== 'undefined' && typeof window.electronAPI !== 'undefined';
    this.nativeTimers = isAndroid() ? new NativePomodoroManager(data => this.notifySubscribers(data)) : null;

    if (this.isElectron) {
      try {
        window.electronAPI?.on('pomodoro-update', (data: PomodoroUpdateData) => {
          this.notifySubscribers(data);
        });
      } catch (e) {
        console.error('Failed to register IPC listener', e);
      }
    }
  }

  async startPomodoro(timerData: PomodoroTimerData): Promise<PomodoroUpdateData> {
    if (this.nativeTimers) return this.nativeTimers.start(timerData);
    if (this.isElectron) {
      return window.electronAPI!.invoke('pomodoro-start', timerData);
    }

    return this.startBrowserTimer(timerData);
  }

  private startBrowserTimer(timerData: PomodoroTimerData): PomodoroUpdateData {
    if (this.browserTimers.has(timerData.timerId)) {
      this.stopBrowserTimer(timerData.timerId);
    }

    const durationMs = timerData.duration * 1000;
    const timer: BrowserTimer = {
      timerId: timerData.timerId,
      duration: timerData.duration,
      remaining: durationMs,
      endTime: Date.now() + durationMs,
      isActive: true,
      intervalId: null,
      isFocusMode: timerData.isFocusMode,
      notificationsEnabled: timerData.notificationsEnabled !== false,
      breakDurationSeconds: timerData.breakDurationSeconds || null,
      taskId: timerData.taskId || null,
      taskHabitId: timerData.taskHabitId || null,
      taskName: timerData.taskName || null,
      taskDate: timerData.taskDate || null,
      taskPriority: timerData.taskPriority || null,
      taskDurationMinutes: timerData.taskDurationMinutes || null,
      notificationMessages: timerData.notificationMessages || null,
    };

    timer.intervalId = setInterval(() => {
      if (!timer.isActive) return;

      const realRemaining = Math.max(0, timer.endTime - Date.now());
      timer.remaining = realRemaining;

      const updateData: PomodoroUpdateData = {
        timerId: timer.timerId,
        duration: timer.duration,
        remaining: realRemaining,
        endTime: timer.endTime,
        elapsed: timer.duration * 1000 - realRemaining,
        isFinished: realRemaining <= 0,
        isActive: true,
        isFocusMode: timer.isFocusMode,
        notificationsEnabled: timer.notificationsEnabled,
        breakDurationSeconds: timer.breakDurationSeconds || null,
        taskId: timerData.taskId || null,
        taskHabitId: timerData.taskHabitId || null,
        taskName: timerData.taskName || null,
        taskDate: timerData.taskDate || null,
        taskPriority: timerData.taskPriority || null,
        taskDurationMinutes: timerData.taskDurationMinutes || null,
        notificationMessages: timerData.notificationMessages || null,
      };

      this.notifySubscribers(updateData);

      if (realRemaining <= 0) {
        this.stopBrowserTimer(timer.timerId);
      }
    }, 200);

    this.browserTimers.set(timerData.timerId, timer);

    const payload: PomodoroUpdateData = {
      timerId: timer.timerId,
      duration: timer.duration,
      remaining: timer.remaining,
      endTime: timer.endTime,
      elapsed: 0,
      isFinished: false,
      isActive: true,
      isFocusMode: timer.isFocusMode,
      notificationsEnabled: timer.notificationsEnabled,
      breakDurationSeconds: timer.breakDurationSeconds || null,
      taskId: timerData.taskId || null,
      taskHabitId: timerData.taskHabitId || null,
      taskName: timerData.taskName || null,
      taskDate: timerData.taskDate || null,
      taskPriority: timerData.taskPriority || null,
      taskDurationMinutes: timerData.taskDurationMinutes || null,
      notificationMessages: timerData.notificationMessages || null,
    };

    this.notifySubscribers(payload);
    return payload;
  }

  async togglePomodoro(timerId: string): Promise<void> {
    if (this.nativeTimers) return this.nativeTimers.toggle(timerId);
    if (this.isElectron) {
      await window.electronAPI?.invoke('pomodoro-toggle', { timerId });
      return;
    }

    const timer = this.browserTimers.get(timerId);
    if (!timer) return;

    timer.isActive = !timer.isActive;

    if (timer.isActive) {
      timer.endTime = Date.now() + timer.remaining;
    } else {
      timer.remaining = Math.max(0, timer.endTime - Date.now());
    }

    this.notifySubscribers({
      timerId,
      duration: timer.duration,
      remaining: timer.remaining,
      endTime: timer.endTime,
      elapsed: timer.duration * 1000 - timer.remaining,
      isFinished: timer.remaining <= 0,
      isActive: timer.isActive,
      isFocusMode: timer.isFocusMode,
      notificationsEnabled: timer.notificationsEnabled,
      breakDurationSeconds: timer.breakDurationSeconds || null,
      taskId: timer.taskId || null,
      taskHabitId: timer.taskHabitId || null,
      taskName: timer.taskName || null,
      taskDate: timer.taskDate || null,
      taskPriority: timer.taskPriority || null,
      taskDurationMinutes: timer.taskDurationMinutes || null,
      notificationMessages: timer.notificationMessages || null,
    });
  }

  async stopPomodoro(timerId: string): Promise<void> {
    if (this.nativeTimers) return this.nativeTimers.stop(timerId);
    if (this.isElectron) {
      await window.electronAPI?.invoke('pomodoro-stop', { timerId });
      return;
    }

    this.stopBrowserTimer(timerId);
    this.notifySubscribers({
      timerId,
      duration: 0,
      remaining: 0,
      endTime: Date.now(),
      elapsed: 0,
      isFinished: false,
      isActive: false,
      stopped: true,
    });
  }

  syncBrowserSession(session: {
    timerId: string;
    duration: number;
    remaining: number;
    endTime: number;
    isActive: boolean;
    isFocusMode: boolean;
    taskId?: string | null;
    taskHabitId?: string | null;
    taskName?: string | null;
    taskDate?: string | null;
    taskPriority?: TaskPriority | null;
    taskDurationMinutes?: number | null;
  } | null, removeTimerId?: string): void {
    if (this.isElectron || this.nativeTimers) return;
    if (removeTimerId) {
      this.browserTimers.delete(removeTimerId);
      this.activity.delete(removeTimerId);
    }
    if (!session) {
      setActiveTaskIds(Array.from(this.activity.values()));
      return;
    }
    this.browserTimers.set(session.timerId, {
      ...session,
      intervalId: null,
      notificationsEnabled: false,
    });
    if (session.taskId) this.activity.set(session.timerId, session.taskId);
    setActiveTaskIds(Array.from(this.activity.values()));
  }

  private stopBrowserTimer(timerId: string) {
    const timer = this.browserTimers.get(timerId);
    if (timer?.intervalId) {
      clearInterval(timer.intervalId);
    }
    this.browserTimers.delete(timerId);
    this.activity.delete(timerId);
    setActiveTaskIds(Array.from(this.activity.values()));
  }

  private notifySubscribers(data: PomodoroUpdateData) {
    if (data.isFinished || data.stopped) this.activity.delete(data.timerId);
    else if (data.taskId) this.activity.set(data.timerId, data.taskId);
    setActiveTaskIds(Array.from(this.activity.values()));
    this.updateCallbacks.forEach((callback) => callback(data));
  }

  async getActiveTimers(failClosed = false): Promise<PomodoroUpdateData[]> {
    if (this.nativeTimers) return this.nativeTimers.getActiveTimers();
    if (this.isElectron) {
      try {
        const mainProcessTimers = await window.electronAPI?.invoke('pomodoro-get-active-timers');
        if (Array.isArray(mainProcessTimers)) {
          this.activity = new Map(mainProcessTimers.filter(t => t.taskId).map(t => [t.timerId, t.taskId!]));
          setActiveTaskIds(Array.from(this.activity.values())); return mainProcessTimers;
        }
        if (failClosed) throw new Error('Invalid timer response from main process');
        return [];
      } catch (e) {
        if (failClosed) throw e;
        console.warn('Failed to get active timers from main process:', e);
      }
    }

    return Array.from(this.browserTimers.values()).map((t) => ({
      timerId: t.timerId,
      duration: t.duration,
      remaining: t.remaining,
      endTime: t.endTime,
      elapsed: t.duration * 1000 - t.remaining,
      isFinished: false,
      isActive: t.isActive,
      isFocusMode: t.isFocusMode,
      notificationsEnabled: t.notificationsEnabled,
      breakDurationSeconds: t.breakDurationSeconds || null,
      taskId: t.taskId || null,
      taskHabitId: t.taskHabitId || null,
      taskName: t.taskName || null,
      taskDate: t.taskDate || null,
      taskPriority: t.taskPriority || null,
      taskDurationMinutes: t.taskDurationMinutes || null,
      notificationMessages: t.notificationMessages || null,
    }));
  }

  async getCompletedFocus(): Promise<PomodoroUpdateData[]> {
    return this.isElectron ? window.electronAPI!.invoke('pomodoro-get-completed-focus') : [];
  }

  async getPendingRecoveries(): Promise<PomodoroRecoveryData[]> {
    if (!this.isElectron) return [];

    try {
      const recoveries = await window.electronAPI?.invoke('pomodoro-get-pending-recoveries');
      return Array.isArray(recoveries) ? recoveries : [];
    } catch (e) {
      console.warn('Failed to get pending recoveries:', e);
      return [];
    }
  }

  async resolveRecovery(recoveryId: string, action: PomodoroRecoveryAction): Promise<PomodoroRecoveryResolution> {
    if (!this.isElectron) {
      return { ok: true };
    }

    try {
      return await window.electronAPI!.invoke('pomodoro-resolve-recovery', { recoveryId, action });
    } catch (e) {
      console.warn('Failed to resolve recovery:', e);
      return { ok: false };
    }
  }

  onPomodoroUpdate(callback: (data: PomodoroUpdateData) => void): () => void {
    this.updateCallbacks.add(callback);
    if (this.nativeTimers) void setNativeTimerVisible(true).catch(() => undefined);
    return () => {
      this.updateCallbacks.delete(callback);
      if (this.nativeTimers && this.updateCallbacks.size === 0) void setNativeTimerVisible(false).catch(() => undefined);
    };
  }

  onStorageWriteError(callback: (failure: StorageWriteFailure) => void): () => void {
    if (!this.isElectron) return () => undefined;

    try {
      return window.electronAPI?.on('storage-write-error', callback) ?? (() => undefined);
    } catch (error) {
      console.error('Failed to register storage write error listener', error);
      return () => undefined;
    }
  }

  getIsElectron(): boolean {
    return this.isElectron;
  }

  async completePomodoro(timerId: string): Promise<void> {
    if (this.isElectron) { await window.electronAPI!.invoke('pomodoro-complete', { timerId }); return; }
    if (!this.nativeTimers) throw new Error('Native completion is unavailable');
    await this.nativeTimers.complete(timerId);
  }
}

export const electronIPC = new ElectronIPCHandler();

export const focusRuntime: FocusRuntime = {
 start: data => electronIPC.startPomodoro(data), toggle: id => electronIPC.togglePomodoro(id),
 stop: id => electronIPC.stopPomodoro(id), complete: id => electronIPC.completePomodoro(id),
};
