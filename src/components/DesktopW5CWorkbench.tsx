import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  FileText,
  Inbox as InboxIcon,
  Play,
  Repeat,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getHabits } from '../services/storage';
import { getTaskTimeRange, minutesToTime } from '../services/scheduling';
import type { TimelineMode } from '../services/scheduling';
import type { Habit, Task } from '../types';
import type { TimerSessionSnapshot } from './PomodoroTimer';
import DesktopFocusPanel from './DesktopFocusPanel';

interface DesktopW5CWorkbenchProps {
  selectedDate: string;
  isToday: boolean;
  timelineMode: TimelineMode;
  dailyTasks: Task[];
  inboxTasks: Task[];
  scheduledTasks: Task[];
  activeTask: Task | null;
  restoredTimerState: TimerSessionSnapshot | null;
  refreshToken: number;
  onQuickCreateTask: (input: { name: string; durationMinutes: number; priority: 'none' }) => void;
  onQuickToggleDone: (task: Task) => void;
  onStartFocus: (task: Task) => void;
  onTogglePauseSession?: () => void;
  onOpenCurrentSession: () => void;
  onScheduleTask: (task: Task) => void;
  onClickSlot: (timeLabel: string) => void;
  onDropTaskToTime: (taskId: string, timeLabel: string) => void;
  onDragStart: (task: { id: string }, event: React.DragEvent<HTMLDivElement>) => void;
  onOpenSettingsHabits: () => void;
  onOpenBatchReschedule?: () => void;
  onSaveTaskNote: (task: Task, note: string) => void;
}

const DURATIONS = [15, 25, 45, 60] as const;

export interface PackedTimelineEvent {
  task: Task;
  clippedStart: number;
  clippedEnd: number;
  lane: number;
  cols: number;
}

/**
 * Packs overlapping (or visually colliding short) timeline events into
 * side-by-side lanes so no task block covers another.
 */
export function packTimelineLanes(
  items: Array<{ task: Task; clippedStart: number; clippedEnd: number }>,
  minVisualMinutes: number,
): PackedTimelineEvent[] {
  const sorted = items
    .map((item) => ({
      ...item,
      visEnd: Math.max(item.clippedEnd, item.clippedStart + minVisualMinutes),
    }))
    .sort((a, b) => a.clippedStart - b.clippedStart || (b.clippedEnd - b.clippedStart) - (a.clippedEnd - a.clippedStart) || a.task.id.localeCompare(b.task.id));

  const out: PackedTimelineEvent[] = [];
  let cluster: Array<typeof sorted[number] & { lane?: number }> = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length === 0) return;
    const laneEnds: number[] = [];
    for (const item of cluster) {
      let lane = laneEnds.findIndex((end) => end <= item.clippedStart);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.visEnd);
      } else {
        laneEnds[lane] = item.visEnd;
      }
      item.lane = lane;
    }
    const cols = laneEnds.length;
    for (const item of cluster) {
      out.push({
        task: item.task,
        clippedStart: item.clippedStart,
        clippedEnd: item.clippedEnd,
        lane: item.lane ?? 0,
        cols,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.clippedStart >= clusterEnd) flush();
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.visEnd);
  }
  flush();
  return out;
}

const priorityClass = (p: Task['priority']) => {
  if (p === 'P1') return 'is-p1';
  if (p === 'P2') return 'is-p2';
  if (p === 'P3') return 'is-p3';
  return '';
};

const priorityColorVar = (p: Task['priority']) => {
  if (p === 'P1') return 'var(--p1-solid, #8a5cf6)';
  if (p === 'P2') return 'var(--p2-solid, #1d74f5)';
  if (p === 'P3') return 'var(--p3-solid, #f97316)';
  return 'var(--pnone-solid, #10b981)';
};

const priorityLabel = (p: Task['priority'], zh: boolean) => {
  if (p === 'none') return zh ? '临时' : 'One-time';
  return p;
};

const formatDur = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const RingSvg: React.FC<{ pct: number }> = ({ pct }) => {
  const r = 18.5;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return (
    <div className="w5c-ring" aria-hidden="true">
      <svg viewBox="0 0 46 46">
        <circle cx="23" cy="23" r={r} fill="none" stroke="var(--w5c-line)" strokeWidth="4.5" />
        <circle
          cx="23"
          cy="23"
          r={r}
          fill="none"
          stroke="var(--w5c-accent)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={c.toFixed(1)}
          strokeDashoffset={off.toFixed(1)}
        />
      </svg>
      <b>{pct}%</b>
    </div>
  );
};

export const DesktopW5CWorkbench: React.FC<DesktopW5CWorkbenchProps> = ({
  selectedDate,
  isToday,
  timelineMode,
  dailyTasks,
  inboxTasks,
  scheduledTasks,
  activeTask,
  restoredTimerState,
  refreshToken,
  onQuickCreateTask,
  onQuickToggleDone,
  onStartFocus,
  onTogglePauseSession,
  onOpenCurrentSession,
  onScheduleTask,
  onClickSlot,
  onDropTaskToTime,
  onDragStart,
  onOpenSettingsHabits,
  onOpenBatchReschedule,
  onSaveTaskNote,
}) => {
  const { language } = useLanguage();
  const zh = language === 'zh';

  const [filter, setFilter] = useState<'all' | 'P1' | 'P2' | 'P3' | 'none'>('all');
  const [draftName, setDraftName] = useState('');
  const [draftDuration, setDraftDuration] = useState<number>(25);
  const [doneOpen, setDoneOpen] = useState(true);
  const [activeJump, setActiveJump] = useState<'8' | '12' | '18' | 'now'>('now');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const [habits, setHabits] = useState<Habit[]>(() => getHabits());
  const calScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHabits(getHabits());
  }, [refreshToken, selectedDate]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const visibleTasks = useMemo(
    () => dailyTasks.filter((t) => t.status !== 'deleted'),
    [dailyTasks],
  );
  const activeInbox = useMemo(
    () => inboxTasks.filter((t) => t.status !== 'completed' && t.status !== 'deleted'),
    [inboxTasks],
  );
  const filteredInbox = useMemo(
    () => (filter === 'all' ? activeInbox : activeInbox.filter((t) => t.priority === filter)),
    [activeInbox, filter],
  );
  const completedTasks = useMemo(
    () => visibleTasks.filter((t) => t.status === 'completed'),
    [visibleTasks],
  );
  const totalCount = visibleTasks.length;
  const doneCount = completedTasks.length;
  const donePct = totalCount ? Math.round((doneCount * 100) / totalCount) : 0;
  const pendingMinutes = activeInbox.reduce((s, t) => s + t.durationMinutes, 0);
  const remainingMinutes = visibleTasks
    .filter((t) => t.status !== 'completed')
    .reduce((s, t) => s + t.durationMinutes, 0);

  const startHr = timelineMode === 'fullDay' ? 0 : 8;
  const endHr = timelineMode === 'fullDay' ? 24 : 22;
  const pxPerHr = 60;
  const pxPerMin = pxPerHr / 60;
  const minEventHeight = 24;
  const totalAxisHeight = (endHr - startHr) * pxPerHr;
  const autoScrolledKeyRef = useRef<string>('');

  // Auto-scroll timeline near the current time (once per date / mode) without overriding user scrolls
  useEffect(() => {
    const key = `${selectedDate}:${timelineMode}:${isToday ? 'today' : 'other'}`;
    if (autoScrolledKeyRef.current === key) return;
    autoScrolledKeyRef.current = key;
    const el = calScrollRef.current;
    if (!el) return;
    const targetHr = isToday
      ? Math.max(startHr, Math.min(endHr - 2, nowMinutes / 60 - 1.5))
      : startHr;
    el.scrollTop = Math.max(0, (targetHr - startHr) * pxPerHr);
  }, [endHr, isToday, nowMinutes, pxPerHr, selectedDate, startHr, timelineMode]);

  const packedEvents = useMemo(() => {
    const visible = scheduledTasks
      .map((task) => {
        const range = getTaskTimeRange(task);
        if (range.end <= startHr * 60 || range.start >= endHr * 60) return null;
        return {
          task,
          clippedStart: Math.max(range.start, startHr * 60),
          clippedEnd: Math.min(range.end, endHr * 60),
        };
      })
      .filter((x): x is { task: Task; clippedStart: number; clippedEnd: number } => x !== null);
    const minVisualMinutes = Math.ceil((minEventHeight + 2) / pxPerMin);
    return packTimelineLanes(visible, minVisualMinutes);
  }, [endHr, minEventHeight, pxPerMin, scheduledTasks, startHr]);

  // Priority completion progress bars
  const pStats = useMemo(
    () => (['P1', 'P2', 'P3'] as const).map((p) => {
      const list = visibleTasks.filter((t) => t.priority === p);
      const done = list.filter((t) => t.status === 'completed').length;
      return {
        priority: p,
        done,
        total: list.length,
        pct: list.length ? Math.round((done * 100) / list.length) : 0,
      };
    }),
    [visibleTasks],
  );

  // H-version floating capsule mix bar (planned duration across today's tasks)
  const mix = useMemo(() => {
    const sums: Record<Task['priority'], number> = { P1: 0, P2: 0, P3: 0, none: 0 };
    for (const t of visibleTasks) {
      sums[t.priority] += t.durationMinutes;
    }
    const total = sums.P1 + sums.P2 + sums.P3 + sums.none;
    return { sums, total };
  }, [visibleTasks]);

  // Task shown in Focus Hero & Note editor (never invents fake data)
  const heroFallbackTask = useMemo(() => {
    const selected = selectedTaskId
      ? visibleTasks.find((t) => t.id === selectedTaskId && t.status !== 'completed')
      : null;
    if (selected) return selected;
    const nextScheduled = scheduledTasks
      .filter((t) => t.status !== 'completed')
      .slice()
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))[0];
    return nextScheduled || activeInbox[0] || null;
  }, [activeInbox, scheduledTasks, selectedTaskId, visibleTasks]);

  const upNextTasks = useMemo(() => {
    const focusId = activeTask?.id || restoredTimerState?.taskId || heroFallbackTask?.id;
    return scheduledTasks
      .filter((t) => t.status !== 'completed' && t.id !== focusId)
      .slice()
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
      .slice(0, 2);
  }, [activeTask?.id, heroFallbackTask?.id, restoredTimerState?.taskId, scheduledTasks]);

  const noteTargetTask = activeTask || heroFallbackTask || visibleTasks[0] || null;
  const [noteDraft, setNoteDraft] = useState(noteTargetTask?.note || '');
  useEffect(() => {
    setNoteDraft(noteTargetTask?.note || '');
  }, [noteTargetTask?.id, noteTargetTask?.note]);

  const handleQuickSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const name = draftName.trim();
    if (!name) return;
    onQuickCreateTask({ name, durationMinutes: draftDuration, priority: 'none' });
    setDraftName('');
  };

  const handleJump = (target: '8' | '12' | '18' | 'now') => {
    setActiveJump(target);
    const el = calScrollRef.current;
    if (!el) return;
    const hr = target === 'now' ? Math.max(startHr, nowMinutes / 60 - 2) : Number(target);
    el.scrollTo({ top: Math.max(0, (hr - startHr) * pxPerHr), behavior: 'smooth' });
  };

  const hours = useMemo(() => {
    const list: number[] = [];
    for (let h = startHr; h < endHr; h += 1) list.push(h);
    return list;
  }, [startHr, endHr]);

  const showNowLine = isToday && nowMinutes >= startHr * 60 && nowMinutes <= endHr * 60;
  const nowTop = (nowMinutes - startHr * 60) * pxPerMin - 7;

  return (
    <div className="w5c-grid" data-slot="w5c-workbench">
      {/* LEFT COLUMN: Single Unified Quick-Add + Pending + Completed + Habits shortcut */}
      <section className="w5c-panel is-fill" data-guide-target="inbox" aria-label={zh ? '待安排' : 'Inbox'}>
        <div className="w5c-panel-head">
          <h2>
            <InboxIcon size={14} aria-hidden="true" />
            <span>{zh ? '待安排' : 'Inbox'}</span>
            <span className="w5c-cnt">{activeInbox.length}</span>
          </h2>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {onOpenBatchReschedule && (
              <button
                type="button"
                className="w5c-link-btn"
                onClick={onOpenBatchReschedule}
              >
                {zh ? '批量改期' : 'Batch'}
              </button>
            )}
            <span className="w5c-subtag">{formatDur(pendingMinutes)}</span>
          </div>
        </div>

        <div className="w5c-filter-chips" role="group" aria-label={zh ? '优先级筛选' : 'Filter by priority'}>
          {(['all', 'P1', 'P2', 'P3', 'none'] as const).map((key) => (
            <button
              key={key}
              type="button"
              className="w5c-filter-chip"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {key === 'all' ? (zh ? '全部' : 'All') : priorityLabel(key, zh)}
            </button>
          ))}
        </div>

        <form className="w5c-quick-add" onSubmit={handleQuickSubmit}>
          <div className="w5c-quick-add-row">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={zh ? '输入临时任务…' : 'Quick add task…'}
              aria-label={zh ? '输入临时任务' : 'New one-time task'}
            />
            <button type="submit" disabled={!draftName.trim()}>
              {zh ? '添加' : 'Add'}
            </button>
          </div>
          <div className="w5c-dur-pills" role="group" aria-label={zh ? '任务时长' : 'Task duration'}>
            {DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                className="w5c-dur-pill"
                aria-pressed={draftDuration === d}
                onClick={() => setDraftDuration(d)}
              >
                {d}m
              </button>
            ))}
          </div>
        </form>

        <div className="w5c-panel-scroll">
          {filteredInbox.length === 0 ? (
            <p style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--w5c-muted)', padding: '14px 0', margin: 0 }}>
              {zh ? '暂无待安排任务' : 'No unscheduled tasks'}
            </p>
          ) : (
            <div className="w5c-task-list">
              {filteredInbox.map((task) => (
                <div
                  key={task.id}
                  data-task-id={task.id}
                  className={`w5c-trow ${priorityClass(task.priority)}`}
                  draggable
                  onDragStart={(e) => onDragStart(task, e)}
                >
                  <div className="w5c-trow-head">
                    <button
                      type="button"
                      className="w5c-trow-title"
                      title={task.name}
                      onClick={() => {
                        setSelectedTaskId(task.id);
                        onScheduleTask(task);
                      }}
                    >
                      {task.name}
                    </button>
                    <button
                      type="button"
                      className="w5c-circ is-check"
                      aria-label={zh ? '标记完成' : 'Mark complete'}
                      onClick={() => onQuickToggleDone(task)}
                    >
                      <Check size={11} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="w5c-trow-foot">
                    <span className="w5c-tmeta">
                      {task.durationMinutes} {zh ? '分钟' : 'min'} · {priorityLabel(task.priority, zh)}
                    </span>
                    <div className="w5c-tops">
                      <button
                        type="button"
                        className="w5c-sched-btn"
                        onClick={() => onScheduleTask(task)}
                      >
                        {zh ? '排期' : 'Plan'}
                      </button>
                      {isToday && (
                        <button
                          type="button"
                          className="w5c-circ is-play"
                          aria-label={zh ? '开始专注' : 'Start focus'}
                          onClick={() => onStartFocus(task)}
                        >
                          <Play size={11} fill="currentColor" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="w5c-sec-sep"
            aria-expanded={doneOpen}
            onClick={() => setDoneOpen((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {zh ? '已完成' : 'Completed'}
              <span className="w5c-cnt">{doneCount}</span>
            </span>
            <ChevronDown
              size={13}
              aria-hidden="true"
              style={{ transform: doneOpen ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform 0.15s' }}
            />
          </button>

          {doneOpen && completedTasks.length > 0 && (
            <div className="w5c-task-list" style={{ marginTop: 4 }}>
              {completedTasks.map((task) => (
                <div
                  key={task.id}
                  data-task-id={task.id}
                  className={`w5c-trow is-done ${priorityClass(task.priority)}`}
                >
                  <div className="w5c-trow-head">
                    <span className="w5c-trow-title" title={task.name}>{task.name}</span>
                    <button
                      type="button"
                      className="w5c-circ is-check on"
                      aria-label={zh ? '恢复任务' : 'Undo complete'}
                      onClick={() => onQuickToggleDone(task)}
                    >
                      <Check size={11} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="w5c-trow-foot">
                    <span className="w5c-tmeta">
                      {task.startTime ? `${task.startTime} · ` : ''}
                      {task.durationMinutes} {zh ? '分钟' : 'min'} · {priorityLabel(task.priority, zh)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="w5c-habit-card">
          <div className="w5c-habit-head">
            <span>
              <Repeat size={12} aria-hidden="true" />
              {zh ? '常用习惯' : 'Habits'}
            </span>
            <button type="button" className="w5c-link-btn" onClick={onOpenSettingsHabits}>
              {zh ? '管理 ›' : 'Manage ›'}
            </button>
          </div>
          {habits.length === 0 ? (
            <button type="button" className="w5c-hpill" onClick={onOpenSettingsHabits}>
              <span className="w5c-hpill-dot">{zh ? '前往设置新增习惯' : 'Add habits in Settings'}</span>
              <em>›</em>
            </button>
          ) : (
            <div className="w5c-habit-pills">
              {habits.slice(0, 2).map((habit) => {
                const todayInstance = visibleTasks.find((t) => t.habitId === habit.id && t.status !== 'completed');
                return (
                  <button
                    key={habit.id}
                    type="button"
                    className="w5c-hpill"
                    title={habit.name}
                    onClick={() => {
                      if (todayInstance) {
                        setSelectedTaskId(todayInstance.id);
                        if (todayInstance.status === 'inbox') onScheduleTask(todayInstance);
                      } else {
                        onOpenSettingsHabits();
                      }
                    }}
                  >
                    <span className="w5c-hpill-dot">
                      <i style={{ background: priorityColorVar(habit.priority) }} aria-hidden="true" />
                      {habit.name}
                    </span>
                    <em>{habit.defaultDurationMinutes}m</em>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* CENTER COLUMN: Full 08:00–22:00 Proportional Timeline */}
      <section className="w5c-panel is-fill" data-guide-target="timeline" aria-label={zh ? '比例时间轴' : 'Timeline'}>
        <div className="w5c-panel-head">
          <h2>
            <Clock size={14} aria-hidden="true" />
            <span>{zh ? '比例时间轴' : 'Timeline'}</span>
            <span className="w5c-cnt">
              {String(startHr).padStart(2, '0')}–{String(endHr).padStart(2, '0')}
            </span>
          </h2>
          <div className="w5c-tl-tools">
            <div className="w5c-jump-pills" role="group" aria-label={zh ? '跳转时段' : 'Jump to period'}>
              {([
                ['8', zh ? '上午' : 'AM'],
                ['12', zh ? '下午' : 'PM'],
                ['18', zh ? '晚间' : 'Eve'],
                ['now', zh ? '现在' : 'Now'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={activeJump === key ? 'on' : undefined}
                  onClick={() => handleJump(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="w5c-subtag">
              {scheduledTasks.length} {zh ? '项' : ''}
            </span>
          </div>
        </div>

        <div className="w5c-cal-scroll" ref={calScrollRef}>
          <div className="w5c-cal-axis" style={{ height: totalAxisHeight + 18 }}>
            {hours.map((h) => {
              const hourLabel = `${String(h).padStart(2, '0')}:00`;
              const halfLabel = `${String(h).padStart(2, '0')}:30`;
              const bandText = h === 8
                ? (zh ? '上午' : 'AM')
                : h === 12
                  ? (zh ? '下午' : 'PM')
                  : h === 18
                    ? (zh ? '晚间' : 'Eve')
                    : '';
              const nearNow = showNowLine && Math.abs(nowMinutes - h * 60) < 15;
              return (
                <div
                  key={h}
                  className={`w5c-cal-hour${bandText ? ' is-band' : ''}`}
                  data-timeline-time={hourLabel}
                  style={{ top: (h - startHr) * pxPerHr, height: pxPerHr }}
                >
                  <span className="w5c-hr-lbl" style={nearNow ? { visibility: 'hidden' } : undefined}>
                    {hourLabel}
                    {bandText && <span className="w5c-band-sub">{bandText}</span>}
                  </span>
                  <div className="w5c-slot-zones">
                    {[hourLabel, halfLabel].map((slotTime) => (
                      <button
                        key={slotTime}
                        type="button"
                        className="w5c-slot-btn"
                        aria-label={zh ? `排入 ${slotTime}` : `Schedule at ${slotTime}`}
                        onClick={() => onClickSlot(slotTime)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const id = e.dataTransfer.getData('text/plain');
                          if (id) onDropTaskToTime(id, slotTime);
                        }}
                      >
                        + {slotTime}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="w5c-cal-end" style={{ top: totalAxisHeight }}>
              <span>{String(endHr).padStart(2, '0')}:00</span>
            </div>

            {showNowLine && (
              <>
                <div className="w5c-now-line" style={{ top: nowTop }}>
                  <em>{minutesToTime(nowMinutes)}</em>
                  <span />
                </div>
                <div className="w5c-now-dot" style={{ top: nowTop + 3.5 }} aria-hidden="true" />
              </>
            )}

            {packedEvents.map(({ task, clippedStart, clippedEnd, lane, cols }) => {
              const range = getTaskTimeRange(task);
              const top = (clippedStart - startHr * 60) * pxPerMin + 1;
              const height = Math.max(minEventHeight, (clippedEnd - clippedStart) * pxPerMin - 2);
              const isDone = task.status === 'completed';
              const isActive = (activeTask?.id || restoredTimerState?.taskId || heroFallbackTask?.id) === task.id;
              const compact = height < 36;
              const laneGap = 3;
              const width = cols > 1
                ? `calc((100% - 49px - ${(cols - 1) * laneGap}px) / ${cols})`
                : 'calc(100% - 49px)';
              const left = cols > 1
                ? `calc(46px + ${lane} * ((100% - 49px - ${(cols - 1) * laneGap}px) / ${cols} + ${laneGap}px))`
                : '46px';
              return (
                <div
                  key={task.id}
                  data-task-id={task.id}
                  data-lane={lane}
                  data-lanes={cols}
                  className={`w5c-cal-ev ${priorityClass(task.priority)}${isDone ? ' is-done' : ''}${isActive ? ' is-active' : ''}`}
                  style={{ top, height, left, width, right: 'auto' }}
                >
                  <button
                    type="button"
                    className="w5c-cal-ev-main"
                    title={task.name}
                    onClick={() => {
                      setSelectedTaskId(task.id);
                      if (!isDone) onScheduleTask(task);
                    }}
                  >
                    <b>
                      {task.name}
                      {compact && (
                        <span style={{ fontWeight: 500, fontSize: 9.5, color: 'var(--w5c-dim)' }}>
                          {' · '}{task.startTime} · {task.durationMinutes}m
                        </span>
                      )}
                    </b>
                    {!compact && (
                      <small>
                        {task.startTime}–{minutesToTime(range.end)} · {task.durationMinutes}m · {priorityLabel(task.priority, zh)}
                      </small>
                    )}
                  </button>
                  <div className="w5c-tops">
                    {isToday && !isDone && (
                      <button
                        type="button"
                        className="w5c-circ is-play"
                        aria-label={zh ? '开始专注' : 'Start focus'}
                        onClick={() => onStartFocus(task)}
                      >
                        <Play size={10} fill="currentColor" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`w5c-circ is-check${isDone ? ' on' : ''}`}
                      aria-label={isDone ? (zh ? '恢复任务' : 'Undo complete') : (zh ? '标记完成' : 'Mark complete')}
                      onClick={() => onQuickToggleDone(task)}
                    >
                      <Check size={10} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN: Hero Focus + Overview + Capsule Mix Bar + Up-next + Active Note */}
      <div className="w5c-col-stack" data-guide-target="focus">
        <DesktopFocusPanel
          activeTask={activeTask}
          fallbackTask={heroFallbackTask}
          restoredState={restoredTimerState}
          onStartFocus={onStartFocus}
          onTogglePause={onTogglePauseSession}
          onOpenCurrentSession={onOpenCurrentSession}
          onToggleComplete={onQuickToggleDone}
        />

        <section className="w5c-panel" aria-label={zh ? '今日完成概览' : 'Today summary'}>
          <div className="w5c-panel-head">
            <h3>{zh ? '今日完成概览' : 'Completion'}</h3>
            <span className="w5c-cnt">{donePct}%</span>
          </div>
          <div className="w5c-comp-row">
            <RingSvg pct={donePct} />
            <div>
              <b style={{ fontSize: 14.5, fontVariantNumeric: 'tabular-nums', color: 'var(--w5c-ink)' }}>
                {doneCount} / {totalCount} {zh ? '项' : 'done'}
              </b>
              <div style={{ fontSize: 11, color: 'var(--w5c-dim)' }}>
                {zh ? `预计剩余 ${formatDur(remainingMinutes)}` : `${formatDur(remainingMinutes)} remaining`}
              </div>
            </div>
          </div>
          <div className="w5c-pbars">
            {pStats.map((row) => (
              <div key={row.priority} className="w5c-pbar-row">
                <span>{row.priority}</span>
                <div className="w5c-pbar-track">
                  <i
                    style={{
                      width: `${row.pct}%`,
                      background: priorityColorVar(row.priority),
                    }}
                  />
                </div>
                <em>{row.done}/{row.total}</em>
              </div>
            ))}
          </div>
        </section>

        <section className="w5c-panel" aria-label={zh ? '今日投入结构' : 'Planned mix'}>
          <div className="w5c-panel-head">
            <h3>{zh ? '今日投入结构' : 'Planned mix'}</h3>
            <span className="w5c-subtag">
              {zh ? `计划 ${formatDur(mix.total)}` : `Plan ${formatDur(mix.total)}`}
            </span>
          </div>
          <div className={`w5c-mix-bar${mix.total === 0 ? ' is-empty' : ''}`}>
            {mix.total > 0 && (['P1', 'P2', 'P3', 'none'] as const).map((p) => (
              mix.sums[p] > 0 ? (
                <i
                  key={p}
                  style={{
                    width: `${((mix.sums[p] * 100) / mix.total).toFixed(1)}%`,
                    background: priorityColorVar(p),
                  }}
                />
              ) : null
            ))}
          </div>
          <div className="w5c-mix-grid">
            {(['P1', 'P2', 'P3', 'none'] as const).map((p) => {
              const pct = mix.total ? Math.round((mix.sums[p] * 100) / mix.total) : 0;
              return (
                <div key={p} className="w5c-mix-item">
                  <span>
                    <i style={{ background: priorityColorVar(p) }} aria-hidden="true" />
                    {priorityLabel(p, zh)}
                  </span>
                  <small>
                    {formatDur(mix.sums[p])}
                    <b>{pct}%</b>
                  </small>
                </div>
              );
            })}
          </div>
        </section>

        <section className="w5c-panel is-fill" aria-label={zh ? '接下来与任务备注' : 'Up next and note'}>
          <div className="w5c-panel-head">
            <h3>
              <Zap size={13} aria-hidden="true" />
              <span>{zh ? '接下来' : 'Up next'}</span>
            </h3>
            <span className="w5c-subtag">{zh ? '一键开专' : 'Quick start'}</span>
          </div>
          {upNextTasks.length === 0 ? (
            <p style={{ margin: 0, fontSize: 11.5, color: 'var(--w5c-muted)' }}>
              {zh ? '暂无更多已排期任务' : 'No more scheduled tasks'}
            </p>
          ) : (
            <div className="w5c-uplist">
              {upNextTasks.map((task) => (
                <div key={task.id} className="w5c-upitem">
                  <div className="w5c-upitem-l">
                    <i style={{ background: priorityColorVar(task.priority) }} aria-hidden="true" />
                    <div style={{ minWidth: 0 }}>
                      <b title={task.name}>{task.name}</b>
                      <small>{task.startTime} · {task.durationMinutes}m</small>
                    </div>
                  </div>
                  {isToday && (
                    <button
                      type="button"
                      className="w5c-circ is-play"
                      aria-label={zh ? '开始专注' : 'Start focus'}
                      onClick={() => onStartFocus(task)}
                    >
                      <Play size={10} fill="currentColor" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="w5c-panel-head" style={{ marginTop: 8, marginBottom: 5 }}>
            <h3>
              <FileText size={13} aria-hidden="true" />
              <span>{zh ? '任务备注' : 'Task note'}</span>
            </h3>
            {noteTargetTask && (
              <span
                className="w5c-subtag"
                style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis' }}
                title={noteTargetTask.name}
              >
                {noteTargetTask.name}
              </span>
            )}
          </div>
          <textarea
            className="w5c-note-area"
            value={noteDraft}
            disabled={!noteTargetTask}
            placeholder={
              noteTargetTask
                ? (zh ? '记下当前任务的要点或干扰项（失焦保存）…' : 'Notes for this task (saved on blur)…')
                : (zh ? '添加或选中任务后可记录备注' : 'Select a task to add notes')
            }
            aria-label={zh ? '当前任务备注' : 'Active task note'}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => {
              if (noteTargetTask && (noteTargetTask.note || '') !== noteDraft.trim()) {
                onSaveTaskNote(noteTargetTask, noteDraft);
              }
            }}
          />
        </section>
      </div>
    </div>
  );
};

export default DesktopW5CWorkbench;
