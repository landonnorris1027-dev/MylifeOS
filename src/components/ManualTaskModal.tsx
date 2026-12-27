import React, { useEffect, useRef, useState } from 'react';
import { FileText, Plus, Target } from 'lucide-react';
import DurationPicker from './DurationPicker';
import { Button, Dialog, Field, Input, InputGroup, Textarea } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import { getGoals } from '../services/storage';

interface ManualTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    durationMinutes: number;
    goalName?: string;
    note?: string;
  }) => void;
}

const ManualTaskModal: React.FC<ManualTaskModalProps> = ({ isOpen, onClose, onCreate }) => {
  const { t, language } = useLanguage();
  const zh = language === 'zh';
  const [name, setName] = useState('');
  const [goalName, setGoalName] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number | ''>(25);
  const [note, setNote] = useState('');
  const [nameError, setNameError] = useState('');
  const [durationError, setDurationError] = useState('');
  const [goalOptions, setGoalOptions] = useState(() => getGoals());
  const nameInputRef = useRef<HTMLInputElement>(null);
  const durationFieldRef = useRef<HTMLDivElement>(null);
  const nameErrorMessage = zh ? '请输入任务名称' : 'Task name is required';
  const durationErrorMessage = zh
    ? '请输入 1–180 之间的整数分钟'
    : 'Enter a whole number of minutes between 1 and 180';

  useEffect(() => {
    if (isOpen) {
      setGoalOptions(getGoals());
    }
  }, [isOpen]);

  const reset = () => {
    setName('');
    setGoalName('');
    setDurationMinutes(25);
    setNote('');
    setNameError('');
    setDurationError('');
  };

  const closeAndReset = () => {
    reset();
    onClose();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const taskName = name.trim();
    const nameInvalid = !taskName;
    const durationInvalid = durationMinutes === ''
      || !Number.isInteger(durationMinutes)
      || durationMinutes < 1
      || durationMinutes > 180;
    setNameError(nameInvalid ? nameErrorMessage : '');
    setDurationError(durationInvalid ? durationErrorMessage : '');
    if (nameInvalid || durationInvalid) {
      if (nameInvalid) {
        nameInputRef.current?.focus();
      } else {
        const field = durationFieldRef.current;
        const target = field?.querySelector<HTMLElement>('.rare-duration-toggle')
          ?? field?.querySelector<HTMLElement>('input');
        target?.focus();
      }
      return;
    }

    onCreate({
      name: taskName,
      durationMinutes: durationMinutes as number,
      goalName: goalName.trim() || undefined,
      note: note.trim() || undefined,
    });
    reset();
  };

  return (
    <Dialog
      open={isOpen}
      onClose={closeAndReset}
      size="md"
      sheet
      title={t('manual_task_title')}
      icon={<Plus size={18} className="text-gray-400" aria-hidden="true" />}
      headerClassName="bg-gray-50/50"
      closeLabel={t('close')}
      initialFocusSelector={'input[type="text"]'}
    >
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <Field label={t('manual_task_name')} required error={nameError}>
            <Input
              ref={nameInputRef}
              type="text"
              required
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
              placeholder={t('manual_task_placeholder')}
            />
          </Field>

          <Field label={t('goal_name')}>
            <InputGroup prefix={<Target size={15} />}>
              <Input
                type="text"
                value={goalName}
                onChange={(event) => setGoalName(event.target.value)}
                list="manual-task-goals"
                placeholder={t('goal_placeholder')}
              />
            </InputGroup>
            <datalist id="manual-task-goals">
              {goalOptions.map((goal) => (
                <option key={goal.id} value={goal.name} />
              ))}
            </datalist>
          </Field>

          <Field ref={durationFieldRef} label={t('manual_task_duration')} error={durationError}>
            <DurationPicker
              value={durationMinutes}
              onChange={(value) => {
                setDurationMinutes(value);
                if (durationError) setDurationError('');
              }}
              label={t('manual_task_duration')}
            />
          </Field>

          <Field label={t('task_note_label')}>
            <InputGroup multiline prefix={<FileText size={15} />}>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder={t('task_note_placeholder')}
              />
            </InputGroup>
          </Field>

          <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-2 flex justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--card)] px-6 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] md:static md:mx-0 md:mb-0 md:border-t-0 md:bg-transparent md:px-0 md:pb-0 md:pt-2">
            <Button variant="secondary" className="min-h-[48px] md:min-h-[40px]" onClick={closeAndReset}>
              {t('cancel')}
            </Button>
            <Button type="submit" className="min-h-[48px] flex-1 md:min-h-[40px] md:flex-none">
              {t('manual_task_create')}
            </Button>
          </div>
        </form>
    </Dialog>
  );
};

export default ManualTaskModal;
