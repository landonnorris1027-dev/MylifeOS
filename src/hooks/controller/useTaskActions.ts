import { Dispatch, MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { electronIPC } from '../../services/electronIPC';
import {
  addGoal,
  addManualTask,
  deleteTaskFromDay,
  reduceHabitQuota,
  updateTask,
} from '../../services/storage';
import {
  TIMELINE_INTERVAL_MINUTES,
  getOverlappingTasks,
  getTaskTimeLabel,
  isTaskStartInPastForDate,
  isTaskWithinDay,
} from '../../services/scheduling';
import { flushStorageWrites } from '../../services/storage/localStorageStore';
import { assertTaskInactive } from '../../services/taskActivity';
import type { TaskOperations } from '../../services/taskOperations';
import type { Task } from '../../types';
import {
  findStoredTimerTask,
  isRestoredSessionAlive,
  isTaskCompleted,
} from './timerSessionHelpers';
import type {
  AppControllerAction,
  TimerPanelState,
  Translate,
} from './types';

export interface UseTaskActionsOptions {
  t: Translate;
  selectedDate: string;
  dailyTasks: Task[] | undefined;
  intervalMinutes: typeof TIMELINE_INTERVAL_MINUTES;
  timerPanel: TimerPanelState;
  schedulingTask: Task | null;
  dispatch: Dispatch<AppControllerAction>;
  loadData: (date: string) => void;
  reportStorageError: (error: unknown) => void;
  operations: MutableRefObject<TaskOperations>;
  reopenExistingTimer: () => void;
}

export const useTaskActions = ({
  t,
  selectedDate,
  dailyTasks,
  intervalMinutes,
  timerPanel,
  schedulingTask,
  dispatch,
  loadData,
  reportStorageError,
  operations,
  reopenExistingTimer,
}: UseTaskActionsOptions) => {
  const [undoTask, setUndoTask] = useState<Task | null>(null);
  const undoTimeout = useRef<number | null>(null);

  const clearUndoTimeout = useCallback(() => {
    if (undoTimeout.current !== null) {
      window.clearTimeout(undoTimeout.current);
      undoTimeout.current = null;
    }
  }, []);

  useEffect(() => () => clearUndoTimeout(), [clearUndoTimeout]);

  const handleManualTaskCreate = useCallback((input: {
    name: string;
    priority?: Task['priority'];
    durationMinutes: number;
    goalName?: string;
    note?: string;
  }) => {
    try {
      const goal = input.goalName?.trim() ? addGoal(input.goalName) : null;
      const created = addManualTask(selectedDate, {
        name: input.name,
        priority: input.priority,
        durationMinutes: input.durationMinutes,
        goalId: goal?.id,
        note: input.note,
      });
      if (created) {
        dispatch({ type: 'SET_MANUAL_TASK_OPEN', isOpen: false });
        loadData(selectedDate);
      }
    } catch (error) {
      reportStorageError(error);
    }
  }, [dispatch, loadData, reportStorageError, selectedDate]);

  const openReschedule = useCallback((task: Task) => {
    if ((task.origin !== 'manual' && task.habitId) || !['inbox', 'scheduled'].includes(task.status)) return;
    dispatch({ type: 'SET_RESCHEDULING_TASK', task });
  }, [dispatch]);

  const closeReschedule = useCallback(() => dispatch({ type: 'SET_RESCHEDULING_TASK', task: null }), [dispatch]);

  const handleReschedule = useCallback(async (task: Task, date: string): Promise<boolean> => {
    try {
      const timers = await electronIPC.getActiveTimers(true);
      if (timers.some((timer) => timer.taskId === task.id)
        || timerPanel.task?.id === task.id
        || timerPanel.restoredState?.taskId === task.id) {
        dispatch({ type: 'OPEN_ALERT', message: t('reschedule_running') });
        return false;
      }
      await operations.current.reschedule([task], date);
      await flushStorageWrites();
      dispatch({ type: 'SET_SELECTED_DATE', date });
      loadData(date);
      return true;
    } catch (error) {
      console.error('Task reschedule failed', error);
      dispatch({ type: 'OPEN_ALERT', message: t('reschedule_failed') });
      return false;
    }
  }, [dispatch, loadData, operations, t, timerPanel.restoredState?.taskId, timerPanel.task?.id]);

  const handleTaskClick = useCallback((task: Task) => {
    if (isTaskCompleted(task)) return;
    if (task.status === 'inbox') {
      dispatch({ type: 'SET_SCHEDULING_TASK', task });
      return;
    }

    const restoredTimerState = timerPanel.restoredState;
    if (!restoredTimerState) {
      dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
      return;
    }

    void (async () => {
      const isSessionAlive = await isRestoredSessionAlive(restoredTimerState);
      if (isTaskCompleted(task)) return;
      if (!isSessionAlive) {
        dispatch({ type: 'SET_TIMER_SESSION', restoredState: null });
        dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
        return;
      }

      if (restoredTimerState.taskId !== task.id) {
        reopenExistingTimer();
        return;
      }

      dispatch({ type: 'OPEN_TIMER_FOR_TASK', task });
    })().catch(reportStorageError);
  }, [dispatch, reopenExistingTimer, reportStorageError, timerPanel.restoredState]);

  const scheduleTaskAtTime = useCallback(async (task: Task, startTime: string): Promise<boolean> => {
    if (isTaskStartInPastForDate(task.date, startTime, new Date(), intervalMinutes)) {
      dispatch({ type: 'OPEN_ALERT', message: t('schedule_past_time_message', { task: task.name, time: startTime }) });
      return false;
    }

    if (!isTaskWithinDay(startTime, task.durationMinutes)) {
      dispatch({ type: 'OPEN_ALERT', message: t('schedule_out_of_bounds_message', { task: task.name, time: startTime }) });
      return false;
    }

    const conflicts = getOverlappingTasks(dailyTasks || [], startTime, task.durationMinutes, task.id);
    if (conflicts.length > 0) {
      const conflictSummary = conflicts
        .slice(0, 3)
        .map((conflictTask) => `${conflictTask.name}${getTaskTimeLabel(conflictTask) ? ` (${getTaskTimeLabel(conflictTask)})` : ''}`)
        .join(', ');

      dispatch({
        type: 'OPEN_ALERT',
        message: t('schedule_conflict_message', {
          task: task.name,
          time: startTime,
          conflicts: conflictSummary,
        }),
      });
      return false;
    }

    try {
      await operations.current.change(task, { date: task.date, status: 'scheduled', startTime }, 'schedule');
      loadData(selectedDate);
      return true;
    } catch (error) {
      reportStorageError(error);
      return false;
    }
  }, [dailyTasks, dispatch, intervalMinutes, loadData, operations, reportStorageError, selectedDate, t]);

  const handleScheduleConfirm = useCallback(async (time: string) => {
    if (!schedulingTask) return;

    if (await scheduleTaskAtTime(schedulingTask, time)) {
      dispatch({ type: 'SET_SCHEDULING_TASK', task: null });
    }
  }, [dispatch, scheduleTaskAtTime, schedulingTask]);

  const handleTaskDropToTime = useCallback(async (taskId: string, time: string) => {
    const task = dailyTasks?.find((item) => item.id === taskId);
    if (!task || task.status !== 'inbox') return;
    await scheduleTaskAtTime(task, time);
  }, [dailyTasks, scheduleTaskAtTime]);

  const handleTaskDeleteToday = useCallback(async (taskId: string) => {
    const task = dailyTasks?.find((item) => item.id === taskId);
    if (!task) return false;

    try {
      const timers = await electronIPC.getActiveTimers(true);
      if (timers.some((timer) => timer.taskId === task.id)
        || timerPanel.task?.id === task.id
        || timerPanel.restoredState?.taskId === task.id) {
        dispatch({ type: 'OPEN_ALERT', message: t('task_running_action') });
        return false;
      }
      await operations.current.change(task, { date: task.date, status: 'deleted', startTime: undefined }, 'delete');
      loadData(selectedDate);
      clearUndoTimeout();
      setUndoTask(task);
      undoTimeout.current = window.setTimeout(() => {
        setUndoTask(null);
        undoTimeout.current = null;
      }, 10000);
      return true;
    } catch (error) {
      reportStorageError(error);
      return false;
    }
  }, [clearUndoTimeout, dailyTasks, dispatch, loadData, operations, reportStorageError, selectedDate, t, timerPanel.restoredState?.taskId, timerPanel.task?.id]);

  const handleUndoDelete = useCallback(async () => {
    if (!undoTask) return;
    try {
      const result = await operations.current.undo(undoTask.id);
      clearUndoTimeout();
      setUndoTask(null);
      loadData(selectedDate);
      dispatch({ type: 'OPEN_ALERT', message: t(result === 'inbox' ? 'undo_to_inbox' : 'undo_restored'), tone: 'success' });
    } catch (error) { reportStorageError(error); }
  }, [clearUndoTimeout, dispatch, loadData, operations, reportStorageError, selectedDate, t, undoTask]);

  const handleUndoTaskOperation = useCallback(async () => {
    try {
      const result = await operations.current.undo();
      clearUndoTimeout();
      setUndoTask(null);
      loadData(selectedDate);
      dispatch({ type: 'OPEN_ALERT', message: t(result === 'inbox' ? 'undo_to_inbox' : 'undo_restored'), tone: 'success' });
    } catch (error) { reportStorageError(error); }
  }, [clearUndoTimeout, dispatch, loadData, operations, reportStorageError, selectedDate, t]);

  const handleBatchReschedule = useCallback(async (tasks: Task[], date: string) => {
    try {
      await electronIPC.getActiveTimers(true);
      await operations.current.reschedule(tasks, date);
      loadData(selectedDate);
      return true;
    } catch (error) {
      reportStorageError(error);
      return false;
    }
  }, [loadData, operations, reportStorageError, selectedDate]);

  const handleTaskDeletePermanent = useCallback((taskId: string, habitId: string, confirmed = false) => {
    const remove = () => {
      const task = dailyTasks?.find((item) => item.id === taskId);
      if (!task) return false;
      try {
        assertTaskInactive(taskId);
        reduceHabitQuota(habitId);
        deleteTaskFromDay(taskId, task.date);
        loadData(selectedDate);
        return true;
      } catch (error) { reportStorageError(error); return false; }
    };
    if (confirmed) return remove();
    dispatch({
      type: 'OPEN_CONFIRM',
      message: t('confirm_permanent_delete'),
      onConfirm: () => {
        remove();
        dispatch({ type: 'CLOSE_CONFIRM' });
      },
    });
  }, [dailyTasks, dispatch, loadData, reportStorageError, selectedDate, t]);

  const handleTaskUnschedule = useCallback(async (task: Task) => {
    if (isTaskCompleted(task)) return;
    try {
      await operations.current.change(task, { date: task.date, status: 'inbox', startTime: undefined }, 'unschedule');
      loadData(selectedDate);
    } catch (error) { reportStorageError(error); }
  }, [loadData, operations, reportStorageError, selectedDate]);

  const handleTaskReviewSave = useCallback((task: Task, note: string, review: string) => {
    try {
      updateTask({
        ...(findStoredTimerTask(task.id, task.date) || task),
        note: note.trim() || undefined,
        review: review.trim() || undefined,
      });
      loadData(selectedDate);
    } catch (error) {
      reportStorageError(error);
    }
  }, [loadData, reportStorageError, selectedDate]);

  return {
    undoTask,
    handleManualTaskCreate,
    openReschedule,
    closeReschedule,
    handleReschedule,
    handleTaskClick,
    scheduleTaskAtTime,
    handleScheduleConfirm,
    handleTaskDropToTime,
    handleTaskDeleteToday,
    handleUndoDelete,
    handleUndoTaskOperation,
    handleBatchReschedule,
    handleTaskDeletePermanent,
    handleTaskUnschedule,
    handleTaskReviewSave,
  };
};
