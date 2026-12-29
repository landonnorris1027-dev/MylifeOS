import React, { useEffect, useState } from 'react';
import { Task } from '../types';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useMotionPresence } from '../hooks/useMotionPresence';
import { useLanguage } from '../contexts/LanguageContext';
import { DatePicker, Field } from '../ui';
interface Props { open: boolean; tasks: Task[]; onClose: () => void; onConfirm: (tasks: Task[], date: string) => Promise<boolean>; }
export default function BatchRescheduleModal({ open, tasks, onClose, onConfirm }: Props) {
  const { language } = useLanguage(); const zh = language === 'zh';
  const [selected, setSelected] = useState<string[]>([]); const [date, setDate] = useState(''); const [busy, setBusy] = useState(false);
  const eligible = tasks.filter(t => !t.habitId && ['inbox', 'scheduled'].includes(t.status));
  const { containerRef, dialogProps } = useModalBehavior({ isOpen: open, onClose: () => { if (!busy) onClose(); } });
  const { isPresent, presenceProps } = useMotionPresence(open ? true : null);
  useEffect(() => { if (open) { setSelected([]); setDate(''); } }, [open]);
  if (!isPresent) return null;
  return <div {...presenceProps} className="motion-modal-overlay fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--scrim)] p-4">
    <div {...dialogProps} ref={containerRef} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"><form onSubmit={async e => {
      e.preventDefault(); if (busy) return; setBusy(true);
      try { if (await onConfirm(eligible.filter(t => selected.includes(t.id)), date)) onClose(); } finally { setBusy(false); }
    }}>
      <h2 className="mb-4 font-semibold">{zh ? '批量改期' : 'Batch reschedule'}</h2>
      <div className="max-h-64 overflow-auto">{eligible.map(task => <label className="mb-2 flex gap-2" key={task.id}><input type="checkbox" checked={selected.includes(task.id)} disabled={busy} onChange={e => setSelected(s => e.target.checked ? [...s, task.id] : s.filter(id => id !== task.id))} />{task.name}</label>)}</div>
      <div className="my-4">
        <Field label={zh ? '目标日期' : 'Destination date'}>
          <DatePicker
            value={date}
            required
            allowClear={false}
            disabled={busy}
            ariaLabel={zh ? '目标日期' : 'Destination date'}
            onChange={setDate}
          />
        </Field>
      </div>
      <p className="mb-4 text-xs text-gray-500">{zh ? '仅支持未完成临时任务，全部移入目标日期的待办池；任一任务不符合条件则整批中止。' : 'Unfinished one-time tasks move together into the destination inbox. Any invalid task aborts the whole batch.'}</p>
      <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">{zh ? '取消' : 'Cancel'}</button><button disabled={busy || !date || !selected.length} className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] disabled:opacity-50">{zh ? '确认改期' : 'Move selected tasks'}</button></div>
    </form></div>
  </div>;
}
