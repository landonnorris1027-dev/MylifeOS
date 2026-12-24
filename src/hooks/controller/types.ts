import type { TimerSessionSnapshot } from '../../components/PomodoroTimer';
import type { TranslationKey, TranslationParams } from '../../locales';
import type { PomodoroRecoveryData } from '../../services/electronIPC';
import type { TimelineMode, TIMELINE_INTERVAL_MINUTES } from '../../services/scheduling';
import type { DailyData, Task } from '../../types';

export type ViewMode = 'planner' | 'profile';
export type Translate = (key: TranslationKey, params?: TranslationParams) => string;

export interface AlertConfig {
  isOpen: boolean;
  message: string;
  title?: string;
  tone?: 'alert' | 'success';
}

export interface ConfirmConfig {
  isOpen: boolean;
  message: string;
  onConfirm: () => void;
}

export interface TimerPanelState {
  task: Task | null;
  restoredState: TimerSessionSnapshot | null;
}

export interface RecoveryPromptState {
  pending: PomodoroRecoveryData | null;
  isOpen: boolean;
}

export interface DayLoadSummary {
  totalPlannedMinutes: number;
  inboxMinutes: number;
  scheduledMinutes: number;
  completedMinutes: number;
  freeTimelineMinutes: number;
  isOverloaded: boolean;
}

export interface AppControllerState {
  view: ViewMode;
  selectedDate: string;
  dailyData: DailyData | null;
  graphRefreshToken: number;
  timelineMode: TimelineMode;
  intervalMinutes: typeof TIMELINE_INTERVAL_MINUTES;
  autoStartFocus: boolean;
  isHabitConfigOpen: boolean;
  isManualTaskOpen: boolean;
  isTaskSearchOpen: boolean;
  reschedulingTask: Task | null;
  timerPanel: TimerPanelState;
  recoveryPrompt: RecoveryPromptState;
  schedulingTask: Task | null;
  reviewingTask: Task | null;
  alertConfig: AlertConfig;
  confirmConfig: ConfirmConfig;
}

export type AppControllerAction =
  | { type: 'SET_VIEW'; view: ViewMode }
  | { type: 'SET_SELECTED_DATE'; date: string }
  | { type: 'LOAD_DAY_DATA'; dailyData: DailyData }
  | { type: 'SET_INTERVAL'; intervalMinutes: typeof TIMELINE_INTERVAL_MINUTES }
  | { type: 'SET_TIMELINE_MODE'; timelineMode: TimelineMode }
  | { type: 'SET_HABIT_CONFIG_OPEN'; isOpen: boolean }
  | { type: 'SET_MANUAL_TASK_OPEN'; isOpen: boolean }
  | { type: 'SET_TASK_SEARCH_OPEN'; isOpen: boolean }
  | { type: 'SET_RESCHEDULING_TASK'; task: Task | null }
  | { type: 'OPEN_TIMER_FOR_TASK'; task: Task; autoStart?: boolean }
  | { type: 'SET_TIMER_SESSION'; restoredState: TimerSessionSnapshot | null }
  | { type: 'CLOSE_TIMER' }
  | { type: 'OPEN_RECOVERY_PROMPT'; recovery: PomodoroRecoveryData }
  | { type: 'CLOSE_RECOVERY_PROMPT' }
  | { type: 'CLEAR_RECOVERY_PROMPT' }
  | { type: 'SET_SCHEDULING_TASK'; task: Task | null }
  | { type: 'SET_REVIEWING_TASK'; task: Task | null }
  | { type: 'OPEN_ALERT'; message: string; title?: string; tone?: 'alert' | 'success' }
  | { type: 'CLOSE_ALERT' }
  | { type: 'OPEN_CONFIRM'; message: string; onConfirm: () => void }
  | { type: 'CLOSE_CONFIRM' };
