import React, { useEffect, useState } from 'react';
import { CheckboxChip, DatePicker, Field, FieldLegend, FieldSet, Input, NumberField } from '../ui';
import { Goal, Habit, Priority } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import DurationPicker from './DurationPicker';
import PrioritySelector from './PrioritySelector';

export interface HabitFormPayload {
  name: string;
  goalName: string;
  priority: Priority;
  dailyQuota: number;
  defaultDurationMinutes: number;
  effectiveType: 'permanent' | 'range';
  startDate?: string;
  endDate?: string;
  weekdays?: number[];
}

interface HabitFormProps {
  formId: string;
  goalOptions: Goal[];
  initialHabit?: Habit | null;
  resetToken?: number;
  autoFocus?: boolean;
  onSave: (payload: HabitFormPayload) => void;
  onAlert?: (message: string) => void;
}

const getInitialWeekdaysMode = (weekdays?: number[]): 'daily' | 'workdays' | 'custom' => {
  if (!weekdays || weekdays.length === 0) return 'daily';
  return weekdays.join(',') === '1,2,3,4,5' ? 'workdays' : 'custom';
};

/**
 * Full habit creation/editing form shared by QuickNewSheet and HabitConfig's edit/create dialogs.
 * Preserves semantic P1/P2/P3 priority colours and uses tokens.css variables for every other control.
 */
const HabitForm: React.FC<HabitFormProps> = ({
  formId,
  goalOptions,
  initialHabit = null,
  resetToken = 0,
  autoFocus = false,
  onSave,
  onAlert,
}) => {
  const { t, language } = useLanguage();
  const zh = language === 'zh';

  const [name, setName] = useState(initialHabit?.name ?? '');
  const [goalName, setGoalName] = useState(() =>
    initialHabit?.goalId
      ? goalOptions.find((goal) => goal.id === initialHabit.goalId)?.name || ''
      : '',
  );
  const [priority, setPriority] = useState<Priority>(initialHabit?.priority ?? 'P1');
  const [quota, setQuota] = useState(initialHabit?.dailyQuota ?? 1);
  const [duration, setDuration] = useState<number | ''>(initialHabit?.defaultDurationMinutes ?? 25);
  const [effectiveType, setEffectiveType] = useState<'permanent' | 'range'>(initialHabit?.effectiveType ?? 'permanent');
  const [startDate, setStartDate] = useState(initialHabit?.startDate ?? '');
  const [endDate, setEndDate] = useState(initialHabit?.endDate ?? '');
  const [repeatMode, setRepeatMode] = useState<'daily' | 'workdays' | 'custom'>(() =>
    getInitialWeekdaysMode(initialHabit?.weekdays),
  );
  const [customWeekdays, setCustomWeekdays] = useState<number[]>(initialHabit?.weekdays ?? []);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(initialHabit?.name ?? '');
    setGoalName(
      initialHabit?.goalId
        ? goalOptions.find((goal) => goal.id === initialHabit.goalId)?.name || ''
        : '',
    );
    setPriority(initialHabit?.priority ?? 'P1');
    setQuota(initialHabit?.dailyQuota ?? 1);
    setDuration(initialHabit?.defaultDurationMinutes ?? 25);
    setEffectiveType(initialHabit?.effectiveType ?? 'permanent');
    setStartDate(initialHabit?.startDate ?? '');
    setEndDate(initialHabit?.endDate ?? '');
    setRepeatMode(getInitialWeekdaysMode(initialHabit?.weekdays));
    setCustomWeekdays(initialHabit?.weekdays ?? []);
    setError('');
  }, [initialHabit, resetToken]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const habitName = name.trim();
    if (!habitName) {
      setError(zh ? '请输入习惯名称' : 'Habit name is required');
      return;
    }
    if (duration === '' || !Number.isInteger(duration) || duration < 1 || duration > 180) {
      setError(zh ? '请输入 1–180 之间的整数分钟' : 'Enter whole minutes between 1 and 180');
      return;
    }
    if (repeatMode === 'custom' && customWeekdays.length === 0) {
      const msg = t('repeat_choose_day');
      setError(msg);
      onAlert?.(msg);
      return;
    }
    const weekdays = repeatMode === 'daily'
      ? undefined
      : repeatMode === 'workdays'
        ? [1, 2, 3, 4, 5]
        : [...customWeekdays].sort();

    setError('');
    onSave({
      name: habitName,
      goalName: goalName.trim(),
      priority,
      dailyQuota: quota,
      defaultDurationMinutes: duration,
      effectiveType,
      startDate: effectiveType === 'range' ? startDate || undefined : undefined,
      endDate: effectiveType === 'range' ? endDate || undefined : undefined,
      weekdays,
    });
  };

  const optionButtonClass = (active: boolean) =>
    `min-h-[38px] rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
      active
        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
        : 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]'
    }`;

  return (
    <form id={formId} onSubmit={handleSubmit} className="space-y-5" noValidate>
      <Field label={t('habit_name')} required>
        <Input
          type="text"
          value={name}
          maxLength={64}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError('');
          }}
          placeholder={t('habit_placeholder')}
          autoFocus={autoFocus}
          required
        />
      </Field>

      <Field label={t('goal_name')}>
        <Input
          type="text"
          value={goalName}
          onChange={(e) => setGoalName(e.target.value)}
          list={`${formId}-goal-options`}
          placeholder={t('goal_placeholder')}
        />
        <datalist id={`${formId}-goal-options`}>
          {goalOptions.map((goal) => (
            <option key={goal.id} value={goal.name} />
          ))}
        </datalist>
      </Field>

      <FieldSet>
        <FieldLegend>{t('priority_class')}</FieldLegend>
        <PrioritySelector value={priority} onChange={setPriority} />
      </FieldSet>

      <div className="grid grid-cols-1 gap-5">
        <Field label={t('daily_quota')} description={t('quota_desc', { n: quota })}>
          <NumberField
            value={quota}
            onChange={(next) => setQuota(next === '' ? 1 : next)}
            min={1}
            max={10}
            size="lg"
            decreaseLabel={t('stepper_decrease', { label: t('daily_quota') })}
            increaseLabel={t('stepper_increase', { label: t('daily_quota') })}
          />
        </Field>

        <Field label={t('habit_duration')}>
          <DurationPicker
            value={duration}
            onChange={(next) => {
              setDuration(next);
              if (error) setError('');
            }}
            label={t('habit_duration')}
          />
        </Field>
      </div>

      <FieldSet>
        <FieldLegend>{t('effective_mode')}</FieldLegend>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEffectiveType('permanent')}
            aria-pressed={effectiveType === 'permanent'}
            className={optionButtonClass(effectiveType === 'permanent')}
          >
            {t('mode_permanent')}
          </button>
          <button
            type="button"
            onClick={() => setEffectiveType('range')}
            aria-pressed={effectiveType === 'range'}
            className={optionButtonClass(effectiveType === 'range')}
          >
            {t('mode_range')}
          </button>
        </div>

        {effectiveType === 'range' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('start_date')}>
              <DatePicker
                value={startDate}
                max={endDate || undefined}
                ariaLabel={t('start_date')}
                onChange={setStartDate}
              />
            </Field>
            <Field label={t('end_date')}>
              <DatePicker
                value={endDate}
                min={startDate || undefined}
                ariaLabel={t('end_date')}
                onChange={setEndDate}
              />
            </Field>
          </div>
        )}
      </FieldSet>

      <FieldSet>
        <FieldLegend>{t('repeat_days')}</FieldLegend>
        <div className="grid grid-cols-3 gap-2">
          {(['daily', 'workdays', 'custom'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setRepeatMode(mode)}
              aria-pressed={repeatMode === mode}
              className={optionButtonClass(repeatMode === mode)}
            >
              {t(mode === 'daily' ? 'repeat_daily' : mode === 'workdays' ? 'repeat_workdays' : 'repeat_custom')}
            </button>
          ))}
        </div>
        {repeatMode === 'custom' && (
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
            {Array.from({ length: 7 }, (_, day) => (
              <CheckboxChip
                key={day}
                label={new Date(2024, 0, 7 + day).toLocaleDateString(t('date_locale'), { weekday: 'short' })}
                ariaLabel={new Date(2024, 0, 7 + day).toLocaleDateString(t('date_locale'), { weekday: 'long' })}
                checked={customWeekdays.includes(day)}
                onChange={(checked) => setCustomWeekdays((days) =>
                  checked
                    ? [...days, day].sort()
                    : days.filter((item) => item !== day),
                )}
              />
            ))}
          </div>
        )}
      </FieldSet>

      {error && <p className="h-form-error" role="alert">{error}</p>}
    </form>
  );
};

export default HabitForm;
