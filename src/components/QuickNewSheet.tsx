import React, { useEffect, useRef, useState } from 'react';
import { Dialog } from '../ui';
import { Priority } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { addHabit, getHabits } from '../services/storage';

interface QuickNewSheetProps {
  open: boolean;
  initialTab?: 'task' | 'habit';
  onClose: () => void;
  onCreateTask: (input: { name: string; durationMinutes: number }) => void;
  onHabitAdded: () => void;
  onManageHabits: () => void;
  onError: (error: unknown) => void;
}

const DURATION_PRESETS = [15, 25, 45, 60] as const;

export const QuickNewSheet: React.FC<QuickNewSheetProps> = ({
  open,
  initialTab = 'task',
  onClose,
  onCreateTask,
  onHabitAdded,
  onManageHabits,
  onError,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';
  const [tab, setTab] = useState<'task' | 'habit'>(initialTab);
  const [habitCount, setHabitCount] = useState(0);

  // Task form state (manual task stays priority='none' to preserve real data contract)
  const [taskName, setTaskName] = useState('');
  const [taskDur, setTaskDur] = useState('25');
  const [taskError, setTaskError] = useState('');

  // Habit form state (P1 / P2 / P3)
  const [habitName, setHabitName] = useState('');
  const [habitDur, setHabitDur] = useState('30');
  const [habitPrio, setHabitPrio] = useState<Priority>('P2');
  const [habitQuota, setHabitQuota] = useState(1);
  const [habitRepeat, setHabitRepeat] = useState<'daily' | 'workdays'>('daily');
  const [habitError, setHabitError] = useState('');

  const taskInputRef = useRef<HTMLInputElement>(null);
  const habitInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setHabitCount(getHabits().length);
    setTaskError('');
    setHabitError('');
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      if (tab === 'task') taskInputRef.current?.focus({ preventScroll: true });
      else habitInputRef.current?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, tab]);

  const resetForms = () => {
    setTaskName('');
    setTaskDur('25');
    setTaskError('');
    setHabitName('');
    setHabitDur('30');
    setHabitPrio('P2');
    setHabitQuota(1);
    setHabitRepeat('daily');
    setHabitError('');
  };

  const handleClose = () => {
    resetForms();
    onClose();
  };

  const handleTaskSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = taskName.trim();
    const mins = Number(taskDur);
    if (!trimmed) {
      setTaskError(zh ? '请输入任务名称' : 'Task name is required');
      taskInputRef.current?.focus();
      return;
    }
    if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
      setTaskError(zh ? '请输入 1–180 之间的整数分钟' : 'Enter whole minutes between 1 and 180');
      return;
    }
    onCreateTask({ name: trimmed, durationMinutes: mins });
    resetForms();
  };

  const handleHabitSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = habitName.trim();
    const mins = Number(habitDur);
    if (!trimmed) {
      setHabitError(zh ? '请输入习惯名称' : 'Habit name is required');
      habitInputRef.current?.focus();
      return;
    }
    if (!Number.isInteger(mins) || mins < 1 || mins > 180) {
      setHabitError(zh ? '请输入 1–180 之间的整数分钟' : 'Enter whole minutes between 1 and 180');
      return;
    }
    try {
      const weekdays = habitRepeat === 'workdays' ? [1, 2, 3, 4, 5] : undefined;
      addHabit(trimmed, habitPrio, habitQuota, mins, 'permanent', undefined, undefined, undefined, weekdays);
      resetForms();
      onHabitAdded();
      onClose();
    } catch (error) {
      onError(error);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      size="sm"
      sheet
      title={zh ? '新增' : 'New'}
      closeLabel={t('close')}
      bodyPadding="md"
    >
      <div className="h-new-sheet">
        <div className="h-mini-tabs" role="tablist" aria-label={zh ? '新增类型' : 'Item type'}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'task'}
            onClick={() => setTab('task')}
          >
            {zh ? '临时任务' : 'One-time'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'habit'}
            onClick={() => setTab('habit')}
          >
            {zh ? '习惯' : 'Habit'}
          </button>
        </div>

        {tab === 'task' ? (
          <form className="h-quick-form" onSubmit={handleTaskSubmit} noValidate>
            <label className="h-field-label">
              <span>{zh ? '任务名称' : 'Task name'}</span>
              <input
                ref={taskInputRef}
                type="text"
                maxLength={64}
                placeholder={zh ? '例如，整理实验数据' : 'e.g. Draft experiment notes'}
                value={taskName}
                onChange={(e) => { setTaskName(e.target.value); if (taskError) setTaskError(''); }}
                required
              />
            </label>

            <div className="h-field-label">
              <span>{zh ? '预计时长（分钟）' : 'Duration (minutes)'}</span>
              <div className="h-dur-pills">
                {DURATION_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={taskDur === String(d)}
                    onClick={() => { setTaskDur(String(d)); if (taskError) setTaskError(''); }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={180}
                value={taskDur}
                aria-label={zh ? '自定义分钟数' : 'Custom minutes'}
                onChange={(e) => { setTaskDur(e.target.value); if (taskError) setTaskError(''); }}
                required
              />
            </div>

            {taskError && <p className="h-form-error" role="alert">{taskError}</p>}

            <button type="submit" className="h-confirm-primary">
              {zh ? '添加到待安排' : 'Add to inbox'}
            </button>
            <button
              type="button"
              className="h-manage-link"
              onClick={() => { handleClose(); onManageHabits(); }}
            >
              {zh ? `管理已有习惯 (${habitCount})` : `Manage habits (${habitCount})`}
            </button>
          </form>
        ) : (
          <form className="h-quick-form" onSubmit={handleHabitSubmit} noValidate>
            <label className="h-field-label">
              <span>{zh ? '习惯名称' : 'Habit name'}</span>
              <input
                ref={habitInputRef}
                type="text"
                maxLength={64}
                placeholder={zh ? '例如，英语长难句精读' : 'e.g. Reading practice'}
                value={habitName}
                onChange={(e) => { setHabitName(e.target.value); if (habitError) setHabitError(''); }}
                required
              />
            </label>

            <div className="h-field-label">
              <span>{zh ? '单次时长（分钟）' : 'Duration (minutes)'}</span>
              <div className="h-dur-pills">
                {DURATION_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={habitDur === String(d)}
                    onClick={() => { setHabitDur(String(d)); if (habitError) setHabitError(''); }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={180}
                value={habitDur}
                aria-label={zh ? '自定义习惯分钟数' : 'Custom habit minutes'}
                onChange={(e) => { setHabitDur(e.target.value); if (habitError) setHabitError(''); }}
                required
              />
            </div>

            <div className="h-field-label">
              <span>{zh ? '优先级' : 'Priority'}</span>
              <div className="h-prio-pills" role="group" aria-label={zh ? '习惯优先级' : 'Habit priority'}>
                {(['P1', 'P2', 'P3'] as const).map((p, idx) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={habitPrio === p}
                    onClick={() => setHabitPrio(p)}
                  >
                    {zh ? `${p} ${['重点', '重要', '常规'][idx]}` : p}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-inline-row">
              <label className="h-field-label">
                <span>{zh ? '每日次数' : 'Daily quota'}</span>
                <select value={habitQuota} onChange={(e) => setHabitQuota(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((q) => (
                    <option key={q} value={q}>{zh ? `${q} 次` : `${q}x`}</option>
                  ))}
                </select>
              </label>
              <label className="h-field-label">
                <span>{zh ? '重复频率' : 'Repeat'}</span>
                <select value={habitRepeat} onChange={(e) => setHabitRepeat(e.target.value as 'daily' | 'workdays')}>
                  <option value="daily">{zh ? '每天' : 'Daily'}</option>
                  <option value="workdays">{zh ? '工作日' : 'Weekdays'}</option>
                </select>
              </label>
            </div>

            {habitError && <p className="h-form-error" role="alert">{habitError}</p>}

            <button type="submit" className="h-confirm-primary">
              {zh ? '保存习惯' : 'Save habit'}
            </button>
            <button
              type="button"
              className="h-manage-link"
              onClick={() => { handleClose(); onManageHabits(); }}
            >
              {zh ? `管理已有习惯 (${habitCount})` : `Manage habits (${habitCount})`}
            </button>
          </form>
        )}
      </div>
    </Dialog>
  );
};

export default QuickNewSheet;
