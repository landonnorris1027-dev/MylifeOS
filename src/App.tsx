import './ui-motion.css';
import './profile.css';
import SegmentedControl from './components/SegmentedControl';
import MotionScene from './components/MotionScene';
import BatchRescheduleModal from './components/BatchRescheduleModal';
import React from 'react';
import { Plus, Settings2, BarChart3, Inbox as InboxIcon, ChevronLeft, ChevronRight, Calendar, User, Search, Timer, Undo2, MoreHorizontal, Clock, Contrast, RotateCcw } from 'lucide-react';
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
import AlertModal from './components/AlertModal';
import ConfirmModal from './components/ConfirmModal';
import RecoveryModal from './components/RecoveryModal';
import TaskReviewModal from './components/TaskReviewModal';
import CommandPalette from './components/CommandPalette';
import RescheduleModal from './components/RescheduleModal';
import { useAppController } from './hooks/useAppController';
import { useAppShortcuts } from './hooks/useAppShortcuts';
import { useMotionScope, useTaskLayout } from './hooks/useMotionScope';
import { scrollToElement } from './hooks/useReducedMotion';
import ErrorBoundary from './components/ErrorBoundary';
import { Empty, Popover, PopoverContent, PopoverTrigger, Toaster, dismissToast, toast } from './ui';
import { buildTimelineSlotsForMode } from './services/scheduling';

const UNDO_TOAST_ID = 'undo-delete';
import { isAndroid } from './services/platform';
import { applyTheme, readTheme, watchSystemTheme, writeTheme } from './services/theme';
import { App as NativeApp } from '@capacitor/app';

const PRIORITY_LABEL_KEYS: Record<Priority, TranslationKey> = {
  P1: 'p1_label',
  P2: 'p2_label',
  P3: 'p3_label',
};

export default function App() {
  const motionRef = useMotionScope();
  const [batchOpen, setBatchOpen] = React.useState(false);
  const [fabMenuOpen, setFabMenuOpen] = React.useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [mobilePane, setMobilePane] = React.useState<'inbox' | 'timeline'>('inbox');
  const [isSettingsOpen, setSettingsOpen] = React.useState(false);
  const [selectedSearchTask, setSelectedSearchTask] = React.useState<Task | null>(null);
  const searchResultRef = React.useRef<HTMLDivElement>(null);
  const { t, language, setLanguage } = useLanguage();
  const { state, actions } = useAppController();
  // "Follow the system" has to keep working while the app is open, and the
  // settings panel is usually closed when the OS switches themes.
  React.useEffect(() => watchSystemTheme(applyTheme), []);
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
  const formatHours = (minutes: number) => (minutes / 60).toFixed(1);
  const timelineSlots = React.useMemo(() => {
    const slots = buildTimelineSlotsForMode(timelineMode, intervalMinutes);
    const seen = new Set(slots.map(slot => slot.time));
    for (const task of scheduledTasks) {
      if (task.startTime && !seen.has(task.startTime)) {
        seen.add(task.startTime); const [h, m] = task.startTime.split(':').map(Number);
        slots.push({ time: task.startTime, minutes: h * 60 + m });
      }
    }
    return slots.sort((a, b) => a.minutes - b.minutes);
  }, [timelineMode, intervalMinutes, scheduledTasks]);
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
  useAppShortcuts({
    view,
    isModalOpen: Boolean(
      isHabitConfigOpen || isSettingsOpen || isTaskSearchOpen || isManualTaskOpen || activeTask
      || schedulingTask || reschedulingTask || reviewingTask || isRecoveryModalOpen
      || batchOpen || alertConfig.isOpen || confirmConfig.isOpen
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
    <div ref={motionRef} className={`motion-ui min-h-screen pb-24 font-sans ${view === 'planner' ? 'motion-shell' : 'bg-[var(--background)] text-[var(--foreground)]'}`}>
      <div className="safe-area-status-bar" aria-hidden="true" />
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
            <button type="button" className="motion-button motion-quiet motion-desktop-only-tool" data-slot="settings-trigger" onClick={() => setSettingsOpen(true)} title={t('settings_title')} aria-label={t('settings_title')}>
              <User size={17} /><span className="motion-tool-label">{t('settings_title')}</span>
            </button>
            {view === 'planner' && <button type="button" onClick={openManualTask} className="motion-button motion-primary motion-create-task" aria-label={t('ui_new_task')} title={t('ui_new_task')}><Plus size={17} aria-hidden="true"/><span className="motion-create-label">{t('ui_new_task')}</span></button>}
          </div>
        </div>
      </header>
      {view === 'planner' && <div className="motion-container">
        {pendingRecovery && !isRecoveryModalOpen && <button type="button" className="motion-recovery-entry" onClick={openRecoveryPrompt}>{t('recovery_reopen')}</button>}
        <div className="mobile-planner-header">
          <div className="mobile-date-bar">
            <div className="mobile-date-pill">
              <button type="button" onClick={() => changeDate(-1)} aria-label={t('ui_previous_day')}>
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <label className="mobile-date-main">
                {isToday && <span className="mobile-today-dot" aria-hidden="true" />}
                <span>{formattedDate}</span>
                <input
                  type="date"
                  value={selectedDate}
                  aria-label={t('select_date')}
                  onChange={event => { if (event.target.value) selectDate(event.target.value); }}
                />
              </label>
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
            <label className="motion-date-input"><input type="date" value={selectedDate} aria-label={t('select_date')} title={t('select_date')} onChange={event => {if(event.target.value) selectDate(event.target.value);}} /></label>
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
        {view === 'profile' ? (
          <div className="profile-view" data-slot="profile-view">
            <div className="profile-page-heading">
              <div className="profile-avatar">
                <User size={28} aria-hidden="true" />
              </div>
              <div>
                <h1>{t('profile_title')}</h1>
              </div>
            </div>

            <ErrorBoundary
              title={t('stats_unavailable_title')}
              message={t('stats_unavailable_message')}
              resetLabel={t('reload_stats')}
            >
              <div className="space-y-6">
                <ProfileStats refreshToken={graphRefreshToken} />
                <ContributionGraph refreshToken={graphRefreshToken} />
              </div>
            </ErrorBoundary>
          </div>
        ) : (
          <div className="motion-planner-grid">
            <div className="motion-mobile-panes">
              <SegmentedControl label={t('ui_mobile_view')} kind="navigation" value={mobilePane} options={[{value:'inbox',label:t('inbox')},{value:'timeline',label:t('timeline')}]} onChange={value => setMobilePane(value as 'inbox' | 'timeline')} />
              <button type="button" className="motion-icon-button" onClick={jumpToCurrentTime} aria-label={t('jump_current_time')} title={t('jump_current_time')}><Timer size={18}/></button>
            </div>
            <div className={`motion-inbox-column ${mobilePane !== 'inbox' ? 'is-hidden' : ''}`}>
              <div className="motion-panel motion-inbox-panel">
                <div className="motion-panel-heading"><h2><InboxIcon size={18}/>{t('inbox')}</h2><span key={inboxTasks.length} className="motion-panel-count">{inboxTasks.length}</span></div>
                {inboxTasks.length > 0 && <p className="motion-panel-subtitle">{t('ui_task_schedule_hint')}</p>}
                <div className="space-y-3">
                  {inboxTasks.length === 0 ? (
                    isToday ? (
                      <Empty
                        title={t('ui_inbox_empty')}
                        description={t('ui_inbox_hint')}
                        action={<button type="button" onClick={openManualTask} className="motion-button motion-primary"><Plus size={16} aria-hidden="true" />{t('ui_new_task')}</button>}
                      />
                    ) : (
                      <p className="text-xs">{t('no_tasks_past_day')}</p>
                    )
                  ) : (
                    inboxTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        mode="pool"
                        onClick={handleTaskCardClick}
                        onFocus={isToday ? handleDirectFocus : undefined}
                        draggable
                        onDragStart={handleTaskDragStart}
                        onDeleteToday={handleTaskDeleteToday}
                        onDeletePermanent={handleTaskDeletePermanent}
                        onEditReview={openTaskReview}
                        onReschedule={openReschedule}
                      />
                    ))
                  )}
                </div>

                <div className="motion-inbox-footer"><button type="button" onClick={openHabitConfig} className="motion-button motion-quiet"><Plus size={16}/>{t('add_routine')}</button></div>
              </div>
            </div>

            <div className={`motion-timeline-column ${mobilePane !== 'timeline' ? 'is-hidden' : ''}`}>
              <div className="motion-panel motion-timeline-panel">
                <div className="motion-panel-heading">
                  <h2><BarChart3 size={18}/>{t('timeline')}</h2>
                  <div className="motion-timeline-heading-actions">
                    {isToday && <button type="button" className="motion-button motion-quiet motion-desktop-time-jump" onClick={jumpToCurrentTime}>
                      <Timer size={16} aria-hidden="true" />{t('jump_current_time')}
                    </button>}
                    <span key={scheduledTasks.length} className="motion-panel-count">{scheduledTasks.length}</span>
                  </div>
                </div>
                <div className="relative pl-4 space-y-6">
                  {timelineSlots.map((slot) => {
                    const timeLabel = slot.time;
                    const tasksInSlot = scheduledTasks.filter((task) => task.startTime === timeLabel);

                    return (
                      <div key={timeLabel} data-timeline-time={timeLabel} className="flex gap-4 group min-h-[64px]">
                        <div className="w-14 text-right flex-shrink-0 pt-1">
                          <span className="text-gray-400 group-hover:text-gray-900 transition-colors">{timeLabel}</span>
                        </div>

                        <div
                          className="flex-1 relative border-t border-gray-100 pt-1"
                          onDragOver={(event) => {
                            if (slot.minutes % intervalMinutes !== 0) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (slot.minutes % intervalMinutes !== 0) return;
                            const taskId = event.dataTransfer.getData('text/plain');
                            if (taskId) handleTaskDropToTime(taskId, timeLabel);
                          }}
                        >
                          {tasksInSlot.length > 0 ? (
                            <div className="motion-timeline-tasks">
                              {tasksInSlot.map((task) => (
                                <TaskCard
                                  key={task.id}
                                  task={task}
                                  mode="schedule"
                                  onClick={handleTaskCardClick}
                                  onFocus={isToday ? handleDirectFocus : undefined}
                                  onUnschedule={handleTaskUnschedule}
                                  onEditReview={openTaskReview}
                                  onReschedule={openReschedule}
                                  onDeleteToday={handleTaskDeleteToday}
                                />
                              ))}
                            </div>
                          ) : (
                            <>
                              <div className="relative hidden h-full w-full rounded-lg transition-colors -mt-1 hover:bg-gray-50/50 md:block" />
                              <button
                                type="button"
                                className="mobile-empty-slot"
                                onClick={openManualTask}
                                aria-label={language === 'zh' ? `点按排期到 ${timeLabel}` : `Schedule at ${timeLabel}`}
                              >
                                <Plus size={14} aria-hidden="true" />
                                <span>{language === 'zh' ? `点按排期到 ${timeLabel}` : `Add at ${timeLabel}`}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
        </ErrorBoundary>
        </MotionScene>
      </main>
      <ErrorBoundary
        title={t('dialog_unavailable_title')}
        message={t('dialog_unavailable_message')}
        resetLabel={t('reload_dialog')}
        className="bg-transparent"
      >
        <HabitConfig
          isOpen={isHabitConfigOpen || isSettingsOpen}
          section={isSettingsOpen ? 'settings' : 'habits'}
          onClose={() => { closeHabitConfig(); setSettingsOpen(false); }}
          onAdded={() => {
            loadData(selectedDate);
          }}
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
      </ErrorBoundary>
      {view === 'planner' && (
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
            <button type="button" className="mobile-fab-item" onClick={() => { setFabMenuOpen(false); openHabitConfig(); }}>
              <RotateCcw size={16} aria-hidden="true" />
              <span>{language === 'zh' ? '制定习惯计划' : 'Configure habits'}</span>
            </button>
          </PopoverContent>
        </Popover>
      )}
      <nav className="mobile-bottom-nav" aria-label={language === 'zh' ? '底部主导航' : 'Bottom navigation'}>
        <button
          type="button"
          className={view === 'planner' ? 'is-active' : undefined}
          aria-current={view === 'planner' ? 'page' : undefined}
          onClick={() => setView('planner')}
        >
          <span className="mobile-nav-pill"><Calendar size={19} aria-hidden="true" /></span>
          <span>{t('view_planner')}</span>
        </button>
        <button
          type="button"
          className={view === 'profile' ? 'is-active' : undefined}
          aria-current={view === 'profile' ? 'page' : undefined}
          onClick={() => setView('profile')}
        >
          <span className="mobile-nav-pill"><Clock size={19} aria-hidden="true" /></span>
          <span>{t('view_profile')}</span>
        </button>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setSettingsOpen(true)}
        >
          <span className="mobile-nav-pill"><Settings2 size={19} aria-hidden="true" /></span>
          <span>{t('settings_title')}</span>
        </button>
      </nav>
      <Toaster />
    </div>
  );
}
