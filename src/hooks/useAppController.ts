import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { electronIPC } from '../services/electronIPC';
import { getPlannerSettings, savePlannerSettings } from '../services/plannerSettings';
import {
  formatDateLocal,
  getDailyData,
  getTodayStr,
  initializeDay,
  parseDateLocal,
} from '../services/storage';
import {
  TIMELINE_INTERVAL_MINUTES,
  buildTimelineSlotsForMode,
  hasSchedulingConflict,
  isTaskStartInPastForDate,
  isTaskWithinDay,
} from '../services/scheduling';
import type { TimelineMode } from '../services/scheduling';
import { isStorageReadOnly } from '../services/storage/localStorageStore';
import { taskOperations } from '../services/taskOperations';
import type { Task } from '../types';
import { useTaskActions } from './controller/useTaskActions';
import { useTimerRecovery } from './controller/useTimerRecovery';
import type {
  AppControllerAction,
  AppControllerState,
  DayLoadSummary,
  ViewMode,
} from './controller/types';

export type { ViewMode };
export { buildTaskFromRecovery, buildTimerDisplayTask } from './controller/timerSessionHelpers';

const initialState: AppControllerState = {
  view: 'planner',
  selectedDate: getTodayStr(),
  dailyData: null,
  graphRefreshToken: 0,
  timelineMode: 'daytime',
  intervalMinutes: TIMELINE_INTERVAL_MINUTES,
  autoStartFocus: false,
  isHabitConfigOpen: false,
  isManualTaskOpen: false,
  isTaskSearchOpen: false,
  reschedulingTask: null,
  timerPanel: {
    task: null,
    restoredState: null,
  },
  recoveryPrompt: {
    pending: null,
    isOpen: false,
  },
  schedulingTask: null,
  reviewingTask: null,
  alertConfig: {
    isOpen: false,
    message: '',
  },
  confirmConfig: {
    isOpen: false,
    message: '',
    onConfirm: () => {},
  },
};

const appControllerReducer = (state: AppControllerState, action: AppControllerAction): AppControllerState => {
  switch (action.type) {
    case 'SET_INTERVAL': return { ...state, intervalMinutes: action.intervalMinutes };
    case 'SET_VIEW':
      return { ...state, view: action.view };
    case 'SET_SELECTED_DATE':
      return { ...state, selectedDate: action.date };
    case 'LOAD_DAY_DATA':
      return {
        ...state,
        dailyData: action.dailyData,
        graphRefreshToken: state.graphRefreshToken + 1,
      };
    case 'SET_TIMELINE_MODE':
      return { ...state, timelineMode: action.timelineMode };
    case 'SET_HABIT_CONFIG_OPEN':
      return { ...state, isHabitConfigOpen: action.isOpen };
    case 'SET_MANUAL_TASK_OPEN':
      return { ...state, isManualTaskOpen: action.isOpen };
    case 'SET_TASK_SEARCH_OPEN':
      return { ...state, isTaskSearchOpen: action.isOpen };
    case 'SET_RESCHEDULING_TASK':
      return { ...state, reschedulingTask: action.task };
    case 'OPEN_TIMER_FOR_TASK':
      return {
        ...state,
        autoStartFocus: Boolean(action.autoStart),
        timerPanel: {
          ...state.timerPanel,
          task: action.task,
        },
      };
    case 'SET_TIMER_SESSION':
      return {
        ...state,
        timerPanel: {
          ...state.timerPanel,
          restoredState: action.restoredState,
        },
      };
    case 'CLOSE_TIMER':
      return {
        ...state,
        timerPanel: {
          ...state.timerPanel,
          task: null,
        },
      };
    case 'OPEN_RECOVERY_PROMPT':
      return {
        ...state,
        recoveryPrompt: {
          pending: action.recovery,
          isOpen: true,
        },
      };
    case 'CLOSE_RECOVERY_PROMPT':
      return {
        ...state,
        recoveryPrompt: {
          ...state.recoveryPrompt,
          isOpen: false,
        },
      };
    case 'CLEAR_RECOVERY_PROMPT':
      return {
        ...state,
        recoveryPrompt: {
          pending: null,
          isOpen: false,
        },
      };
    case 'SET_SCHEDULING_TASK':
      return {
        ...state,
        schedulingTask: action.task,
      };
    case 'SET_REVIEWING_TASK':
      return {
        ...state,
        reviewingTask: action.task,
      };
    case 'OPEN_ALERT':
      return {
        ...state,
        alertConfig: {
          isOpen: true,
          message: action.message,
          title: action.title,
          tone: action.tone,
        },
      };
    case 'CLOSE_ALERT':
      return {
        ...state,
        alertConfig: {
          ...state.alertConfig,
          isOpen: false,
        },
      };
    case 'OPEN_CONFIRM':
      return {
        ...state,
        confirmConfig: {
          isOpen: true,
          message: action.message,
          onConfirm: action.onConfirm,
        },
      };
    case 'CLOSE_CONFIRM':
      return {
        ...state,
        confirmConfig: {
          ...state.confirmConfig,
          isOpen: false,
        },
      };
    default:
      return state;
  }
};

export const useAppController = () => {
  const { t } = useLanguage();
  const [state, dispatch] = useReducer(appControllerReducer, initialState);
  const operations = useRef(taskOperations);

  const reportStorageError = useCallback((error: unknown) => {
    console.error('Storage write failed', error);
    dispatch({ type: 'OPEN_ALERT', message: t('storage_write_failed') });
  }, [t]);

  useEffect(() => {
    return electronIPC.onStorageWriteError((failure) => {
      reportStorageError(new Error(failure.error || t('storage_write_failed')));
    });
  }, [reportStorageError, t]);

  const loadData = useCallback((date: string) => {
    try {
      const data = isStorageReadOnly() ? getDailyData(date) || { date, tasks: [] } : initializeDay(date);
      dispatch({ type: 'LOAD_DAY_DATA', dailyData: data });
    } catch (error) {
      reportStorageError(error);
    }
  }, [reportStorageError]);

  useEffect(() => {
    if (isStorageReadOnly()) return;
    try { const settings = savePlannerSettings(getPlannerSettings()); dispatch({ type: 'SET_INTERVAL', intervalMinutes: settings.intervalMinutes }); dispatch({ type: 'SET_TIMELINE_MODE', timelineMode: settings.timelineMode }); }
    catch (error) { reportStorageError(error); }
  }, [reportStorageError]);
  useEffect(() => { loadData(state.selectedDate); }, [loadData, state.selectedDate]);
  useEffect(() => {
    const refresh = () => {
      loadData(state.selectedDate);
      dispatch({ type: 'SET_TIMELINE_MODE', timelineMode: getPlannerSettings().timelineMode });
      dispatch({ type: 'SET_INTERVAL', intervalMinutes: getPlannerSettings().intervalMinutes });
    };
    window.addEventListener('mylifeos-storage-restored', refresh);
    return () => window.removeEventListener('mylifeos-storage-restored', refresh);
  }, [loadData, state.selectedDate]);

  const timerRecovery = useTimerRecovery({
    t,
    selectedDate: state.selectedDate,
    timerPanel: state.timerPanel,
    recoveryPrompt: state.recoveryPrompt,
    dispatch,
    loadData,
    reportStorageError,
  });

  const taskActions = useTaskActions({
    t,
    selectedDate: state.selectedDate,
    dailyTasks: state.dailyData?.tasks,
    intervalMinutes: state.intervalMinutes,
    timerPanel: state.timerPanel,
    schedulingTask: state.schedulingTask,
    dispatch,
    loadData,
    reportStorageError,
    operations,
    reopenExistingTimer: timerRecovery.reopenExistingTimer,
  });

  const setView = useCallback((view: ViewMode) => {
    dispatch({ type: 'SET_VIEW', view });
  }, []);

  const changeDate = useCallback((offset: number) => {
    const date = parseDateLocal(state.selectedDate);
    date.setDate(date.getDate() + offset);
    dispatch({ type: 'SET_SELECTED_DATE', date: formatDateLocal(date) });
  }, [state.selectedDate]);

  const goToToday = useCallback(() => {
    dispatch({ type: 'SET_SELECTED_DATE', date: getTodayStr() });
  }, []);

  const selectDate = useCallback((date: string) => {
    dispatch({ type: 'SET_SELECTED_DATE', date });
  }, []);

  const openHabitConfig = useCallback(() => {
    dispatch({ type: 'SET_HABIT_CONFIG_OPEN', isOpen: true });
  }, []);

  const closeHabitConfig = useCallback(() => {
    dispatch({ type: 'SET_HABIT_CONFIG_OPEN', isOpen: false });
  }, []);

  const setTimelineMode = useCallback((timelineMode: TimelineMode) => {
    try {
      savePlannerSettings({ timelineMode });
      dispatch({ type: 'SET_TIMELINE_MODE', timelineMode });
    } catch (error) {
      reportStorageError(error);
    }
  }, [reportStorageError]);

  const openManualTask = useCallback(() => {
    dispatch({ type: 'SET_MANUAL_TASK_OPEN', isOpen: true });
  }, []);

  const closeManualTask = useCallback(() => {
    dispatch({ type: 'SET_MANUAL_TASK_OPEN', isOpen: false });
  }, []);

  const openTaskSearch = useCallback(() => dispatch({ type: 'SET_TASK_SEARCH_OPEN', isOpen: true }), []);
  const closeTaskSearch = useCallback(() => dispatch({ type: 'SET_TASK_SEARCH_OPEN', isOpen: false }), []);
  const jumpToTask = useCallback((task: Task) => {
    dispatch({ type: 'SET_VIEW', view: 'planner' });
    dispatch({ type: 'SET_SELECTED_DATE', date: task.date });
    dispatch({ type: 'SET_TASK_SEARCH_OPEN', isOpen: false });
  }, []);

  const closeSchedulingModal = useCallback(() => {
    dispatch({ type: 'SET_SCHEDULING_TASK', task: null });
  }, []);

  const openTaskReview = useCallback((task: Task) => {
    dispatch({ type: 'SET_REVIEWING_TASK', task });
  }, []);

  const closeTaskReview = useCallback(() => {
    dispatch({ type: 'SET_REVIEWING_TASK', task: null });
  }, []);

  const closeAlert = useCallback(() => {
    dispatch({ type: 'CLOSE_ALERT' });
  }, []);

  const closeConfirm = useCallback(() => {
    dispatch({ type: 'CLOSE_CONFIRM' });
  }, []);

  const inboxTasks = useMemo(
    () => state.dailyData?.tasks.filter((task) => task.status === 'inbox') || [],
    [state.dailyData?.tasks],
  );

  const scheduledTasks = useMemo(
    () => state.dailyData?.tasks.filter((task) => task.status === 'scheduled' || task.status === 'completed') || [],
    [state.dailyData?.tasks],
  );

  const progressByPriority = useMemo(() => {
    return (['P1', 'P2', 'P3'] as const).reduce<Record<'P1' | 'P2' | 'P3', number>>((acc, priority) => {
      const relevantTasks = state.dailyData?.tasks.filter((task) => task.priority === priority && task.status !== 'deleted') || [];
      if (relevantTasks.length === 0) {
        acc[priority] = 0;
        return acc;
      }

      const completed = relevantTasks.filter((task) => task.status === 'completed').length;
      acc[priority] = Math.round((completed / relevantTasks.length) * 100);
      return acc;
    }, { P1: 0, P2: 0, P3: 0 });
  }, [state.dailyData?.tasks]);

  const dayLoadSummary = useMemo<DayLoadSummary>(() => {
    const visibleTasks = state.dailyData?.tasks.filter((task) => task.status !== 'deleted') || [];
    const inbox = visibleTasks.filter((task) => task.status === 'inbox');
    const scheduled = visibleTasks.filter((task) => task.status === 'scheduled');
    const completed = visibleTasks.filter((task) => task.status === 'completed');
    const timelineTasks = [...scheduled, ...completed];
    const freeSlots = buildTimelineSlotsForMode(state.timelineMode, state.intervalMinutes).filter((slot) => (
      !isTaskStartInPastForDate(state.selectedDate, slot.time, new Date(), state.intervalMinutes) &&
      isTaskWithinDay(slot.time, state.intervalMinutes) &&
      !hasSchedulingConflict(timelineTasks, slot.time, state.intervalMinutes)
    ));

    const inboxMinutes = inbox.reduce((sum, task) => sum + task.durationMinutes, 0);
    const freeTimelineMinutes = freeSlots.length * state.intervalMinutes;

    return {
      totalPlannedMinutes: visibleTasks.reduce((sum, task) => sum + task.durationMinutes, 0),
      inboxMinutes,
      scheduledMinutes: scheduled.reduce((sum, task) => sum + task.durationMinutes, 0),
      completedMinutes: completed.reduce((sum, task) => sum + (task.actualFocusMinutes ?? task.durationMinutes), 0),
      freeTimelineMinutes,
      isOverloaded: state.selectedDate === getTodayStr() && inboxMinutes > freeTimelineMinutes,
    };
  }, [state.dailyData?.tasks, state.selectedDate, state.timelineMode, state.intervalMinutes]);

  const formattedDate = useMemo(
    () => parseDateLocal(state.selectedDate).toLocaleDateString(t('date_locale'), {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    }),
    [state.selectedDate, t],
  );

  const setIntervalMinutes = useCallback((intervalMinutes: typeof TIMELINE_INTERVAL_MINUTES) => {
    try { savePlannerSettings({ intervalMinutes }); dispatch({ type: 'SET_INTERVAL', intervalMinutes }); }
    catch (error) { reportStorageError(error); }
  }, [reportStorageError]);

  return {
    state: {
      view: state.view,
      selectedDate: state.selectedDate,
      dailyData: state.dailyData,
      graphRefreshToken: state.graphRefreshToken,
      timelineMode: state.timelineMode,
      intervalMinutes: state.intervalMinutes,
      autoStartFocus: state.autoStartFocus,
      undoCount: operations.current.count,
      isHabitConfigOpen: state.isHabitConfigOpen,
      isManualTaskOpen: state.isManualTaskOpen,
      isTaskSearchOpen: state.isTaskSearchOpen,
      reschedulingTask: state.reschedulingTask,
      undoTask: taskActions.undoTask,
      activeTask: state.timerPanel.task,
      restoredTimerState: state.timerPanel.restoredState,
      pendingRecovery: state.recoveryPrompt.pending,
      isRecoveryModalOpen: state.recoveryPrompt.isOpen,
      schedulingTask: state.schedulingTask,
      reviewingTask: state.reviewingTask,
      alertConfig: state.alertConfig,
      confirmConfig: state.confirmConfig,
      isToday: state.selectedDate === getTodayStr(),
      inboxTasks,
      scheduledTasks,
      progressByPriority,
      dayLoadSummary,
      formattedDate,
    },
    actions: {
      setView,
      setIntervalMinutes,
      handleDirectFocus: timerRecovery.handleDirectFocus,
      toggleCurrentSession: timerRecovery.toggleCurrentSession,
      completeCurrentSession: timerRecovery.completeCurrentSession,
      openCurrentSession: timerRecovery.openCurrentSession,
      handleUndoTaskOperation: taskActions.handleUndoTaskOperation,
      handleBatchReschedule: taskActions.handleBatchReschedule,
      setTimelineMode,
      openHabitConfig,
      closeHabitConfig,
      openManualTask,
      closeManualTask,
      openTaskSearch,
      closeTaskSearch,
      jumpToTask,
      openReschedule: taskActions.openReschedule,
      closeReschedule: taskActions.closeReschedule,
      handleReschedule: taskActions.handleReschedule,
      handleUndoDelete: taskActions.handleUndoDelete,
      handleManualTaskCreate: taskActions.handleManualTaskCreate,
      loadData,
      changeDate,
      goToToday,
      selectDate,
      handleTaskClick: taskActions.handleTaskClick,
      closeSchedulingModal,
      openTaskReview,
      closeTaskReview,
      scheduleTaskAtTime: taskActions.scheduleTaskAtTime,
      handleScheduleConfirm: taskActions.handleScheduleConfirm,
      handleTaskDropToTime: taskActions.handleTaskDropToTime,
      handleTaskComplete: timerRecovery.handleTaskComplete,
      handleTaskDeleteToday: taskActions.handleTaskDeleteToday,
      handleTaskDeletePermanent: taskActions.handleTaskDeletePermanent,
      setRestoredTimerState: timerRecovery.setRestoredTimerState,
      clearTimerSession: timerRecovery.clearTimerSession,
      closeTimer: timerRecovery.closeTimer,
      openRecoveryPrompt: timerRecovery.openRecoveryPrompt,
      closeRecoveryPrompt: timerRecovery.closeRecoveryPrompt,
      handleRecoveryResumeBreak: timerRecovery.handleRecoveryResumeBreak,
      handleRecoveryCompleteTask: timerRecovery.handleRecoveryCompleteTask,
      handleRecoveryDismiss: timerRecovery.handleRecoveryDismiss,
      handleTaskUnschedule: taskActions.handleTaskUnschedule,
      handleTaskReviewSave: taskActions.handleTaskReviewSave,
      closeAlert,
      closeConfirm,
      reportStorageError,
    },
  };
};
