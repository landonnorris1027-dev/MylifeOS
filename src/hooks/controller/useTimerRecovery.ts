import { Dispatch, useCallback, useEffect, useRef } from 'react';
import { TimerSessionSnapshot } from '../../components/PomodoroTimer';
import { isAndroid } from '../../services/platform';
import { getCompletedNativeFocus } from '../../services/nativeRuntime';
import { electronIPC, focusRuntime } from '../../services/electronIPC';
import { getFocusSettings } from '../../services/focusSettings';
import { initializeDay, updateTask } from '../../services/storage';
import { flushStorageWrites } from '../../services/storage/localStorageStore';
import { setActiveTaskIds } from '../../services/taskActivity';
import { getTodayStr } from '../../services/storage/dateUtils';
import type { Task } from '../../types';
import {
  buildTaskFromRecovery,
  buildTimerDisplayTask,
  findStoredTimerTask,
  isTaskCompleted,
} from './timerSessionHelpers';
import type {
  AppControllerAction,
  RecoveryPromptState,
  TimerPanelState,
  Translate,
} from './types';

export interface UseTimerRecoveryOptions {
  t: Translate;
  selectedDate: string;
  timerPanel: TimerPanelState;
  recoveryPrompt: RecoveryPromptState;
  dispatch: Dispatch<AppControllerAction>;
  loadData: (date: string) => void;
  reportStorageError: (error: unknown) => void;
}

export const useTimerRecovery = ({
  t,
  selectedDate,
  timerPanel,
  recoveryPrompt,
  dispatch,
  loadData,
  reportStorageError,
}: UseTimerRecoveryOptions) => {
  const tRef = useRef(t);
  tRef.current = t;
  const restoredStateRef = useRef(timerPanel.restoredState);
  restoredStateRef.current = timerPanel.restoredState;

  useEffect(() => {
    let cancelled = false;
    const restorePomodoroState = async () => {
      try {
        const activeTimers = await electronIPC.getActiveTimers();
        if (cancelled) return;
        setActiveTaskIds(activeTimers.filter(timer => timer.taskId).map(timer => timer.taskId!));
        if (isAndroid() && activeTimers.length === 0) {
          const completed = getCompletedNativeFocus().slice(-1)[0];
          if (completed) {
            const task = findStoredTimerTask(completed.taskId, completed.taskDate);
            if (task && task.status === 'completed') {
              dispatch({ type: 'SET_TIMER_SESSION', restoredState: {
                timerId: completed.timerId, taskId: task.id, taskName: task.name, taskDate: task.date,
                taskDurationMinutes: task.durationMinutes, taskPriority: task.priority, mode: 'focus',
                remainingSeconds: 0, isActive: false, focusCompleted: true,
              } });
              dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
            }
          }
          return;
        }
        if (activeTimers.length === 0) {
          const completed = typeof electronIPC.getCompletedFocus === 'function' ? (await electronIPC.getCompletedFocus()).slice(-1)[0] : undefined;
          if (cancelled) return;
          if (completed?.taskMissing) dispatch({ type: 'OPEN_ALERT', message: tRef.current('orphan_focus_saved'), tone: 'success' });
          if (completed?.taskId && completed.taskDate) {
            const task = findStoredTimerTask(completed.taskId, completed.taskDate);
            if (task?.status === 'completed') {
              dispatch({ type: 'SET_TIMER_SESSION', restoredState: { timerId: completed.timerId, taskId: task.id, taskName: task.name, taskDate: task.date, taskDurationMinutes: task.durationMinutes, taskPriority: task.priority, mode: 'focus', remainingSeconds: 0, isActive: false, focusCompleted: true } });
              dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
              return;
            }
          }
          const recoveries = await electronIPC.getPendingRecoveries();
          if (cancelled) return;
          if (recoveries.length > 0) {
            dispatch({ type: 'OPEN_RECOVERY_PROMPT', recovery: recoveries[0] });
          }
          return;
        }

        const timer = activeTimers.find((item) => !!item.taskId) || activeTimers[0];
        if (!timer) return;
        const displayTask = buildTimerDisplayTask(timer, tRef.current(timer.isFocusMode ? 'focus_mode' : 'break_task_name'));

        const restoredState: TimerSessionSnapshot = {
          timerId: timer.timerId.replace(/_break$/, ''),
          taskId: displayTask.id,
          taskHabitId: displayTask.habitId,
          taskName: displayTask.name,
          taskPriority: displayTask.priority,
          taskDate: displayTask.date,
          taskStartTime: displayTask.startTime,
          taskDurationMinutes: displayTask.durationMinutes,
          mode: timer.isFocusMode ? 'focus' : 'break',
          remainingSeconds: Math.max(0, Math.ceil(timer.remaining / 1000)),
          isActive: Boolean(timer.isActive),
        };

        dispatch({ type: 'SET_TIMER_SESSION', restoredState });
        const preferPanel = !isAndroid()
          && typeof window !== 'undefined'
          && window.innerWidth >= 768
          && getFocusSettings().focusDisplayMode === 'panel';
        if (!preferPanel) {
          dispatch({
            type: 'OPEN_TIMER_FOR_TASK',
            task: {
              id: restoredState.taskId,
              habitId: restoredState.taskHabitId,
              origin: restoredState.taskHabitId ? 'habit' : 'manual',
              name: restoredState.taskName,
              priority: restoredState.taskPriority,
              status: 'scheduled',
              date: restoredState.taskDate,
              durationMinutes: restoredState.taskDurationMinutes,
              startTime: restoredState.taskStartTime,
            },
          });
        }
        dispatch({ type: 'CLOSE_RECOVERY_PROMPT' });
      } catch (error) {
        if (!cancelled) console.error('Failed to restore pomodoro state', error);
      }
    };

    void restorePomodoroState();
    const restoreCompleted = () => { void restorePomodoroState(); };
    window.addEventListener('mylifeos-focus-completed', restoreCompleted);
    return () => {
      cancelled = true;
      window.removeEventListener('mylifeos-focus-completed', restoreCompleted);
    };
  }, [dispatch]);

  useEffect(() => electronIPC.onPomodoroUpdate(update => {
    if (update.stopped) {
      void flushStorageWrites().then(() => loadData(selectedDate)).catch(reportStorageError);
      dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
      return;
    }
    if (update.isFinished && update.completionPersisted) {
      void flushStorageWrites().then(() => loadData(selectedDate)).catch(reportStorageError);
      if (update.taskMissing) dispatch({ type: 'OPEN_ALERT', message: t('orphan_focus_saved'), tone: 'success' });
      const prev = restoredStateRef.current;
      if (prev && prev.timerId === update.timerId.replace(/_break$/, '')) {
        dispatch({
          type: 'SET_TIMER_SESSION',
          restoredState: {
            ...prev,
            mode: update.isFocusMode ? 'focus' : 'break',
            remainingSeconds: 0,
            isActive: false,
            focusCompleted: Boolean(update.isFocusMode),
          },
        });
      }
      return;
    }
    if (update.isFinished && !update.isFocusMode) {
      const prev = restoredStateRef.current;
      if (prev && prev.timerId === update.timerId.replace(/_break$/, '')) {
        dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
      }
      return;
    }
    // Keep background countdown synced even when the full-screen modal is closed.
    const baseTimerId = update.timerId.replace(/_break$/, '');
    const prev = restoredStateRef.current;
    const nextTask = prev && prev.timerId === baseTimerId
      ? prev
      : (() => {
          const built = buildTimerDisplayTask(update, t(update.isFocusMode ? 'focus_mode' : 'break_task_name'));
          return {
            timerId: baseTimerId,
            taskId: built.id,
            taskHabitId: built.habitId,
            taskName: built.name,
            taskPriority: built.priority,
            taskDate: built.date,
            taskStartTime: built.startTime,
            taskDurationMinutes: built.durationMinutes,
          };
        })();
    dispatch({
      type: 'SET_TIMER_SESSION',
      restoredState: {
        ...nextTask,
        mode: update.isFocusMode ? 'focus' : 'break',
        remainingSeconds: Math.max(0, Math.ceil(update.remaining / 1000)),
        isActive: Boolean(update.isActive),
      },
    });
  }), [dispatch, loadData, reportStorageError, selectedDate, t]);

  const reopenExistingTimer = useCallback(() => {
    const restoredTimerState = timerPanel.restoredState;
    if (!restoredTimerState) return;

    dispatch({
      type: 'OPEN_TIMER_FOR_TASK',
      task: {
        id: restoredTimerState.taskId,
        habitId: restoredTimerState.taskHabitId,
        origin: restoredTimerState.taskHabitId ? 'habit' : 'manual',
        name: restoredTimerState.taskName,
        priority: restoredTimerState.taskPriority,
        status: 'scheduled',
        date: restoredTimerState.taskDate,
        durationMinutes: restoredTimerState.taskDurationMinutes,
        startTime: restoredTimerState.taskStartTime,
      },
    });
  }, [dispatch, timerPanel.restoredState]);

  const openCurrentSession = useCallback(async () => {
    try {
      const timer = (await electronIPC.getActiveTimers(true))[0] || (typeof electronIPC.getCompletedFocus === 'function' ? (await electronIPC.getCompletedFocus()).slice(-1)[0] : undefined);
      if (!timer) return;
      const task = buildTimerDisplayTask(timer, t(timer.isFocusMode ? 'focus_mode' : 'break_task_name'));
      dispatch({ type: 'SET_TIMER_SESSION', restoredState: { timerId: timer.timerId.replace(/_break$/, ''), taskId: task.id, taskDate: task.date, taskName: task.name, taskPriority: task.priority, taskDurationMinutes: task.durationMinutes, taskStartTime: task.startTime, mode: timer.isFocusMode ? 'focus' : 'break', remainingSeconds: Math.ceil(timer.remaining / 1000), isActive: Boolean(timer.isActive), focusCompleted: Boolean(timer.completionPersisted) } });
      dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
    } catch (error) { reportStorageError(error); }
  }, [dispatch, reportStorageError, t]);

  const toggleCurrentSession = useCallback(async () => {
    const current = restoredStateRef.current;
    if (!current) return;
    const fullTimerId = current.mode === 'break' ? `${current.timerId}_break` : current.timerId;
    try {
      if (electronIPC.getIsElectron() || isAndroid()) {
        await focusRuntime.toggle(fullTimerId);
      } else {
        dispatch({
          type: 'SET_TIMER_SESSION',
          restoredState: { ...current, isActive: !current.isActive },
        });
      }
    } catch (error) {
      reportStorageError(error);
    }
  }, [dispatch, reportStorageError]);

  const handleDirectFocus = useCallback(async (task: Task) => {
    if (isTaskCompleted(task)) return;
    if (task.date !== getTodayStr() || !['inbox', 'scheduled'].includes(task.status)) return;
    try {
      if ((await electronIPC.getActiveTimers(true)).length) { await openCurrentSession(); return; }
      if (isTaskCompleted(task)) return;
      const preferences = getFocusSettings();
      const usePanelOnly = !isAndroid()
        && electronIPC.getIsElectron()
        && typeof window !== 'undefined'
        && window.innerWidth >= 768
        && preferences.focusDisplayMode === 'panel';
      if (usePanelOnly) {
        const timerId = `timer_${task.id}_${Date.now()}`;
        const started = await focusRuntime.start({
          timerId,
          duration: task.durationMinutes * 60,
          isFocusMode: true,
          notificationsEnabled: preferences.notificationsEnabled,
          vibrationEnabled: preferences.vibrationEnabled,
          soundEnabled: preferences.soundEnabled,
          breakDurationSeconds: preferences.breakDurationMinutes * 60,
          taskId: task.id,
          taskHabitId: task.habitId,
          taskName: task.name,
          taskDate: task.date,
          taskPriority: task.priority,
          taskDurationMinutes: task.durationMinutes,
          notificationMessages: {
            focusCompleteTitle: t('notification_focus_complete_title'),
            focusCompleteBody: t('notification_focus_complete_body', { task: task.name }),
            breakFinishedTitle: t('notification_break_finished_title'),
            breakFinishedBody: t('notification_break_finished_body'),
          },
        });
        dispatch({
          type: 'SET_TIMER_SESSION',
          restoredState: {
            timerId,
            taskId: task.id,
            taskHabitId: task.habitId,
            taskName: task.name,
            taskPriority: task.priority,
            taskDate: task.date,
            taskStartTime: task.startTime,
            taskDurationMinutes: task.durationMinutes,
            mode: 'focus',
            remainingSeconds: Math.max(0, Math.ceil(started.remaining / 1000)),
            isActive: Boolean(started.isActive),
          },
        });
        return;
      }
      dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
      dispatch({ type: 'OPEN_TIMER_FOR_TASK', task, autoStart: true });
    } catch (error) { reportStorageError(error); }
  }, [dispatch, openCurrentSession, reportStorageError, t]);

  const handleTaskComplete = useCallback(async (task: Task, actualFocusMinutes?: number, keepOpen = false): Promise<boolean> => {
    try {
      const completedMinutes = actualFocusMinutes ?? task.actualFocusMinutes ?? task.durationMinutes;
      const stored = findStoredTimerTask(task.id, task.date) || task;
      if (!window.electronAPI && (stored.status !== 'completed' || stored.actualFocusMinutes !== completedMinutes)) {
        updateTask({ ...stored, status: 'completed', actualFocusMinutes: completedMinutes });
      }
      await flushStorageWrites();
      if (!keepOpen) dispatch({ type: 'CLOSE_TIMER' });
      dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
      const completedDay = initializeDay(task.date);
      const visibleTasks = completedDay.tasks.filter((item) => item.status !== 'deleted');
      const completedTasks = visibleTasks.filter((item) => item.status === 'completed');
      const completionRate = visibleTasks.length > 0
        ? Math.round((completedTasks.length / visibleTasks.length) * 100)
        : 0;

      loadData(selectedDate);
      if (!keepOpen) dispatch({
        type: 'OPEN_ALERT',
        title: t('completion_summary_title'),
        tone: 'success',
        message: t('completion_summary_message', {
          task: task.name,
          minutes: completedMinutes,
          completed: completedTasks.length,
          total: visibleTasks.length,
          rate: completionRate,
        }),
      });
      return true;
    } catch (error) {
      reportStorageError(error);
      return false;
    }
  }, [dispatch, loadData, reportStorageError, selectedDate, t]);

  const completeCurrentSession = useCallback(async (task?: Task) => {
    const current = restoredStateRef.current;
    if (!current || current.mode !== 'focus' || current.focusCompleted) return false;
    if (task && current.taskId !== task.id) return false;
    try {
      if (electronIPC.getIsElectron() || isAndroid()) {
        await focusRuntime.complete(current.timerId);
        return true;
      }
      const target = task || findStoredTimerTask(current.taskId, current.taskDate);
      if (target) await handleTaskComplete(target, Math.max(1, Math.round((target.durationMinutes * 60 - current.remainingSeconds) / 60)));
      return true;
    } catch (error) {
      reportStorageError(error);
      return false;
    }
  }, [handleTaskComplete, reportStorageError]);

  const clearTimerSession = useCallback(() => {
    dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
  }, [dispatch]);

  const closeTimer = useCallback(() => {
    dispatch({ type: 'CLOSE_TIMER' });
  }, [dispatch]);

  const setRestoredTimerState = useCallback((restoredState: TimerSessionSnapshot | null) => {
    dispatch({ type: 'SET_TIMER_SESSION', restoredState });
  }, [dispatch]);

  const openRecoveryPrompt = useCallback(() => {
    if (!recoveryPrompt.pending) return;
    dispatch({
      type: 'OPEN_RECOVERY_PROMPT',
      recovery: recoveryPrompt.pending,
    });
  }, [dispatch, recoveryPrompt.pending]);

  const closeRecoveryPrompt = useCallback(() => {
    dispatch({ type: 'CLOSE_RECOVERY_PROMPT' });
  }, [dispatch]);

  const handleRecoveryResumeBreak = useCallback(async () => {
    const pendingRecovery = recoveryPrompt.pending;
    if (!pendingRecovery) return;

    const task = buildTaskFromRecovery(pendingRecovery);
    const result = await electronIPC.resolveRecovery(
      pendingRecovery.recoveryId,
      pendingRecovery.mode === 'focus' ? 'resume-break' : 'restart-break',
    );

    if (!result?.ok) return;

    dispatch({ type: 'CLEAR_RECOVERY_PROMPT' });
    if (!result.resumedTimer) return;
    const displayTask = task || buildTimerDisplayTask(result.resumedTimer, t('break_task_name'));
    dispatch({
      type: 'SET_TIMER_SESSION',
      restoredState: {
        timerId: result.resumedTimer.timerId.replace(/_break$/, ''),
        taskId: displayTask.id,
        taskHabitId: displayTask.habitId,
        taskName: displayTask.name,
        taskPriority: displayTask.priority,
        taskDate: displayTask.date,
        taskStartTime: displayTask.startTime,
        taskDurationMinutes: displayTask.durationMinutes,
        mode: 'break',
        remainingSeconds: Math.max(0, Math.ceil(result.resumedTimer.remaining / 1000)),
        isActive: Boolean(result.resumedTimer.isActive),
      },
    });
    // displayTask is only panel context; orphan recovery never creates a task.
    dispatch({ type: 'OPEN_TIMER_FOR_TASK', task: displayTask });
  }, [dispatch, recoveryPrompt.pending, t]);

  const handleRecoveryCompleteTask = useCallback(async () => {
    const pendingRecovery = recoveryPrompt.pending;
    if (!pendingRecovery) return;

    const task = buildTaskFromRecovery(pendingRecovery);
    const result = await electronIPC.resolveRecovery(pendingRecovery.recoveryId, 'complete');
    if (!result.ok) return;
    dispatch({ type: 'CLEAR_RECOVERY_PROMPT' });

    if (task) {
      await handleTaskComplete(task);
    }
  }, [dispatch, handleTaskComplete, recoveryPrompt.pending]);

  const handleRecoveryDismiss = useCallback(async () => {
    const pendingRecovery = recoveryPrompt.pending;
    if (!pendingRecovery) return;

    const result = await electronIPC.resolveRecovery(pendingRecovery.recoveryId, 'dismiss');
    if (!result.ok) return;
    dispatch({ type: 'CLEAR_RECOVERY_PROMPT' });
  }, [dispatch, recoveryPrompt.pending]);

  return {
    reopenExistingTimer,
    openCurrentSession,
    handleDirectFocus,
    toggleCurrentSession,
    completeCurrentSession,
    handleTaskComplete,
    clearTimerSession,
    closeTimer,
    setRestoredTimerState,
    openRecoveryPrompt,
    closeRecoveryPrompt,
    handleRecoveryResumeBreak,
    handleRecoveryCompleteTask,
    handleRecoveryDismiss,
  };
};
