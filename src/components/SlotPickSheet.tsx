import React from 'react';
import { Plus } from 'lucide-react';
import { Dialog, Empty } from '../ui';
import { Task } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { minutesToTime, timeToMinutes } from '../services/scheduling';

interface SlotPickSheetProps {
  slotTime: string | null;
  fittingTasks: Task[];
  onPickTask: (task: Task, startTime: string) => void;
  onClose: () => void;
}

const priorityBarColor = (priority: Task['priority']) => {
  if (priority === 'P1') return 'var(--p1-solid)';
  if (priority === 'P2') return 'var(--p2-solid)';
  if (priority === 'P3') return 'var(--p3-solid)';
  return 'var(--pnone-solid)';
};

export const SlotPickSheet: React.FC<SlotPickSheetProps> = ({
  slotTime,
  fittingTasks,
  onPickTask,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';

  const startMin = slotTime ? timeToMinutes(slotTime) : 0;

  return (
    <Dialog
      open={slotTime !== null}
      onClose={onClose}
      size="sm"
      sheet
      title={slotTime ? (zh ? `排期到 ${slotTime}` : `Schedule at ${slotTime}`) : ''}
      closeLabel={t('close')}
      bodyPadding="md"
    >
      <div className="h-slot-sheet">
        {fittingTasks.length > 0 ? (
          <>
            <p className="h-sheet-hint">
              {zh ? '选择一个待办，点击即可排入' : 'Pick a task to place in this slot'}
            </p>
            <div className="h-slot-list">
              {fittingTasks.map((task) => {
                const endLabel = minutesToTime(startMin + task.durationMinutes);
                return (
                  <button
                    key={task.id}
                    type="button"
                    className="h-slot-pick-item"
                    onClick={() => slotTime && onPickTask(task, slotTime)}
                  >
                    <i
                      className="h-edge"
                      style={{ background: priorityBarColor(task.priority) }}
                      aria-hidden="true"
                    />
                    <span className="h-slot-pick-body">
                      <strong>{task.name}</strong>
                      <small>
                        {slotTime} – {endLabel} · {task.durationMinutes} {zh ? '分钟' : 'min'}
                      </small>
                    </span>
                    <Plus size={18} className="h-slot-pick-plus" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <Empty
            title={zh ? '没有能放入该时段的待办' : 'No unscheduled tasks fit here'}
            description={zh ? '可以点击其他更宽敞的空档，或先调整待办时长。' : 'Try a wider slot or adjust task duration.'}
          />
        )}
      </div>
    </Dialog>
  );
};

export default SlotPickSheet;
