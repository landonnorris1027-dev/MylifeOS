import './ui-motion.css';
import './profile.css';
import './styles/h-redesign.css';
import './styles/w5c-desktop.css';
import SegmentedControl from './components/SegmentedControl';
import MotionScene from './components/MotionScene';
import BatchRescheduleModal from './components/BatchRescheduleModal';
import OnboardingGuide, { type OnboardingMode } from './components/OnboardingGuide';
import React from 'react';
import { Plus, Settings2, BarChart3, Inbox as InboxIcon, ChevronLeft, ChevronRight, Calendar, CalendarClock, User, Search, Timer, Undo2, MoreHorizontal, Clock, Contrast, RotateCcw, Play, Check, Sun, Moon } from 'lucide-react';
import { Priority, PRIORITY_STYLES, Task } from './types';
import type { TranslationKey } from './locales';
import { useLanguage } from './contexts/LanguageContext';

import TaskCard from './components/TaskCard';
import HabitConfig from './components/HabitConfig';
import PomodoroTimer from './components/PomodoroTimer';
import TimePickerModal from './components/TimePickerModal';
import ManualTaskModal from './components/ManualTaskModal';
import ContributionGraph from './components/ContributionGraph';
import ProfileStats from './components/ProfileStats';
import MobileProfileH from './components/MobileProfileH';
import MobileSettingsView from './components/MobileSettingsView';
import DesktopW5CWorkbench from './components/DesktopW5CWorkbench';
import DesktopSettingsView from './components/DesktopSettingsView';
import DesktopProfileW5C from './components/DesktopProfileW5C';
import AppearanceSheet from './components/AppearanceSheet';
import QuickNewSheet from './components/QuickNewSheet';
import QuickScheduleSheet from './components/QuickScheduleSheet';
import SlotPickSheet from './components/SlotPickSheet';
import AlertModal from './components/AlertModal';
import ConfirmModal from './components/ConfirmModal';
import RecoveryModal from './components/RecoveryModal';
import TaskReviewModal from './components/TaskReviewModal';
import CommandPalette from './components/CommandPalette';
import RescheduleModal from './components/RescheduleModal';
import { useAppController } from './hooks/useAppController';
import { useAppShortcuts } from './hooks/useAppShortcuts';
import { useIsMobile } from './hooks/useIsMobile';
import { useMotionScope, useTaskLayout } from './hooks/useMotionScope';
import { scrollToElement } from './hooks/useReducedMotion';
import ErrorBoundary from './components/ErrorBoundary';
import { DatePicker, Empty, Popover, PopoverContent, PopoverTrigger, Toaster, dismissToast, toast } from './ui';
import {
  buildGapTickMinutes,
  buildTimelineSegments,
  buildTimelineSlotsForMode,
  getFittingInboxTasks,
  getTaskTimeRange,
  isSlotCoveredByTask,
  minutesToTime,
} from './services/scheduling';
import { getHabits, updateTask } from './services/storage';
import { isAndroid } from './services/platform';
import { ThemePreference, applyTheme, readTheme, resolveTheme, watchSystemTheme, writeTheme } from './services/theme';
import { hasAnyUserData, shouldAutoOpenOnboarding, writeOnboardingState } from './services/onboardingSettings';
import { App as NativeApp } from '@capacitor/app';

const UNDO_TOAST_ID = 'undo-delete';
const SCHEDULE_UNDO_TOAST_ID = 'undo-schedule';

const PRIORITY_LABEL_KEYS: Record<Priority, TranslationKey> = {
  P1: 'p1_label',
  P2: 'p2_label',
  P3: 'p3_label',
};

export default function App() {
  const motionRef = useMotionScope();
  const isMobile = useIsMobile();
  const [batchOpen, setBatchOpen] = React.useState(false);
  const [fabMenuOpen, setFabMenuOpen] = React.useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [mobilePane, setMobilePane] = React.useState<'inbox' | 'timeline'>('timeline');
  const [mobileSettingsTab, setMobileSettingsTab] = React.useState(false);
  const [isAppearanceOpen, setAppearanceOpen] = React.useState(false);
  const [themePreference, setThemePreference] = React.useState<ThemePreference>(() => readTheme());
  const [isQuickNewOpen, setQuickNewOpen] = React.useState(false);
  const [quickNewTab, setQuickNewTab] = React.useState<'task' | 'habit'>('task');
  const [quickScheduleTask, setQuickScheduleTask] = React.useState<Task | null>(null);
  const [slotPickTime, setSlotPickTime] = React.useState<string | null>(null);
  const [foldedGaps, setFoldedGaps] = React.useState<Set<number>>(() => new Set());
  const [freshTaskId, setFreshTaskId] = React.useState<string | null>(null);
  const [isSettingsOpen, setSettingsOpen] = React.useState(false);
  const [onboardingOpen, setOnboardingOpen] = React.useState(false);
  const [onboardingMode, setOnboardingMode] = React.useState<OnboardingMode>('tour');
  const onboardingCheckedRef = React.useRef(false);
  const [selectedSearchTask, setSelectedSearchTask] = React.useState<Task | null>(null);
  const searchResultRef = React.useRef<HTMLDivElement>(null);
  const { t, language, setLanguage } = useLanguage();
  const { state, actions } = useAppController();
  const habitCount = React.useMemo(() => getHabits().length, [state.graphRefreshToken, state.isHabitConfigOpen]);
  // "Follow the system" has to keep working while the app is open, and the
  // settings panel is usually closed when the OS switches themes.
  React.useEffect(() => watchSystemTheme(applyTheme), []);
  React.useEffect(() => {
    if (isSettingsOpen) setThemePreference(readTheme());
  }, [isSettingsOpen]);
  React.useEffect(() => {
    if (!isMobile) {
      setMobileSettingsTab(false);
      setQuickScheduleTask(null);
      setSlotPickTime(null);
      setQuickNewOpen(false);
    }
  }, [isMobile]);
  React.useEffect(() => {
    if (!isAndroid()) return;
    const listener = NativeApp.addListener('backButton', () => {
      const dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')).find(element => element.getClientRects().length > 0 && !element.closest('[inert]'));
      if (dialog) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      else if (state.view !== 'planner') actions.setView('planner');
      else void NativeApp.minimizeApp();
    });
    return () => { void listener.then(handle => handle.remove()); };
  }, [state.view, actions.setView]);
  const jumpToCurrentTime = () => {
    actions.goToToday(); setMobilePane('timeline');
    window.setTimeout(() => {
      const now = new Date(); const minutes = now.getHours() * 60 + now.getMinutes();
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-timeline-time]'));
      const target = rows.reduce<HTMLElement | null>((nearest, row) => {
        const difference = (element: HTMLElement) => {
          const [hour, minute] = (element.dataset.timelineTime || '00:00').split(':').map(Number);
          return Math.abs(hour * 60 + minute - minutes);
        };
        return !nearest || difference(row) < difference(nearest) ? row : nearest;
      }, null);
      if (target) scrollToElement(target);
    }, 0);
  };
  const {
    view,
    selectedDate,
    graphRefreshToken,
    timelineMode,
    intervalMinutes,
    autoStartFocus,
    undoCount,
    isHabitConfigOpen,
    isManualTaskOpen,
    isTaskSearchOpen,
    reschedulingTask,
    undoTask,
    activeTask,
    restoredTimerState,
    pendingRecovery,
    isRecoveryModalOpen,
    schedulingTask,
    reviewingTask,
    alertConfig,
    confirmConfig,
    isToday,
    inboxTasks,
    scheduledTasks,
    progressByPriority,
    dayLoadSummary,
    formattedDate,
  } = state;
  const prevViewRef = React.useRef(view);
  React.useEffect(() => {
    if (prevViewRef.current === view) return;
    prevViewRef.current = view;
    if ((window.scrollY || document.documentElement.scrollTop) > 0 && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [view]);
  const {
    setView,
    setTimelineMode,
    setIntervalMinutes,
    handleDirectFocus,
    toggleCurrentSession,
    completeCurrentSession,
    openCurrentSession,
    handleUndoTaskOperation,
    handleBatchReschedule,
    openHabitConfig,
    closeHabitConfig,
    openManualTask,
    closeManualTask,
    openTaskSearch,
    closeTaskSearch,
    jumpToTask,
    openReschedule,
    closeReschedule,
    handleReschedule,
    handleUndoDelete,
    handleManualTaskCreate,
    setRestoredTimerState,
    loadData,
    changeDate,
    goToToday,
    selectDate,
    handleTaskClick,
    closeSchedulingModal,
    openTaskReview,
    closeTaskReview,
    scheduleTaskAtTime,
    handleScheduleConfirm,
    handleTaskDropToTime,
    handleTaskComplete,
    handleTaskDeleteToday,
    handleTaskDeletePermanent,
    closeTimer,
    openRecoveryPrompt,
    closeRecoveryPrompt,
    handleRecoveryResumeBreak,
    handleRecoveryCompleteTask,
    handleRecoveryDismiss,
    handleTaskUnschedule,
    handleTaskReviewSave,
    closeAlert,
    closeConfirm,
    reportStorageError,
  } = actions;

  useTaskLayout(motionRef, inboxTasks, scheduledTasks, `${view}:${selectedDate}:${mobilePane}`);
  const [mobileLiveSeconds, setMobileLiveSeconds] = React.useState(0);
  React.useEffect(() => {
    const base = restoredTimerState ? restoredTimerState.remainingSeconds : 0;
    setMobileLiveSeconds(base);
    if (!restoredTimerState?.isActive || base <= 0) return undefined;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setMobileLiveSeconds(Math.max(0, base - Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);
    return () => window.clearInterval(id);
  }, [restoredTimerState?.timerId, restoredTimerState?.mode, restoredTimerState?.remainingSeconds, restoredTimerState?.isActive]);
  const formatLiveMmSs = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs));
    return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
  };
  const formatHours = (minutes: number) => (minutes / 60).toFixed(1);
  const formatDurZh = (minutes: number) => {
    if (minutes < 60) return language === 'zh' ? `${minutes} 分钟` : `${minutes}m`;
    const h = Math.floor(minutes / 60);
    const r = minutes % 60;
    if (language === 'zh') return r ? `${h} 小时${String(r).padStart(2, '0')} 分` : `${h} 小时`;
    return r ? `${h}h ${r}m` : `${h}h`;
  };
  const priorityColorVar = (priority: Task['priority']) => {
    if (priority === 'P1') return 'var(--p1-solid)';
    if (priority === 'P2') return 'var(--p2-solid)';
    if (priority === 'P3') return 'var(--p3-solid)';
    return 'var(--pnone-solid)';
  };
  const timelineSlots = React.useMemo(() => {
    const slots = buildTimelineSlotsForMode(timelineMode, intervalMinutes);
    const seen = new Set(slots.map(slot => slot.time));
    for (const task of scheduledTasks) {
      if (task.startTime && !seen.has(task.startTime)) {
        seen.add(task.startTime); const [h, m] = task.startTime.split(':').map(Number);
        slots.push({ time: task.startTime, minutes: h * 60 + m });
      }
    }
    return slots
      .sort((a, b) => a.minutes - b.minutes)
      // Fix overlap bug on desktop too: never show an empty slot inside another task's duration
      .filter((slot) => {
        const hasTaskStartingHere = scheduledTasks.some((task) => task.startTime === slot.time);
        return hasTaskStartingHere || !isSlotCoveredByTask(scheduledTasks, slot.minutes);
      });
  }, [timelineMode, intervalMinutes, scheduledTasks]);
  const mobileSegments = React.useMemo(
    () => buildTimelineSegments(scheduledTasks, timelineMode, intervalMinutes),
    [scheduledTasks, timelineMode, intervalMinutes],
  );
  const mobileTotalVisible = inboxTasks.length + scheduledTasks.length;
  const mobileDoneCount = React.useMemo(
    () => scheduledTasks.filter((task) => task.status === 'completed').length,
    [scheduledTasks],
  );
  const mobileDonePct = mobileTotalVisible > 0 ? Math.round((mobileDoneCount * 100) / mobileTotalVisible) : 0;
  const mobileActiveInbox = inboxTasks;
  const mobileCompletedTasks = React.useMemo(
    () => scheduledTasks.filter((task) => task.status === 'completed'),
    [scheduledTasks],
  );
  const mobileFittingTasks = React.useMemo(() => {
    if (!slotPickTime) return [];
    return getFittingInboxTasks(inboxTasks, scheduledTasks, slotPickTime);
  }, [inboxTasks, scheduledTasks, slotPickTime]);

  const applyMobileSchedule = React.useCallback(async (task: Task, startTime: string) => {
    const ok = await scheduleTaskAtTime(task, startTime);
    if (!ok) return;
    const endTime = minutesToTime(getTaskTimeRange({ ...task, startTime }).end);
    setQuickScheduleTask(null);
    setSlotPickTime(null);
    setMobilePane('timeline');
    setFreshTaskId(task.id);
    toast({
      id: SCHEDULE_UNDO_TOAST_ID,
      message: language === 'zh' ? `已排入 ${startTime}–${endTime}` : `Scheduled ${startTime}–${endTime}`,
      tone: 'info',
      action: { label: language === 'zh' ? '撤销' : 'Undo', onClick: () => { void handleUndoTaskOperation(); } },
      duration: 5000,
      closeLabel: t('close'),
    });
    window.setTimeout(() => {
      setFreshTaskId((current) => (current === task.id ? null : current));
    }, 2400);
  }, [scheduleTaskAtTime, handleUndoTaskOperation, language, t]);

  const handleMobileUnschedule = React.useCallback(async (task: Task) => {
    setQuickScheduleTask(null);
    await handleTaskUnschedule(task);
    toast({
      id: SCHEDULE_UNDO_TOAST_ID,
      message: language === 'zh' ? '已移回待安排' : 'Moved to inbox',
      tone: 'info',
      action: { label: language === 'zh' ? '撤销' : 'Undo', onClick: () => { void handleUndoTaskOperation(); } },
      duration: 5000,
      closeLabel: t('close'),
    });
  }, [handleTaskUnschedule, handleUndoTaskOperation, language, t]);

  const handleMobileQuickToggleDone = React.useCallback((task: Task) => {
    try {
      if (task.status !== 'completed' && restoredTimerState && restoredTimerState.taskId === task.id && restoredTimerState.mode === 'focus' && !restoredTimerState.focusCompleted) {
        void completeCurrentSession(task);
        return;
      }
      if (task.status === 'completed') {
        updateTask({
          ...task,
          status: task.startTime ? 'scheduled' : 'inbox',
        });
      } else {
        updateTask({
          ...task,
          status: 'completed',
          actualFocusMinutes: task.actualFocusMinutes ?? task.durationMinutes,
        });
      }
      loadData(selectedDate);
    } catch (error) {
      reportStorageError(error);
    }
  }, [completeCurrentSession, loadData, reportStorageError, restoredTimerState, selectedDate]);

  const toggleGapFold = React.useCallback((gapStart: number) => {
    setFoldedGaps((prev) => {
      const next = new Set(prev);
      if (next.has(gapStart)) next.delete(gapStart);
      else next.add(gapStart);
      return next;
    });
  }, []);
  const handleDesktopThemeSelect = React.useCallback((pref: ThemePreference) => {
    writeTheme(pref);
    applyTheme(pref);
    setThemePreference(pref);
  }, []);
  const handleDesktopQuickToggleTheme = React.useCallback(() => {
    const resolved = resolveTheme(themePreference);
    const next: ThemePreference = resolved === 'dark' ? 'light' : 'dark';
    handleDesktopThemeSelect(next);
  }, [handleDesktopThemeSelect, themePreference]);
  const desktopResolvedTheme = resolveTheme(themePreference);
  const w5cTotalVisible = React.useMemo(
    () => (state.dailyData?.tasks || []).filter((task) => task.status !== 'deleted').length,
    [state.dailyData?.tasks],
  );
  const w5cDoneCount = React.useMemo(
    () => (state.dailyData?.tasks || []).filter((task) => task.status === 'completed').length,
    [state.dailyData?.tasks],
  );
  const w5cDonePct = w5cTotalVisible > 0 ? Math.round((w5cDoneCount * 100) / w5cTotalVisible) : 0;
  const w5cPendingMin = React.useMemo(
    () => inboxTasks.filter((task) => task.status !== 'completed' && task.status !== 'deleted').reduce((s, t) => s + t.durationMinutes, 0),
    [inboxTasks],
  );
  React.useEffect(() => {
    if (selectedSearchTask?.date !== selectedDate) return;
    if (searchResultRef.current) {
      scrollToElement(searchResultRef.current, 'start');
      searchResultRef.current.focus({ preventScroll: true });
    }
  }, [selectedDate, selectedSearchTask]);

  // Stable callbacks so memoized TaskCards don't re-render on every App render.
  const handleTaskCardClick = React.useCallback(
    (task: Parameters<typeof handleTaskClick>[0]) => handleTaskClick(task),
    [handleTaskClick],
  );
  const handleTaskDragStart = React.useCallback(
    (dragTask: { id: string }, event: React.DragEvent<HTMLDivElement>) => {
      event.dataTransfer.setData('text/plain', dragTask.id);
      event.dataTransfer.effectAllowed = 'move';
    },
    [],
  );

  // Local shortcuts (registered in the renderer, not via globalShortcut, so
  // they never shadow system-wide bindings). Escape for dialogs is handled by
  // useModalBehavior.
  // Auto-open the 6-step tour exactly once on a brand-new empty library.
  // Existing users upgrading with saved tasks/habits/sessions are never interrupted.
  React.useEffect(() => {
    if (onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;
    if (activeTask || restoredTimerState || pendingRecovery) return;
    if (shouldAutoOpenOnboarding(hasAnyUserData())) {
      setOnboardingMode('tour');
      setOnboardingOpen(true);
    }
  }, [activeTask, pendingRecovery, restoredTimerState]);

  const openOnboarding = React.useCallback((mode: OnboardingMode = 'tour') => {
    setOnboardingMode(mode);
    setOnboardingOpen(true);
  }, []);

  const closeOnboarding = React.useCallback((reason: 'completed' | 'skipped' | 'dismissed') => {
    setOnboardingOpen(false);
    if (onboardingMode === 'tour' && (reason === 'completed' || reason === 'skipped')) {
      writeOnboardingState(reason);
    }
  }, [onboardingMode]);

  const handleOnboardingNavigate = React.useCallback((targetView: 'planner' | 'profile') => {
    setMobileSettingsTab(false);
    setView(targetView);
  }, [setView]);

  useAppShortcuts({
    view,
    isModalOpen: Boolean(
      isHabitConfigOpen || isSettingsOpen || isTaskSearchOpen || isManualTaskOpen || activeTask
      || schedulingTask || reschedulingTask || reviewingTask || isRecoveryModalOpen
      || batchOpen || onboardingOpen || alertConfig.isOpen || confirmConfig.isOpen
    ),
    undoCount,
    setView,
    openManualTask,
    openTaskSearch,
    handleUndoTaskOperation,
    openCurrentSession,
  });

  // The controller owns the 10s undo window; the toast only mirrors it so the
  // queue, dismissal and hover-pause behaviour stay in one place.
  React.useEffect(() => {
    if (!undoTask) {
      dismissToast(UNDO_TOAST_ID);
      return;
    }
    toast({
      id: UNDO_TOAST_ID,
      message: undoTask.name,
      tone: 'info',
      action: { label: t('undo_delete'), onClick: () => { void handleUndoDelete(); } },
      assertive: true,
      duration: 0,
      closeLabel: t('close'),
    });
  }, [undoTask, handleUndoDelete, t]);

  return (
    <div ref={motionRef} className={`motion-ui min-h-screen pb-24 font-sans ${!isMobile ? 'w5c-shell' : ''} ${view === 'planner' && !mobileSettingsTab ? 'motion-shell' : 'bg-[var(--background)] text-[var(--foreground)]'} ${mobileSettingsTab || view === 'profile' ? 'is-no-fab' : ''}`}>
      <div className="safe-area-status-bar" aria-hidden="true" />
      {!isMobile && (
        <nav className="w5c-rail" aria-label={t('ui_navigation')}>
          <button
            type="button"
            className="w5c-rail-logo"
            aria-label={t('app_title')}
            onClick={() => { setMobileSettingsTab(false); setView('planner'); }}
          >
            <img src="./assets/icons/app-64.png" width={36} height={36} alt="" draggable={false} />
          </button>
          <button
            type="button"
            className={`w5c-rail-btn${!mobileSettingsTab && view === 'planner' ? ' is-active' : ''}`}
            aria-current={!mobileSettingsTab && view === 'planner' ? 'page' : undefined}
            onClick={() => { setMobileSettingsTab(false); setView('planner'); }}
          >
            <Calendar size={19} aria-hidden="true" />
            <span>{t('view_planner')}</span>
          </button>
          <button
            type="button"
            className={`w5c-rail-btn${!mobileSettingsTab && view === 'profile' ? ' is-active' : ''}`}
            aria-current={!mobileSettingsTab && view === 'profile' ? 'page' : undefined}
            onClick={() => { setMobileSettingsTab(false); setView('profile'); }}
          >
            <BarChart3 size={19} aria-hidden="true" />
            <span>{t('view_profile')}</span>
          </button>
          <button
            type="button"
            className={`w5c-rail-btn${mobileSettingsTab ? ' is-active' : ''}`}
            aria-current={mobileSettingsTab ? 'page' : undefined}
            onClick={() => setMobileSettingsTab(true)}
          >
            <Settings2 size={19} aria-hidden="true" />
            <span>{t('settings_title')}</span>
          </button>
          <div className="w5c-rail-spacer" />
          <button
            type="button"
            className="w5c-rail-btn"
            aria-label={t('theme_setting')}
            title={t('theme_setting')}
            onClick={handleDesktopQuickToggleTheme}
          >
            {desktopResolvedTheme === 'dark' ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
            <span>{desktopResolvedTheme === 'dark' ? (language === 'zh' ? '浅色' : 'Light') : (language === 'zh' ? '深色' : 'Dark')}</span>
          </button>
        </nav>
      )}
      <div className={!isMobile ? `w5c-workspace${mobileSettingsTab || view === 'profile' ? ' is-scroll' : ''}` : undefined}>
      {isMobile && (
      <header className="motion-topbar safe-area-sticky-top">
        <div className="motion-container motion-topbar-inner">
          <button type="button" className="motion-brand" onClick={() => setView('planner')} aria-label={t('app_title')}>
            <img className="motion-brand-mark" src="./assets/icons/app-64.png" width={36} height={36} alt="" draggable={false} />
            <span>{t('app_title')}</span>
          </button>
          <SegmentedControl className="motion-main-nav" kind="navigation" label={t('ui_navigation')} value={view}
            options={[{value:'planner',label:t('view_planner')},{value:'profile',label:t('view_profile')}]}
            onChange={value => setView(value as 'planner' | 'profile')} />
          <div className="motion-header-actions">
            <button type="button" onClick={openTaskSearch} className="motion-button motion-quiet" aria-label={t('task_search_title')} title={t('task_search_title')}>
              <Search size={17} /><span className="motion-tool-label">{t('task_search_title')}</span><kbd className="motion-shortcut">Ctrl K</kbd>
            </button>
            <button type="button" className="motion-button motion-quiet" onClick={() => { try { setLanguage(language === 'en' ? 'zh' : 'en'); } catch(error) { reportStorageError(error); } }}
              title={t('switch_language')} aria-label={t('switch_language')}>{language === 'en' ? '中文' : 'EN'}</button>
            <button type="button" className="motion-button motion-quiet mobile-topbar-theme" onClick={() => {
              const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : readTheme() === 'dark' ? 'dark' : 'light';
              const next = current === 'dark' ? 'light' : 'dark';
              writeTheme(next);
              applyTheme(next);
            }} title={t('theme_setting')} aria-label={t('theme_setting')}><Contrast size={18} /></button>
            <button type="button" className="motion-button motion-quiet motion-desktop-only-tool" onClick={openHabitConfig} title={t('config_habits')} aria-label={t('config_habits')}>
              <Settings2 size={17} /><span className="motion-tool-label">{t('mobile_nav_habits')}</span>
            </button>
            <button type="button" className="motion-button motion-quiet motion-desktop-only-tool" onClick={() => setSettingsOpen(true)} title={t('settings_title')} aria-label={t('settings_title')}>
              <User size={17} /><span className="motion-tool-label">{t('settings_title')}</span>
            </button>
            {view === 'planner' && <button type="button" onClick={openManualTask} className="motion-button motion-primary motion-create-task" aria-label={t('ui_new_task')} title={t('ui_new_task')}><Plus size={17} aria-hidden="true"/><span className="motion-create-label">{t('ui_new_task')}</span></button>}
          </div>
        </div>
      </header>
      )}
      {!isMobile && view === 'planner' && !mobileSettingsTab && (
        <>
          {pendingRecovery && !isRecoveryModalOpen && (
            <button type="button" className="motion-recovery-entry" onClick={openRecoveryPrompt}>
              {t('recovery_reopen')}
            </button>
          )}
          <div className="w5c-subbar">
            <div className="w5c-sub-left">
              <h1 className="w5c-date-title" key={selectedDate}>{formattedDate}</h1>
              <div className="w5c-date-nav">
                <button type="button" onClick={() => changeDate(-1)} aria-label={t('ui_previous_day')}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <button type="button" className="w5c-today-pill" onClick={goToToday} aria-pressed={isToday}>
                  {t('today_btn')}
                </button>
                <button type="button" onClick={() => changeDate(1)} aria-label={t('ui_next_day')}>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
              <div className="w5c-kpi-inline">
                <span>
                  {language === 'zh' ? '已完成 ' : 'Done '}
                  <b>{w5cDoneCount}/{w5cTotalVisible}</b>
                </span>
                <div className="w5c-mini-prog" aria-hidden="true">
                  <i style={{ width: `${w5cDonePct}%` }} />
                </div>
                <span className="w5c-hide-1024">
                  {language === 'zh' ? '待排 ' : 'Inbox '}
                  <b>{w5cPendingMin}m</b>
                </span>
                <span className="w5c-hide-1024" aria-hidden="true" style={{ opacity: 0.4 }}>|</span>
                <span className="w5c-hide-1024">
                  {language === 'zh' ? '时段 ' : 'Range '}
                  <b>{timelineMode === 'fullDay' ? '00:00–24:00' : '08:00–22:00'}</b>
                </span>
              </div>
            </div>
            <div className="w5c-sub-right">
              <button
                type="button"
                className="w5c-search-pill"
                onClick={openTaskSearch}
                aria-label={t('task_search_title')}
                title={t('task_search_title')}
              >
                <span className="w5c-search-pill-left">
                  <Search size={14} aria-hidden="true" />
                  <span>{language === 'zh' ? '搜索' : 'Search'}</span>
                </span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                type="button"
                className="w5c-undo-btn"
                disabled={!undoCount}
                onClick={() => void handleUndoTaskOperation()}
                aria-label={t('ui_undo')}
                title={t('ui_undo')}
              >
                <Undo2 size={14} aria-hidden="true" />
                <span>{t('ui_undo')}</span>
                <span className="w5c-undo-count">{undoCount}/20</span>
              </button>
            </div>
          </div>
          {dayLoadSummary.isOverloaded && (
            <p role="status" className="w5c-overload-banner">
              {t('today_load_overloaded', { inbox: formatHours(dayLoadSummary.inboxMinutes), free: formatHours(dayLoadSummary.freeTimelineMinutes) })}
            </p>
          )}
        </>
      )}
      {isMobile && view === 'planner' && !mobileSettingsTab && <div className="motion-container">
        {pendingRecovery && !isRecoveryModalOpen && <button type="button" className="motion-recovery-entry" onClick={openRecoveryPrompt}>{t('recovery_reopen')}</button>}
        {isMobile ? (
          <div className="h-planner-head">
            <div className="h-planner-head-top">
              <div>
                <p className="h-eyebrow">{formattedDate}</p>
                <h1 className="h-planner-title">{language === 'zh' ? '每日计划' : 'Daily plan'}</h1>
              </div>
              <div className="h-date-arrows">
                <button type="button" onClick={() => changeDate(-1)} aria-label={t('ui_previous_day')}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <DatePicker
                  value={selectedDate}
                  required
                  allowClear={false}
                  unstyled
                  ariaLabel={t('select_date')}
                  title={t('select_date')}
                  onChange={(next) => { if (next) selectDate(next); }}
                >
                  <Calendar size={15} aria-hidden="true" />
                </DatePicker>
                <button type="button" onClick={() => changeDate(1)} aria-label={t('ui_next_day')}>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="h-summary-row">
              <span>
                {language === 'zh' ? '已完成 ' : 'Completed '}
                <strong>{mobileDoneCount} / {mobileTotalVisible}</strong>
                {language === 'zh' ? ' 项' : ''}
              </span>
              <span>
                {language === 'zh'
                  ? `待安排 ${dayLoadSummary.inboxMinutes} 分钟`
                  : `${dayLoadSummary.inboxMinutes}m unscheduled`}
              </span>
            </div>
            <div className="h-summary-track" aria-hidden="true">
              <i style={{ width: `${mobileDonePct}%` }} />
            </div>
            {restoredTimerState && !activeTask && !(restoredTimerState.mode === 'focus' && restoredTimerState.focusCompleted) && (
              <button
                type="button"
                className="h-live-session-pill"
                onClick={() => void openCurrentSession()}
                aria-label={language === 'zh' ? '回到当前计时' : 'Return to active timer'}
              >
                <span className={`h-live-dot${restoredTimerState.isActive ? ' is-running' : ''}`} aria-hidden="true" />
                <span className="h-live-name">
                  {restoredTimerState.mode === 'break'
                    ? (language === 'zh' ? '休息' : 'Break')
                    : restoredTimerState.taskName}
                </span>
                <span className="h-live-clock">{formatLiveMmSs(mobileLiveSeconds)}</span>
              </button>
            )}
          </div>
        ) : (
        <div className="mobile-planner-header">
          <div className="mobile-date-bar">
            <div className="mobile-date-pill">
              <button type="button" onClick={() => changeDate(-1)} aria-label={t('ui_previous_day')}>
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <DatePicker
                value={selectedDate}
                required
                allowClear={false}
                unstyled
                className="mobile-date-main"
                ariaLabel={t('select_date')}
                title={t('select_date')}
                onChange={(next) => { if (next) selectDate(next); }}
              >
                {isToday && <span className="mobile-today-dot" aria-hidden="true" />}
                <span>{formattedDate}</span>
              </DatePicker>
              <button type="button" onClick={() => changeDate(1)} aria-label={t('ui_next_day')}>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
            <Popover open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
              <PopoverTrigger asChild>
                <button type="button" className="mobile-more-chip" aria-label={t('more_actions')} title={t('more_actions')}>
                  <MoreHorizontal size={19} aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="mobile-planner-popover" aria-label={t('more_actions')}>
                <button
                  type="button"
                  className="mobile-pop-item"
                  onClick={() => { setMoreMenuOpen(false); setTimelineMode(timelineMode === 'daytime' ? 'fullDay' : 'daytime'); }}
                >
                  <span>{language === 'zh' ? '显示时段' : 'Timeline range'}</span>
                  <small>{t(timelineMode === 'daytime' ? 'timeline_mode_daytime' : 'timeline_mode_full_day')} ▾</small>
                </button>
                <div className="mobile-pop-item" aria-label={t('ui_schedule_interval')}>
                  <span>{t('ui_schedule_interval')}</span>
                  <small>30 {t('minute_unit_short')}</small>
                </div>
                {!isToday && (
                  <button type="button" className="mobile-pop-item" onClick={() => { setMoreMenuOpen(false); goToToday(); }}>
                    <span>{t('today_btn')}</span>
                    <small>→</small>
                  </button>
                )}
                <button type="button" disabled={!undoCount} className="mobile-pop-item" onClick={() => { setMoreMenuOpen(false); void handleUndoTaskOperation(); }}>
                  <span>{t('ui_undo')}</span>
                  <small>{undoCount}/20</small>
                </button>
                <button type="button" className="mobile-pop-item" onClick={() => { setMoreMenuOpen(false); setBatchOpen(true); }}>
                  <span>{t('ui_batch_reschedule')}</span>
                  <small>→</small>
                </button>
                <button type="button" className="mobile-pop-item" onClick={() => { setMoreMenuOpen(false); void openCurrentSession(); }}>
                  <span>{t('ui_current_session')}</span>
                  <small>→</small>
                </button>
              </PopoverContent>
            </Popover>
          </div>
          <div className={`mobile-load-strip ${dayLoadSummary.isOverloaded ? 'is-overloaded' : ''}`}>
            <span>
              <strong>{formatHours(dayLoadSummary.totalPlannedMinutes)}{language === 'zh' ? 'h' : 'h'}</strong>
              {' / '}
              {formatHours(dayLoadSummary.freeTimelineMinutes)}h {t('today_load_free')}
            </span>
            <div className="mobile-mini-track" aria-hidden="true">
              <i style={{ width: `${Math.min(100, progressByPriority.P1 * 0.45)}%`, background: 'var(--p1-solid)' }} />
              <i style={{ width: `${Math.min(100, progressByPriority.P2 * 0.35)}%`, background: 'var(--p2-solid)' }} />
              <i style={{ width: `${Math.min(100, progressByPriority.P3 * 0.2)}%`, background: 'var(--p3-solid)' }} />
            </div>
            <span>{inboxTasks.length + scheduledTasks.length} {language === 'zh' ? '项任务' : 'tasks'}</span>
          </div>
        </div>
        )}
        <section className="motion-overview" aria-label={t('today_load_title')}>
          <div className="motion-page-title"><p>{t('ui_daily_plan')}</p><h1 key={selectedDate}>{formattedDate}</h1></div>
          <div className={`motion-load ${dayLoadSummary.isOverloaded ? 'is-overloaded' : ''}`}>
            <div><strong>{formatHours(dayLoadSummary.totalPlannedMinutes)}<small>{t('hours_suffix')}</small></strong><span>{t('today_load_planned')}</span></div>
            <div><strong>{formatHours(dayLoadSummary.freeTimelineMinutes)}<small>{t('hours_suffix')}</small></strong><span>{t('today_load_free')}</span></div>
          </div>
          <div className="motion-priorities">
            {(['P1','P2','P3'] as const).map(priority => <div key={priority} className={`motion-priority-progress priority-${priority}`}>
              <div><span>{t(PRIORITY_LABEL_KEYS[priority])}</span><span>{progressByPriority[priority]}%</span></div>
              <div className="motion-progress-track"><span className={PRIORITY_STYLES[priority].accent} style={{width:`${progressByPriority[priority]}%`}} /></div>
            </div>)}
          </div>
        </section>
        {dayLoadSummary.isOverloaded && <p role="status" className="motion-overload-note">{t('today_load_overloaded', {inbox:formatHours(dayLoadSummary.inboxMinutes),free:formatHours(dayLoadSummary.freeTimelineMinutes)})}</p>}
        <div className="motion-planner-toolbar">
          <div className="motion-date-tools">
            <button type="button" className="motion-icon-button" onClick={() => changeDate(-7)} title={t('previous_week')} aria-label={`−7 ${t('previous_week')}`}>−7</button>
            <button type="button" className="motion-icon-button" onClick={() => changeDate(-1)} aria-label={t('ui_previous_day')}><ChevronLeft size={17}/></button>
            <DatePicker
              value={selectedDate}
              required
              allowClear={false}
              unstyled
              className="motion-date-input"
              ariaLabel={t('select_date')}
              title={t('select_date')}
              onChange={(next) => { if (next) selectDate(next); }}
            >
              <span>{selectedDate}</span>
            </DatePicker>
            <button type="button" className="motion-icon-button" onClick={() => changeDate(1)} aria-label={t('ui_next_day')}><ChevronRight size={17}/></button>
            <button type="button" className="motion-icon-button" onClick={() => changeDate(7)} title={t('next_week')} aria-label={`+7 ${t('next_week')}`}>+7</button>
            <button type="button" onClick={goToToday} className="motion-button motion-today" aria-pressed={isToday}>{t('today_btn')}</button>
          </div>
          <div className="motion-schedule-tools">
            <SegmentedControl label={t('timeline')} value={timelineMode} options={[{value:'daytime',label:t('timeline_mode_daytime')},{value:'fullDay',label:t('timeline_mode_full_day')}]}
              onChange={value => setTimelineMode(value as 'daytime' | 'fullDay')} />
            <label className="motion-interval-label">{t('ui_schedule_interval')}<select value={intervalMinutes} onChange={() => setIntervalMinutes(30)}><option value={30}>30 {t('minute_unit_short')}</option></select></label>
          </div>
        </div>
        <div className="motion-operation-toolbar">
          <button type="button" className="motion-button motion-quiet" onClick={() => void openCurrentSession()}><Timer size={16}/>{t('ui_current_session')}<kbd className="motion-shortcut">Ctrl J</kbd></button>
          <button type="button" disabled={!undoCount} className="motion-button motion-quiet" onClick={() => void handleUndoTaskOperation()}><Undo2 size={16}/>{t('ui_undo')}<span className="motion-count">{undoCount}/20</span></button>
          <button type="button" className="motion-button motion-quiet" onClick={() => setBatchOpen(true)}><Calendar size={16}/>{t('ui_batch_reschedule')}</button>
          <Popover>
            <PopoverTrigger asChild>
              <button type="button" className="motion-shortcut-trigger">{t('ui_shortcuts')}</button>
            </PopoverTrigger>
            <PopoverContent align="end" aria-label={t('ui_shortcuts')}>
              <dl className="ui-shortcut-list">
                <div><dt><kbd className="motion-shortcut">N</kbd></dt><dd>{t('ui_new_task')}</dd></div>
                <div><dt><kbd className="motion-shortcut">Ctrl K</kbd></dt><dd>{t('task_search_title')}</dd></div>
                <div><dt><kbd className="motion-shortcut">Ctrl J</kbd></dt><dd>{t('ui_current_session')}</dd></div>
                <div><dt><kbd className="motion-shortcut">Ctrl Z</kbd></dt><dd>{t('ui_undo')}</dd></div>
                <div><dt><kbd className="motion-shortcut">Ctrl 1 / 2</kbd></dt><dd>{t('view_planner')} / {t('view_profile')}</dd></div>
                <div><dt><kbd className="motion-shortcut">Esc</kbd></dt><dd>{t('close')}</dd></div>
              </dl>
            </PopoverContent>
          </Popover>
        </div>
      </div>}

      <main className="motion-container">
        <MotionScene sceneKey={`${view}:${view === 'planner' ? selectedDate : ''}`}>
        {selectedSearchTask?.date === selectedDate && (
          <div ref={searchResultRef} tabIndex={-1} className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-blue-700">{t('task_search_title')}</p>
                <p className="mt-1 font-semibold text-gray-900">{selectedSearchTask.name}</p>
                <p className="text-xs text-gray-600">{selectedSearchTask.date} · {selectedSearchTask.startTime || t(`task_status_${selectedSearchTask.status}`)}</p>
              </div>
              <button type="button" onClick={() => setSelectedSearchTask(null)} aria-label={t('close')} className="rounded px-2 py-1 text-sm text-gray-600 hover:bg-blue-100">{t('close')}</button>
            </div>
            {selectedSearchTask.note && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{selectedSearchTask.note}</p>}
            {selectedSearchTask.review && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{selectedSearchTask.review}</p>}
          </div>
        )}
        <ErrorBoundary
          title={t('page_section_unavailable_title')}
          message={t('page_section_unavailable_message')}
          resetLabel={t('reload_section')}
          className="bg-transparent"
        >
        {mobileSettingsTab ? (
          isMobile ? (
            <MobileSettingsView
              habitCount={habitCount}
              dateEyebrow={formattedDate}
              themePreference={themePreference}
              onAddHabit={() => { setQuickNewTab('habit'); setQuickNewOpen(true); }}
              onManageHabits={openHabitConfig}
              onOpenAppearance={() => setAppearanceOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenOnboarding={() => openOnboarding('tour')}
              onOpenDataGuide={() => openOnboarding('data')}
            />
          ) : (
            <DesktopSettingsView
              dateEyebrow={formattedDate}
              themePreference={themePreference}
              refreshToken={state.graphRefreshToken + (state.isHabitConfigOpen ? 1 : 0) + (isSettingsOpen ? 1 : 0)}
              onChangeTheme={handleDesktopThemeSelect}
              onAddHabit={() => { setQuickNewTab('habit'); setQuickNewOpen(true); }}
              onOpenHabits={openHabitConfig}
              onOpenSettingsDialog={() => setSettingsOpen(true)}
              onChangeLanguage={() => {
                try { setLanguage(language === 'en' ? 'zh' : 'en'); } catch (error) { reportStorageError(error); }
              }}
              onOpenOnboarding={() => openOnboarding('tour')}
              onOpenDataGuide={() => openOnboarding('data')}
            />
          )
        ) : view === 'profile' ? (
          isMobile ? (
            <MobileProfileH refreshToken={graphRefreshToken} onOpenDataGuide={() => openOnboarding('data')} />
          ) : (
            <ErrorBoundary
              title={t('stats_unavailable_title')}
              message={t('stats_unavailable_message')}
              resetLabel={t('reload_stats')}
            >
              <DesktopProfileW5C refreshToken={graphRefreshToken} onOpenDataGuide={() => openOnboarding('data')} />
            </ErrorBoundary>
          )
        ) : isMobile ? (
          <div>
            <div className="h-pane-switch" role="group" aria-label={t('ui_mobile_view')}>
              <button
                type="button"
                aria-pressed={mobilePane === 'inbox'}
                onClick={() => setMobilePane('inbox')}
              >
                <InboxIcon size={15} aria-hidden="true" />
                <span>{language === 'zh' ? `待安排 ${mobileActiveInbox.length}` : `Inbox ${mobileActiveInbox.length}`}</span>
              </button>
              <button
                type="button"
                aria-pressed={mobilePane === 'timeline'}
                onClick={() => setMobilePane('timeline')}
              >
                <Clock size={15} aria-hidden="true" />
                <span>{language === 'zh' ? `时间线 ${scheduledTasks.length}` : `Timeline ${scheduledTasks.length}`}</span>
              </button>
            </div>

            {mobilePane === 'inbox' ? (
              <div>
                <section className="h-inbox-panel">
                  <div className="h-inbox-head">
                    <h2>
                      <InboxIcon size={16} aria-hidden="true" />
                      {language === 'zh' ? '待安排' : 'Inbox'}
                      <span className="h-inbox-count">{mobileActiveInbox.length}</span>
                    </h2>
                  </div>
                  {mobileActiveInbox.length === 0 ? (
                    <Empty title={language === 'zh' ? '任务都排好啦' : 'Everything is scheduled'} />
                  ) : (
                    mobileActiveInbox.map((task) => (
                      <div key={task.id} className="h-inbox-row" data-task-id={task.id}>
                        <i className="h-edge" style={{ background: priorityColorVar(task.priority) }} aria-hidden="true" />
                        <div className="h-inbox-body">
                          <b>{task.name}</b>
                          <small>
                            {task.durationMinutes} {language === 'zh' ? '分钟' : 'min'} · {task.priority === 'none' ? (language === 'zh' ? '临时' : 'One-time') : task.priority}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="h-sched-pill"
                          onClick={() => setQuickScheduleTask(task)}
                        >
                          <CalendarClock size={13} aria-hidden="true" />
                          {language === 'zh' ? '排期' : 'Schedule'}
                        </button>
                        <div className="h-pops">
                          {isToday && (
                            <button
                              type="button"
                              className="h-pop-play"
                              aria-label={t('start_focus')}
                              onClick={() => void handleDirectFocus(task)}
                            >
                              <Play size={14} fill="currentColor" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="h-pop-done"
                            aria-label={language === 'zh' ? '标记完成' : 'Mark complete'}
                            onClick={() => handleMobileQuickToggleDone(task)}
                          >
                            <Check size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </section>

                {mobileCompletedTasks.length > 0 && (
                  <section className="h-inbox-panel h-inbox-done-section">
                    <div className="h-inbox-head">
                      <h2>
                        {language === 'zh' ? '已完成' : 'Completed'}
                        <span className="h-inbox-count">{mobileCompletedTasks.length}</span>
                      </h2>
                    </div>
                    {mobileCompletedTasks.map((task) => (
                      <div key={task.id} className="h-inbox-row" data-task-id={task.id}>
                        <i className="h-edge" style={{ background: priorityColorVar(task.priority) }} aria-hidden="true" />
                        <div className="h-inbox-body">
                          <b className="is-muted">{task.name}</b>
                          <small>
                            {task.durationMinutes} {language === 'zh' ? '分钟' : 'min'} · {task.priority === 'none' ? (language === 'zh' ? '临时' : 'One-time') : task.priority}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="h-pop-done is-checked"
                          aria-label={language === 'zh' ? '恢复任务' : 'Undo complete'}
                          onClick={() => handleMobileQuickToggleDone(task)}
                        >
                          <Undo2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </section>
                )}
              </div>
            ) : (
              <div>
                {mobileActiveInbox.length > 0 && (
                  <div className="h-queue-bar" aria-label={language === 'zh' ? '待安排速览' : 'Quick queue'}>
                    <span className="h-queue-label">{language === 'zh' ? '待排' : 'Queue'}</span>
                    {mobileActiveInbox.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        className="h-qchip"
                        onClick={() => setQuickScheduleTask(task)}
                      >
                        <i style={{ background: priorityColorVar(task.priority) }} aria-hidden="true" />
                        <span>{task.name}</span>
                        <small>{task.durationMinutes}m</small>
                      </button>
                    ))}
                  </div>
                )}

                <section className="h-tl-panel">
                  {mobileSegments.map((seg) => {
                    if (seg.kind === 'task') {
                      const task = seg.task;
                      const isDone = task.status === 'completed';
                      const startLabel = minutesToTime(seg.startMinutes);
                      const endLabel = minutesToTime(seg.endMinutes);
                      return (
                        <div
                          key={`t-${task.id}`}
                          data-task-id={task.id}
                          className={`h-ptask priority-${task.priority}${freshTaskId === task.id ? ' is-fresh' : ''}${isDone ? ' is-done' : ''}`}
                        >
                          <button
                            type="button"
                            className="h-ptask-main"
                            onClick={() => { if (!isDone) setQuickScheduleTask(task); }}
                            aria-label={language === 'zh' ? `调整 ${task.name} 的时间` : `Reschedule ${task.name}`}
                          >
                            <i className="h-edge" style={{ background: priorityColorVar(task.priority) }} aria-hidden="true" />
                            <span className="h-ptask-time">
                              {startLabel}
                              <small>{endLabel}</small>
                            </span>
                            <span className="h-ptask-body">
                              <b>{task.name}</b>
                              <small>
                                {task.durationMinutes} {language === 'zh' ? '分钟' : 'min'} · {task.priority === 'none' ? (language === 'zh' ? '临时' : 'One-time') : task.priority}
                              </small>
                            </span>
                          </button>
                          <div className="h-pops">
                            {isToday && !isDone && (
                              <button
                                type="button"
                                className="h-pop-play"
                                aria-label={t('start_focus')}
                                onClick={() => void handleDirectFocus(task)}
                              >
                                <Play size={14} fill="currentColor" aria-hidden="true" />
                              </button>
                            )}
                            <button
                              type="button"
                              className={`h-pop-done${isDone ? ' is-checked' : ''}`}
                              aria-label={isDone ? (language === 'zh' ? '恢复任务' : 'Undo complete') : (language === 'zh' ? '标记完成' : 'Mark complete')}
                              onClick={() => handleMobileQuickToggleDone(task)}
                            >
                              <Check size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const isLong = seg.durationMinutes >= 60;
                    const isFolded = isLong && foldedGaps.has(seg.startMinutes);
                    if (isFolded) {
                      return (
                        <button
                          key={`g-${seg.startMinutes}`}
                          type="button"
                          className="h-gap-fold"
                          onClick={() => toggleGapFold(seg.startMinutes)}
                        >
                          <span>
                            {minutesToTime(seg.startMinutes)} – {minutesToTime(seg.endMinutes)}{' '}
                            {language === 'zh' ? `空闲 ${formatDurZh(seg.durationMinutes)}` : `Free ${formatDurZh(seg.durationMinutes)}`}
                          </span>
                          <small>{language === 'zh' ? '展开 ▾' : 'Expand ▾'}</small>
                        </button>
                      );
                    }

                    const ticks = buildGapTickMinutes(seg.startMinutes, seg.endMinutes, intervalMinutes);
                    const dayEndMin = (23 + 1) * 60;
                    return (
                      <React.Fragment key={`g-${seg.startMinutes}`}>
                        {isLong && (
                          <div className="h-gap-head">
                            <span>
                              {language === 'zh'
                                ? `空闲 ${formatDurZh(seg.durationMinutes)} · 点时间直接排入`
                                : `Free ${formatDurZh(seg.durationMinutes)} · Tap slot`}
                            </span>
                            <button type="button" onClick={() => toggleGapFold(seg.startMinutes)}>
                              {language === 'zh' ? '收起' : 'Collapse'}
                            </button>
                          </div>
                        )}
                        {ticks.map((tickMin) => {
                          const label = minutesToTime(tickMin);
                          return (
                            <button
                              key={`s-${tickMin}`}
                              type="button"
                              data-timeline-time={label}
                              className="h-slot-row"
                              aria-label={language === 'zh' ? `排期到 ${label}` : `Schedule at ${label}`}
                              onClick={() => setSlotPickTime(label)}
                            >
                              <b>{label}</b>
                              <span className="h-slot-line">
                                <span />
                                <span className="h-slot-plus" aria-hidden="true"><Plus size={14} /></span>
                              </span>
                            </button>
                          );
                        })}
                        {seg.endMinutes >= dayEndMin && (
                          <div className="h-slot-end">
                            <b>24:00</b>
                            <span>{language === 'zh' ? '今日结束' : 'End of day'}</span>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </section>
              </div>
            )}
          </div>
        ) : (
          <DesktopW5CWorkbench
            selectedDate={selectedDate}
            isToday={isToday}
            timelineMode={timelineMode}
            dailyTasks={state.dailyData?.tasks || []}
            inboxTasks={inboxTasks}
            scheduledTasks={scheduledTasks}
            activeTask={activeTask}
            restoredTimerState={restoredTimerState}
            refreshToken={state.graphRefreshToken + (state.isHabitConfigOpen ? 1 : 0)}
            onQuickCreateTask={handleManualTaskCreate}
            onQuickToggleDone={handleMobileQuickToggleDone}
            onStartFocus={(task) => void handleDirectFocus(task)}
            onTogglePauseSession={() => void toggleCurrentSession()}
            onOpenCurrentSession={() => void openCurrentSession()}
            onScheduleTask={(task) => setQuickScheduleTask(task)}
            onClickSlot={(timeLabel) => setSlotPickTime(timeLabel)}
            onDropTaskToTime={(taskId, timeLabel) => void handleTaskDropToTime(taskId, timeLabel)}
            onDragStart={handleTaskDragStart}
            onOpenSettingsHabits={() => setMobileSettingsTab(true)}
            onOpenBatchReschedule={() => setBatchOpen(true)}
            onSaveTaskNote={(task, note) => handleTaskReviewSave(task, note, task.review || '')}
          />
        )}
        </ErrorBoundary>
        </MotionScene>
      </main>
      </div>
      <ErrorBoundary
        title={t('dialog_unavailable_title')}
        message={t('dialog_unavailable_message')}
        resetLabel={t('reload_dialog')}
        className="bg-transparent"
      >
        <HabitConfig
          isOpen={isHabitConfigOpen || isSettingsOpen}
          section={isSettingsOpen ? 'settings' : 'habits'}
          hideAppearance={isMobile && isSettingsOpen}
          onAddHabit={() => { setQuickNewTab('habit'); setQuickNewOpen(true); }}
          onClose={() => { closeHabitConfig(); setSettingsOpen(false); }}
          onAdded={() => {
            loadData(selectedDate);
          }}
        />

        <AppearanceSheet
          open={isAppearanceOpen}
          preference={themePreference}
          onChange={setThemePreference}
          onClose={() => setAppearanceOpen(false)}
        />

        <QuickNewSheet
          open={isQuickNewOpen}
          initialTab={quickNewTab}
          onClose={() => setQuickNewOpen(false)}
          onCreateTask={(input) => {
            handleManualTaskCreate(input);
            setQuickNewOpen(false);
          }}
          onHabitAdded={() => loadData(selectedDate)}
          onManageHabits={openHabitConfig}
          onError={reportStorageError}
        />

        <QuickScheduleSheet
          task={quickScheduleTask}
          dailyTasks={state.dailyData?.tasks || []}
          timelineMode={timelineMode}
          intervalMinutes={intervalMinutes}
          onConfirm={(task, startTime) => { void applyMobileSchedule(task, startTime); }}
          onUnschedule={(task) => { void handleMobileUnschedule(task); }}
          onClose={() => setQuickScheduleTask(null)}
        />

        <SlotPickSheet
          slotTime={slotPickTime}
          fittingTasks={mobileFittingTasks}
          onPickTask={(task, startTime) => { void applyMobileSchedule(task, startTime); }}
          onClose={() => setSlotPickTime(null)}
        />

        <ManualTaskModal
          isOpen={isManualTaskOpen}
          onClose={closeManualTask}
          onCreate={handleManualTaskCreate}
        />

        <TimePickerModal
          task={schedulingTask}
          dailyTasks={state.dailyData?.tasks || []}
          timelineMode={timelineMode}
          intervalMinutes={intervalMinutes}
          onClose={closeSchedulingModal}
          onConfirm={handleScheduleConfirm}
        />

        <TaskReviewModal
          task={reviewingTask}
          onClose={closeTaskReview}
          onSave={handleTaskReviewSave}
        />

        <CommandPalette
          open={isTaskSearchOpen}
          onClose={closeTaskSearch}
          onSelectTask={(task) => {
            setSelectedSearchTask(task);
            setMobilePane(task.status === 'inbox' ? 'inbox' : 'timeline');
            jumpToTask(task);
          }}
          onCreateTask={openManualTask}
          onAddHabit={() => { setQuickNewTab('habit'); setQuickNewOpen(true); }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenHabits={openHabitConfig}
        />
        <RescheduleModal task={reschedulingTask} onClose={closeReschedule} onConfirm={handleReschedule} />

        <BatchRescheduleModal open={batchOpen} tasks={state.dailyData?.tasks || []} onClose={() => setBatchOpen(false)} onConfirm={handleBatchReschedule} />

        <PomodoroTimer
          autoStart={autoStartFocus}
          task={activeTask}
          restoredState={restoredTimerState}
          onSessionStateChange={setRestoredTimerState}
          onClose={closeTimer}
          onComplete={(task, minutes) => handleTaskComplete(task, minutes, isAndroid() || Boolean(window.electronAPI))}
        />

        <RecoveryModal
          recovery={isRecoveryModalOpen ? pendingRecovery : null}
          onResumeBreak={handleRecoveryResumeBreak}
          onCompleteTask={handleRecoveryCompleteTask}
          onDismiss={handleRecoveryDismiss}
          onLater={closeRecoveryPrompt}
        />

        <AlertModal
          isOpen={alertConfig.isOpen}
          title={alertConfig.title}
          message={alertConfig.message}
          tone={alertConfig.tone}
          onClose={closeAlert}
        />

        <ConfirmModal
          isOpen={confirmConfig.isOpen}
          message={confirmConfig.message}
          onConfirm={confirmConfig.onConfirm}
          onCancel={closeConfirm}
        />

        <OnboardingGuide
          open={onboardingOpen}
          mode={onboardingMode}
          onClose={closeOnboarding}
          onNavigateView={handleOnboardingNavigate}
          onCreateHabit={() => {
            closeOnboarding('completed');
            setMobileSettingsTab(false);
            setView('planner');
            setQuickNewTab('habit');
            setQuickNewOpen(true);
          }}
          onCreateTask={() => {
            closeOnboarding('completed');
            setMobileSettingsTab(false);
            setView('planner');
            if (isMobile) { setQuickNewTab('task'); setQuickNewOpen(true); }
            else openManualTask();
          }}
        />
      </ErrorBoundary>
      {view === 'planner' && !mobileSettingsTab && (
        isMobile ? (
          <button
            type="button"
            className="mobile-fab h-fab"
            aria-label={language === 'zh' ? '新增任务或习惯' : 'New task or habit'}
            title={language === 'zh' ? '新增任务或习惯' : 'New task or habit'}
            onClick={() => { setQuickNewTab('task'); setQuickNewOpen(true); }}
          >
            <Plus size={24} strokeWidth={2.3} aria-hidden="true" />
          </button>
        ) : (
        <Popover open={fabMenuOpen} onOpenChange={setFabMenuOpen}>
          <PopoverTrigger asChild>
            <button type="button" className="mobile-fab" aria-label={t('ui_new_task')} title={t('ui_new_task')}>
              <Plus size={24} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" side="top" sideOffset={12} className="mobile-fab-popover">
            <button type="button" className="mobile-fab-item" onClick={() => { setFabMenuOpen(false); openManualTask(); }}>
              <Plus size={17} aria-hidden="true" />
              <span>{language === 'zh' ? '新增临时任务' : 'New one-time task'}</span>
            </button>
            <button type="button" className="mobile-fab-item" onClick={() => { setFabMenuOpen(false); setQuickNewTab('habit'); setQuickNewOpen(true); }}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>{t('new_habit_title')}</span>
            </button>
            <button type="button" className="mobile-fab-item" onClick={() => { setFabMenuOpen(false); openHabitConfig(); }}>
              <Settings2 size={16} aria-hidden="true" />
              <span>{t('manage_habits_page_title')}</span>
            </button>
          </PopoverContent>
        </Popover>
        )
      )}
      {isMobile && (
      <nav className="mobile-bottom-nav h-dock" aria-label={language === 'zh' ? '底部主导航' : 'Bottom navigation'}>
        <button
          type="button"
          className={!mobileSettingsTab && view === 'planner' ? 'is-active' : undefined}
          aria-current={!mobileSettingsTab && view === 'planner' ? 'page' : undefined}
          onClick={() => { setMobileSettingsTab(false); setView('planner'); }}
        >
          <span className="mobile-nav-pill"><Calendar size={20} aria-hidden="true" /></span>
          <span>{t('view_planner')}</span>
        </button>
        <button
          type="button"
          className={!mobileSettingsTab && view === 'profile' ? 'is-active' : undefined}
          aria-current={!mobileSettingsTab && view === 'profile' ? 'page' : undefined}
          onClick={() => { setMobileSettingsTab(false); setView('profile'); }}
        >
          <span className="mobile-nav-pill"><Clock size={20} aria-hidden="true" /></span>
          <span>{t('view_profile')}</span>
        </button>
        <button
          type="button"
          className={mobileSettingsTab ? 'is-active' : undefined}
          aria-current={mobileSettingsTab ? 'page' : undefined}
          onClick={() => {
            if (isMobile) setMobileSettingsTab(true);
            else setSettingsOpen(true);
          }}
        >
          <span className="mobile-nav-pill"><Settings2 size={20} aria-hidden="true" /></span>
          <span>{t('settings_title')}</span>
        </button>
      </nav>
      )}
      <Toaster />
    </div>
  );
}
