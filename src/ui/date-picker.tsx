import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from './cn';
import { Dialog } from './dialog';
import { resolveFieldAria, useFieldContext } from './field';
import { useLanguage } from '../contexts/LanguageContext';
import './ui.css';

const pad2 = (n: number) => String(n).padStart(2, '0');

const formatYMD = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const parseYMD = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);
  if (
    parsed.getFullYear() !== year
    || parsed.getMonth() !== month
    || parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
};

const getTodayYMD = () => formatYMD(new Date());

export interface DatePickerProps {
  value: string;
  onChange: (nextDate: string) => void;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  allowClear?: boolean;
  ariaLabel?: string;
  title?: string;
  className?: string;
  /** Optional custom visual content inside the trigger button. When omitted, renders a standard field control. */
  children?: React.ReactNode;
  /** When true, uses custom trigger styling instead of `.ui-control`. */
  unstyled?: boolean;
  /** Optional minimum/maximum selectable YYYY-MM-DD bounds. */
  min?: string;
  max?: string;
  'aria-describedby'?: string;
}

/**
 * Themed in-app calendar picker (replaces native `<input type="date">`).
 * Follows `src/styles/tokens.css` automatically across light, dark, and Android WebView.
 */
export const DatePicker: React.FC<DatePickerProps> = ({
  value,
  onChange,
  id,
  placeholder,
  disabled = false,
  required = false,
  allowClear = true,
  ariaLabel,
  title,
  className,
  children,
  unstyled = false,
  min,
  max,
  'aria-describedby': describedBy,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';
  const field = useFieldContext();
  const aria = resolveFieldAria(field, describedBy);
  const [open, setOpen] = useState(false);

  const selectedDate = useMemo(() => parseYMD(value), [value]);
  const [viewYear, setViewYear] = useState(() => (selectedDate ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (selectedDate ?? new Date()).getMonth());

  const todayYMD = useMemo(() => getTodayYMD(), [open]);
  const weekStartsOn = zh ? 1 : 0; // Mon-first in Chinese, Sun-first in English

  const openPicker = () => {
    if (disabled) return;
    const anchor = parseYMD(value) ?? new Date();
    setViewYear(anchor.getFullYear());
    setViewMonth(anchor.getMonth());
    setOpen(true);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const weekdayLabels = useMemo(() => {
    const labels = zh
      ? ['日', '一', '二', '三', '四', '五', '六']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return [...labels.slice(weekStartsOn), ...labels.slice(0, weekStartsOn)];
  }, [zh, weekStartsOn]);

  const monthCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const leadingBlanks = (firstOfMonth.getDay() - weekStartsOn + 7) % 7;
    const cells: Array<{ ymd: string; day: number } | null> = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ ymd: formatYMD(new Date(viewYear, viewMonth, day)), day });
    }
    return cells;
  }, [viewYear, viewMonth, weekStartsOn]);

  const headerLabel = useMemo(() => {
    const date = new Date(viewYear, viewMonth, 1);
    return date.toLocaleDateString(t('date_locale'), { year: 'numeric', month: 'long' });
  }, [viewYear, viewMonth, t]);

  const displaySelected = useMemo(() => {
    if (!selectedDate) return placeholder ?? (zh ? '选择日期' : 'Select date');
    return value;
  }, [selectedDate, value, placeholder, zh]);

  const isOutOfRange = (ymd: string) => {
    if (min && ymd < min) return true;
    if (max && ymd > max) return true;
    return false;
  };

  const handleSelect = (ymd: string) => {
    if (isOutOfRange(ymd)) return;
    onChange(ymd);
    setOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setOpen(false);
  };

  const handleToday = () => {
    if (isOutOfRange(todayYMD)) {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      return;
    }
    onChange(todayYMD);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        ref={undefined}
        id={id ?? aria.id}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-describedby={aria['aria-describedby']}
        data-invalid={aria['aria-invalid'] ? 'true' : undefined}
        onClick={openPicker}
        data-slot="date-picker"
        data-empty={!selectedDate ? 'true' : undefined}
        className={unstyled ? className : cn('ui-control ui-date-trigger', className)}
      >
        {children ?? (
          <>
            <span className={cn('ui-date-trigger-text', !selectedDate && 'is-placeholder')}>
              {displaySelected}
            </span>
            <Calendar size={15} className="ui-date-trigger-icon" aria-hidden="true" />
          </>
        )}
      </button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        layer="alert"
        sheet
        title={ariaLabel || (zh ? '选择日期' : 'Select date')}
        closeLabel={t('close')}
        bodyPadding="sm"
      >
        <div className="ui-calendar" data-slot="date-picker-calendar">
          <div className="ui-calendar-nav">
            <button
              type="button"
              className="ui-calendar-nav-btn"
              onClick={() => shiftMonth(-1)}
              aria-label={zh ? '上个月' : 'Previous month'}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <div className="ui-calendar-heading" aria-live="polite">
              {headerLabel}
            </div>
            <button
              type="button"
              className="ui-calendar-nav-btn"
              onClick={() => shiftMonth(1)}
              aria-label={zh ? '下个月' : 'Next month'}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="ui-calendar-weekdays" aria-hidden="true">
            {weekdayLabels.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>

          <div className="ui-calendar-grid" role="grid" aria-label={headerLabel}>
            {monthCells.map((cell, index) => {
              if (!cell) return <span key={`blank-${index}`} className="ui-calendar-blank" aria-hidden="true" />;
              const selected = cell.ymd === value;
              const isToday = cell.ymd === todayYMD;
              const blocked = isOutOfRange(cell.ymd);
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  disabled={blocked}
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={cell.ymd}
                  data-today={isToday ? 'true' : undefined}
                  data-selected={selected ? 'true' : undefined}
                  className="ui-calendar-day"
                  onClick={() => handleSelect(cell.ymd)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="ui-calendar-footer">
            {allowClear && !required && value ? (
              <button type="button" className="ui-calendar-action is-muted" onClick={handleClear}>
                {zh ? '清除' : 'Clear'}
              </button>
            ) : <span />}
            <div className="ui-calendar-footer-end">
              <button type="button" className="ui-calendar-action" onClick={handleToday}>
                {zh ? '今天' : 'Today'}
              </button>
              <button type="button" className="ui-calendar-action is-muted" onClick={() => setOpen(false)}>
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      </Dialog>
    </>
  );
};
