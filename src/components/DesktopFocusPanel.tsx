import React, { useEffect, useState } from 'react';
import { Check, Coffee, Maximize2, Pause, Play } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getTaskTimeRange, minutesToTime } from '../services/scheduling';
import type { Task } from '../types';
import type { TimerSessionSnapshot } from './PomodoroTimer';
import { DayHeroArtwork, NightHeroArtwork } from './focusHeroArtwork';

interface DesktopFocusPanelProps {
  activeTask: Task | null;
  fallbackTask: Task | null;
  restoredState: TimerSessionSnapshot | null;
  variant?: 'default' | 'compact';
  onStartFocus: (task: Task) => void;
  onTogglePause?: () => void;
  onOpenCurrentSession: () => void;
  onToggleComplete: (task: Task) => void;
}

const formatClock = (totalSeconds: number) => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const priorityTag = (priority: Task['priority'], zh: boolean) => {
  if (priority === 'none') return zh ? '临时' : 'One-time';
  return priority;
};

export const DesktopFocusPanel: React.FC<DesktopFocusPanelProps> = ({
  activeTask,
  fallbackTask,
  restoredState,
  variant = 'default',
  onStartFocus,
  onTogglePause,
  onOpenCurrentSession,
  onToggleComplete,
}) => {
  const { language } = useLanguage();
  const zh = language === 'zh';

  const [isDarkTheme, setIsDarkTheme] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark'
      : false,
  );

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return undefined;
    const sync = () => {
      setIsDarkTheme(
        document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark',
      );
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);

  const hasSession = Boolean(restoredState || activeTask);
  const displayTask = activeTask || fallbackTask;
  const displayName = restoredState?.taskName || displayTask?.name || (zh ? '今日任务已完成' : 'All caught up');
  const displayPriority: Task['priority'] = restoredState?.taskPriority || displayTask?.priority || 'none';
  const displayDuration = restoredState?.taskDurationMinutes || displayTask?.durationMinutes || 0;
  const displayStartTime = restoredState?.taskStartTime || displayTask?.startTime;

  const isRunning = Boolean(restoredState?.isActive);
  const isBreak = restoredState?.mode === 'break';
  const isSaved = Boolean(restoredState?.focusCompleted && !isBreak);

  // Smoothly tick down second-by-second while running, re-syncing whenever the runtime pushes an update.
  const [liveSeconds, setLiveSeconds] = useState<number>(() =>
    restoredState ? restoredState.remainingSeconds : displayDuration * 60,
  );
  useEffect(() => {
    const base = restoredState ? restoredState.remainingSeconds : displayDuration * 60;
    setLiveSeconds(base);
    if (!restoredState?.isActive || base <= 0) return undefined;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setLiveSeconds(Math.max(0, base - elapsed));
    }, 250);
    return () => window.clearInterval(id);
  }, [restoredState?.timerId, restoredState?.mode, restoredState?.remainingSeconds, restoredState?.isActive, displayDuration]);

  const displaySeconds = hasSession ? liveSeconds : displayDuration * 60;
  const totalSeconds = Math.max(1, (isBreak ? (restoredState?.remainingSeconds ? Math.max(restoredState.remainingSeconds, displaySeconds) : 300) : displayDuration * 60));
  const progressPct = hasSession && !isSaved
    ? Math.max(0, Math.min(100, ((totalSeconds - displaySeconds) / totalSeconds) * 100))
    : isSaved ? 100 : 0;

  const statusText = hasSession
    ? isSaved
      ? (zh ? '专注已完成' : 'Focus saved')
      : isBreak
        ? (isRunning ? (zh ? '休息进行中' : 'Break running') : (zh ? '休息已暂停' : 'Break paused'))
        : (isRunning ? (zh ? '专注进行中' : 'Focus running') : (zh ? '专注已暂停' : 'Focus paused'))
    : (zh ? '准备开始专注' : 'Ready to focus');

  const timeRangeText = displayStartTime && displayDuration > 0
    ? `${displayStartTime}–${minutesToTime(getTaskTimeRange({
      id: displayTask?.id || 'preview',
      name: displayName,
      date: displayTask?.date || '',
      priority: displayPriority,
      durationMinutes: displayDuration,
      status: displayTask?.status || 'scheduled',
      startTime: displayStartTime,
    }).end)} · `
    : '';

  const compactMeta = displayDuration > 0
    ? `${timeRangeText}${displayDuration}${zh ? '分钟' : 'm'} · ${priorityTag(displayPriority, zh)}`
    : (zh ? '从左侧添加任务开始今日计划' : 'Add a task to start your day');

  if (variant === 'compact') {
    return (
      <section
        className={`w5c-hero is-compact ${isDarkTheme ? 'is-night' : 'is-day'}`}
        data-slot="w5c-focus-hero"
        aria-label={statusText}
      >
        {isDarkTheme ? <NightHeroArtwork /> : <DayHeroArtwork />}
        <div className="w5c-hero-body w5c-hero-compact-top">
          <div className="w5c-hero-compact-info">
            <div className="w5c-hero-compact-title">
              <i className={`w5c-hero-dot${isRunning ? '' : ' is-paused'}`} aria-hidden="true" />
              <h2>{displayName}</h2>
            </div>
            <p>{compactMeta}</p>
          </div>
          <div className="w5c-hero-timer" aria-live="off">{formatClock(displaySeconds)}</div>
        </div>
        <div className="w5c-hero-controls">
          {hasSession && (
            <div className="w5c-hero-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPct)}>
              <i style={{ width: `${progressPct.toFixed(1)}%` }} />
            </div>
          )}
          <div className="w5c-hero-compact-bottom">
            <div className="w5c-hero-acts">
              {hasSession ? (
                <>
                  <button
                    type="button"
                    className="w5c-hpri"
                    onClick={isSaved ? onOpenCurrentSession : (onTogglePause || onOpenCurrentSession)}
                  >
                    {isSaved ? <Coffee size={12} aria-hidden="true" /> : isRunning ? <Pause size={12} aria-hidden="true" /> : <Play size={12} fill="currentColor" aria-hidden="true" />}
                    <span>{isSaved ? (zh ? '开始休息' : 'Break') : isRunning ? (zh ? '暂停' : 'Pause') : (zh ? '继续' : 'Resume')}</span>
                  </button>
                  {displayTask && !isBreak && !isSaved && (
                    <button
                      type="button"
                      className="w5c-hsec"
                      onClick={() => onToggleComplete(displayTask)}
                    >
                      <Check size={12} aria-hidden="true" />
                      <span>{zh ? '完成' : 'Done'}</span>
                    </button>
                  )}
                </>
              ) : (
                displayTask && (
                  <>
                    <button
                      type="button"
                      className="w5c-hpri"
                      onClick={() => onStartFocus(displayTask)}
                    >
                      <Play size={12} fill="currentColor" aria-hidden="true" />
                      <span>{zh ? '开始专注' : 'Start focus'}</span>
                    </button>
                    <button
                      type="button"
                      className="w5c-hsec"
                      onClick={() => onToggleComplete(displayTask)}
                    >
                      <Check size={12} aria-hidden="true" />
                      <span>{zh ? '完成' : 'Done'}</span>
                    </button>
                  </>
                )
              )}
            </div>
            {(hasSession || displayTask) && (
              <button
                type="button"
                className="w5c-hero-expand"
                aria-label={zh ? '打开全屏专注' : 'Open focus timer'}
                title={zh ? '打开全屏专注' : 'Open focus timer'}
                onClick={() => {
                  if (hasSession) onOpenCurrentSession();
                  else if (displayTask) onStartFocus(displayTask);
                }}
              >
                <Maximize2 size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`w5c-hero ${isDarkTheme ? 'is-night' : 'is-day'}`}
      data-slot="w5c-focus-hero"
      aria-label={statusText}
    >
      {isDarkTheme ? <NightHeroArtwork /> : <DayHeroArtwork />}
      <div className="w5c-hero-body">
        <div className="w5c-hero-top">
          <div className="w5c-hero-eye">
            <i className="w5c-hero-dot" aria-hidden="true" />
            <span>{statusText}</span>
          </div>
          {(hasSession || displayTask) && (
            <button
              type="button"
              className="w5c-hero-expand"
              aria-label={zh ? '打开全屏专注' : 'Open focus timer'}
              title={zh ? '打开全屏专注' : 'Open focus timer'}
              onClick={() => {
                if (hasSession) onOpenCurrentSession();
                else if (displayTask) onStartFocus(displayTask);
              }}
            >
              <Maximize2 size={12} aria-hidden="true" />
            </button>
          )}
        </div>
        <h2>{displayName}</h2>
        <p>
          {displayDuration > 0
            ? `${timeRangeText}${displayDuration} ${zh ? '分钟' : 'min'} · ${priorityTag(displayPriority, zh)}`
            : (zh ? '从左侧添加任务开始今日计划' : 'Add a task to start your day')}
        </p>
      </div>
      <div className="w5c-hero-controls">
        <div className="w5c-hero-timer-row">
          <div className="w5c-hero-timer" aria-live="off">{formatClock(displaySeconds)}</div>
          {displayDuration > 0 && (
            <span className="w5c-hero-tag">{priorityTag(displayPriority, zh)}</span>
          )}
        </div>
        {hasSession && (
          <div className="w5c-hero-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressPct)}>
            <i style={{ width: `${progressPct.toFixed(1)}%` }} />
          </div>
        )}
        <div className="w5c-hero-acts">
          {hasSession ? (
            <>
              <button
                type="button"
                className="w5c-hpri"
                onClick={isSaved ? onOpenCurrentSession : (onTogglePause || onOpenCurrentSession)}
              >
                {isSaved ? <Coffee size={13} aria-hidden="true" /> : isRunning ? <Pause size={13} aria-hidden="true" /> : <Play size={13} fill="currentColor" aria-hidden="true" />}
                <span>{isSaved ? (zh ? '开始休息' : 'Break') : isRunning ? (zh ? '暂停' : 'Pause') : (zh ? '继续' : 'Resume')}</span>
              </button>
              {displayTask && !isBreak && !isSaved && (
                <button
                  type="button"
                  className="w5c-hsec"
                  onClick={() => onToggleComplete(displayTask)}
                >
                  <Check size={13} aria-hidden="true" />
                  <span>{zh ? '完成' : 'Done'}</span>
                </button>
              )}
              <button
                type="button"
                className="w5c-hsec"
                onClick={onOpenCurrentSession}
              >
                <Maximize2 size={12} aria-hidden="true" />
                <span>{zh ? '展开' : 'Expand'}</span>
              </button>
            </>
          ) : (
            displayTask && (
              <>
                <button
                  type="button"
                  className="w5c-hpri"
                  onClick={() => onStartFocus(displayTask)}
                >
                  <Play size={13} fill="currentColor" aria-hidden="true" />
                  <span>{zh ? '开始专注' : 'Start focus'}</span>
                </button>
                <button
                  type="button"
                  className="w5c-hsec"
                  onClick={() => onToggleComplete(displayTask)}
                >
                  <Check size={13} aria-hidden="true" />
                  <span>{zh ? '完成' : 'Done'}</span>
                </button>
              </>
            )
          )}
        </div>
      </div>
    </section>
  );
};

export default DesktopFocusPanel;
