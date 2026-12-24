import React, { useEffect, useMemo, useState } from 'react';
import { Inbox } from 'lucide-react';
import { Dialog, Empty } from '../ui';
import { Task } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import {
  TIMELINE_END_HOUR,
  TIMELINE_INTERVAL_MINUTES,
  TIMELINE_START_HOUR,
  TimelineMode,
  getAvailableStartTimes,
  getTaskTimeRange,
  hasSchedulingConflict,
  isTaskStartInPastForDate,
  isTaskWithinDay,
  minutesToTime,
  timeToMinutes,
} from '../services/scheduling';

interface QuickScheduleSheetProps {
  task: Task | null;
  dailyTasks: Task[];
  timelineMode: TimelineMode;
  intervalMinutes?: typeof TIMELINE_INTERVAL_MINUTES;
  onConfirm: (task: Task, startTime: string) => void;
  onUnschedule: (task: Task) => void;
  onClose: () => void;
}

export const QuickScheduleSheet: React.FC<QuickScheduleSheetProps> = ({
  task,
  dailyTasks,
  timelineMode,
  intervalMinutes = TIMELINE_INTERVAL_MINUTES,
  onConfirm,
  onUnschedule,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';

  const startHour = timelineMode === 'fullDay' ? 0 : TIMELINE_START_HOUR;
  const endHour = TIMELINE_END_HOUR;

  const availableTimes = useMemo(() => {
    if (!task) return [];
    return getAvailableStartTimes(dailyTasks, task, timelineMode, intervalMinutes);
  }, [dailyTasks, task, timelineMode, intervalMinutes]);

  const initialTime = task?.startTime || availableTimes[0] || minutesToTime(startHour * 60);
  const [customHour, setCustomHour] = useState(() => Number(initialTime.split(':')[0]) || startHour);
  const [customMinute, setCustomMinute] = useState(() => Number(initialTime.split(':')[1]) || 0);

  useEffect(() => {
    if (!task) return;
    const base = task.startTime || availableTimes[0] || minutesToTime(startHour * 60);
    const [h, m] = base.split(':').map(Number);
    setCustomHour(h);
    setCustomMinute(m);
  }, [task?.id, task?.startTime, startHour, availableTimes]);

  if (!task) return null;

  const isScheduled = task.status === 'scheduled' && Boolean(task.startTime);
  const customTime = `${String(customHour).padStart(2, '0')}:${String(customMinute).padStart(2, '0')}`;
  const customStartMin = timeToMinutes(customTime);
  const customEndLabel = minutesToTime(customStartMin + task.durationMinutes);
  const customPast = customTime !== task.startTime && isTaskStartInPastForDate(task.date, customTime, new Date(), intervalMinutes);
  const customWithin = isTaskWithinDay(customTime, task.durationMinutes);
  const customConflict = hasSchedulingConflict(dailyTasks, customTime, task.durationMinutes, task.id);
  const customValid = customWithin && !customPast && !customConflict;

  const prioText = task.priority === 'none' ? (zh ? '临时' : 'One-time') : task.priority;
  const currentRangeLabel = isScheduled && task.startTime
    ? `${task.startTime} – ${minutesToTime(getTaskTimeRange(task).end)}`
    : (zh ? '未排期' : 'Unscheduled');

  const hours = Array.from({ length: endHour - startHour + 1 }, (_, idx) => startHour + idx);
  const minutesList = Array.from({ length: 60 }, (_, idx) => idx);

  return (
    <Dialog
      open={Boolean(task)}
      onClose={onClose}
      size="sm"
      sheet
      title={
        isScheduled
          ? (zh ? `调整时间 · ${task.name}` : `Reschedule · ${task.name}`)
          : (zh ? `排期 · ${task.name}` : `Schedule · ${task.name}`)
      }
      closeLabel={t('close')}
      bodyPadding="md"
    >
      <div className="h-sched-sheet">
        <p className="h-sheet-hint">
          {currentRangeLabel} · {task.durationMinutes} {zh ? '分钟' : 'min'} · {prioText}
        </p>

        {availableTimes.length > 0 ? (
          <div className="h-slot-grid" role="group" aria-label={zh ? '可选时间点' : 'Available times'}>
            {availableTimes.map((time) => (
              <button
                key={time}
                type="button"
                className={task.startTime === time ? 'is-current' : undefined}
                onClick={() => onConfirm(task, time)}
              >
                {time}
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title={zh
              ? `今天没有足够放下 ${task.durationMinutes} 分钟的连续空档。`
              : `No ${task.durationMinutes}-min continuous free slot today.`}
          />
        )}

        {isScheduled && (
          <button
            type="button"
            className="h-unplan-btn"
            onClick={() => onUnschedule(task)}
          >
            <Inbox size={16} aria-hidden="true" />
            <span>{zh ? '移回待安排' : 'Move to inbox'}</span>
          </button>
        )}

        <details className="h-exact-fold">
          <summary>{zh ? '自定分钟（可选）▾' : 'Custom minute (optional) ▾'}</summary>
          <div className="h-time-pair">
            <select
              aria-label={zh ? '小时' : 'Hour'}
              value={customHour}
              onChange={(event) => setCustomHour(Number(event.target.value))}
            >
              {hours.map((h) => (
                <option key={h} value={h}>{String(h).padStart(2, '0')}</option>
              ))}
            </select>
            <b aria-hidden="true">:</b>
            <select
              aria-label={zh ? '分钟' : 'Minute'}
              value={customMinute}
              onChange={(event) => setCustomMinute(Number(event.target.value))}
            >
              {minutesList.map((m) => (
                <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
              ))}
            </select>
          </div>
          <p className={`h-time-result ${customValid ? '' : 'is-bad'}`} role="status">
            {customValid
              ? (zh ? `${customTime} – ${customEndLabel} · ${task.durationMinutes} 分钟` : `${customTime} – ${customEndLabel} · ${task.durationMinutes} min`)
              : customPast
                ? (zh ? '该时间已过，请选择之后的时间' : 'This time has passed')
                : (zh
                  ? `与已有任务重叠或超出 ${String(startHour).padStart(2, '0')}:00–24:00`
                  : `Overlaps existing task or out of range`)}
          </p>
          <button
            type="button"
            className="h-confirm-primary"
            disabled={!customValid}
            onClick={() => onConfirm(task, customTime)}
          >
            {zh ? '确认排期' : 'Confirm schedule'}
          </button>
        </details>
      </div>
    </Dialog>
  );
};

export default QuickScheduleSheet;
