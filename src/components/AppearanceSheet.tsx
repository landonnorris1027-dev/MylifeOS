import React from 'react';
import { Dialog } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import { ThemePreference, applyTheme, resolveTheme, writeTheme } from '../services/theme';

interface AppearanceSheetProps {
  open: boolean;
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
  onClose: () => void;
}

const OPTIONS: Array<{ value: ThemePreference; zh: string; en: string }> = [
  { value: 'system', zh: '跟随系统', en: 'System' },
  { value: 'light', zh: '浅色', en: 'Light' },
  { value: 'dark', zh: '深色', en: 'Dark' },
];

export const AppearanceSheet: React.FC<AppearanceSheetProps> = ({
  open,
  preference,
  onChange,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';
  const resolved = resolveTheme(preference);

  const handleSelect = (next: ThemePreference) => {
    writeTheme(next);
    applyTheme(next);
    onChange(next);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      sheet
      title={t('theme_setting')}
      closeLabel={t('close')}
      bodyPadding="md"
    >
      <div className="h-appearance-sheet">
        <p className="h-ap-desc">
          {zh
            ? '选择应用的外观模式，白天与夜晚专注卡会同步切换。'
            : 'Choose your appearance. Day and night focus scenes follow automatically.'}
        </p>
        <div className="h-ap-seg" role="group" aria-label={t('theme_setting')}>
          {OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              data-theme-pref={opt.value}
              aria-pressed={preference === opt.value}
              onClick={() => handleSelect(opt.value)}
            >
              {zh ? opt.zh : opt.en}
            </button>
          ))}
        </div>
        <p className="h-ap-hint" role="status" aria-live="polite">
          {zh
            ? `当前生效：${resolved === 'dark' ? '深色模式' : '浅色模式'}`
            : `Active: ${resolved === 'dark' ? 'Dark mode' : 'Light mode'}`}
        </p>
      </div>
    </Dialog>
  );
};

export default AppearanceSheet;
