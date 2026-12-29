import React, { useEffect, useRef, useState } from 'react';
import { Dialog } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import { addGoal, addHabit, getGoals, getHabits } from '../services/storage';
import HabitForm, { HabitFormPayload } from './HabitForm';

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
const HABIT_FORM_ID = 'quick-new-habit-form';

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
  const [goalOptions, setGoalOptions] = useState(() => getGoals());
  const [habitResetToken, setHabitResetToken] = useState(0);

  // Task form state (manual task stays priority='none' to preserve real data contract)
  const [taskName, setTaskName] = useState('');
  const [taskDur, setTaskDur] = useState('25');
  const [taskError, setTaskError] = useState('');

  const taskInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setHabitCount(getHabits().length);
    setGoalOptions(getGoals());
    setTaskError('');
    setHabitResetToken((n) => n + 1);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'task') return;
    const id = window.setTimeout(() => {
      taskInputRef.current?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, tab]);

  const resetForms = () => {
    setTaskName('');
    setTaskDur('25');
    setTaskError('');
    setHabitResetToken((n) => n + 1);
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

  const handleHabitSave = (payload: HabitFormPayload) => {
    try {
      const goal = payload.goalName ? addGoal(payload.goalName) : null;
      addHabit(
        payload.name,
        payload.priority,
        payload.dailyQuota,
        payload.defaultDurationMinutes,
        payload.effectiveType,
        payload.startDate,
        payload.endDate,
        goal?.id,
        payload.weekdays,
      );
      resetForms();
      setHabitCount(getHabits().length);
      setGoalOptions(getGoals());
      onHabitAdded();
      onClose();
    } catch (error) {
      onError(error);
    }
  };

  const habitFooter = tab === 'habit' ? (
    <div className="flex w-full flex-col gap-1.5">
      <button type="submit" form={HABIT_FORM_ID} className="h-confirm-primary !mt-0">
        {zh ? '保存习惯' : 'Save habit'}
      </button>
      <button
        type="button"
        className="h-manage-link"
        onClick={() => {
          handleClose();
          onManageHabits();
        }}
      >
        {zh ? `管理已有习惯 (${habitCount})` : `Manage habits (${habitCount})`}
      </button>
    </div>
  ) : undefined;

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      size={tab === 'habit' ? 'md' : 'sm'}
      sheet
      title={zh ? '新增' : 'New'}
      closeLabel={t('close')}
      bodyPadding="md"
      footer={habitFooter}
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
          <HabitForm
            formId={HABIT_FORM_ID}
            goalOptions={goalOptions}
            resetToken={habitResetToken}
            autoFocus
            onSave={handleHabitSave}
          />
        )}
      </div>
    </Dialog>
  );
};

export default QuickNewSheet;
