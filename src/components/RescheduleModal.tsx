import React, { useEffect, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useMotionPresence } from '../hooks/useMotionPresence';
import { Task } from '../types';
import { DatePicker, Field } from '../ui';

interface Props {
  task: Task | null;
  onClose: () => void;
  onConfirm: (task: Task, date: string) => Promise<boolean>;
}

const RescheduleModal: React.FC<Props> = ({ task: currentTask, onClose, onConfirm }) => {
  const { t } = useLanguage();
  const { present: task, presenceProps } = useMotionPresence(currentTask);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const { containerRef, dialogProps } = useModalBehavior({ isOpen: currentTask !== null, onClose });
  useEffect(() => { setDate(task?.date || ''); }, [task]);
  if (!task) return null;

  return (
    <div {...presenceProps} className="motion-modal-overlay fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-sm">
      <div {...dialogProps} ref={containerRef} aria-label={t('reschedule_title')}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
      <form onSubmit={async (event) => {
          event.preventDefault();
          if (busy || !date || date === task.date) return;
          setBusy(true);
          try { if (await onConfirm(task, date)) onClose(); }
          finally { setBusy(false); }
        }} className="space-y-4">
        <h2 className="font-semibold">{t('reschedule_title')}</h2>
        <p className="text-sm text-gray-600">{task.name}</p>
        <Field label={t('reschedule_target')}>
          <DatePicker
            value={date}
            required
            allowClear={false}
            ariaLabel={t('reschedule_target')}
            onChange={setDate}
          />
        </Field>
        <p className="text-xs text-gray-500">{t('reschedule_inbox_hint')}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--muted)]">{t('cancel')}</button>
          <button type="submit" disabled={busy || !date || date === task.date} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50">{t('reschedule_action')}</button>
        </div>
      </form>
      </div>
    </div>
  );
};

export default RescheduleModal;
