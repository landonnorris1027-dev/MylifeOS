import React from 'react';
import { BookOpen, ChevronRight, HelpCircle, Moon, Plus, Repeat, Settings, SlidersHorizontal, Sun } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { ThemePreference, resolveTheme } from '../services/theme';

interface MobileSettingsViewProps {
  habitCount: number;
  dateEyebrow: string;
  themePreference: ThemePreference;
  onAddHabit: () => void;
  onManageHabits: () => void;
  onOpenAppearance: () => void;
  onOpenSettings: () => void;
  onOpenOnboarding?: () => void;
  onOpenDataGuide?: () => void;
}

export const MobileSettingsView: React.FC<MobileSettingsViewProps> = ({
  habitCount,
  dateEyebrow,
  themePreference,
  onAddHabit,
  onManageHabits,
  onOpenAppearance,
  onOpenSettings,
  onOpenOnboarding,
  onOpenDataGuide,
}) => {
  const { language } = useLanguage();
  const zh = language === 'zh';
  const resolved = resolveTheme(themePreference);

  const themeLabel = themePreference === 'system'
    ? (zh ? `跟随系统（当前${resolved === 'dark' ? '深色' : '浅色'}）` : `System (${resolved})`)
    : themePreference === 'light'
      ? (zh ? '浅色' : 'Light')
      : (zh ? '深色' : 'Dark');

  return (
    <div className="h-settings-view" data-slot="mobile-settings-view">
      <div className="h-page-head">
        <p className="h-eyebrow">{dateEyebrow}</p>
        <h1>{zh ? '设置' : 'Settings'}</h1>
      </div>

      <section className="h-panel">
        <div className="h-panel-head">
          <Repeat size={17} aria-hidden="true" />
          <h2>{zh ? '习惯计划' : 'Habits'}</h2>
        </div>
        <button type="button" className="h-navrow" onClick={onAddHabit}>
          <span className="h-navrow-icon"><Plus size={20} aria-hidden="true" /></span>
          <span className="h-navrow-body">
            <strong>{zh ? '新增习惯' : 'Add habit'}</strong>
            <small>{zh ? '设置频率、时长和优先级' : 'Configure frequency, duration and priority'}</small>
          </span>
          <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
        </button>
        <button type="button" className="h-navrow" onClick={onManageHabits}>
          <span className="h-navrow-icon"><SlidersHorizontal size={20} aria-hidden="true" /></span>
          <span className="h-navrow-body">
            <strong>{zh ? '管理习惯' : 'Manage habits'}</strong>
            <small>{zh ? `${habitCount} 项启用` : `${habitCount} active`}</small>
          </span>
          <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
        </button>
      </section>

      <section className="h-panel">
        <div className="h-panel-head">
          <Settings size={17} aria-hidden="true" />
          <h2>{zh ? '外观与偏好' : 'Appearance & preferences'}</h2>
        </div>
        <button type="button" className="h-navrow" onClick={onOpenAppearance}>
          <span className="h-navrow-icon">
            {resolved === 'dark'
              ? <Moon size={20} aria-hidden="true" />
              : <Sun size={20} aria-hidden="true" />}
          </span>
          <span className="h-navrow-body">
            <strong>{zh ? '外观' : 'Appearance'}</strong>
            <small>{zh ? `当前为${themeLabel}` : themeLabel}</small>
          </span>
          <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
        </button>
        <button type="button" className="h-navrow" data-slot="mobile-settings-open" onClick={onOpenSettings}>
          <span className="h-navrow-icon"><Settings size={20} aria-hidden="true" /></span>
          <span className="h-navrow-body">
            <strong>{zh ? '设置' : 'Settings'}</strong>
            <small>{zh ? '画像目标、计时提示音、休息时长与数据' : 'Weekly target, sound, breaks and backups'}</small>
          </span>
          <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
        </button>
      </section>

      {(onOpenOnboarding || onOpenDataGuide) && (
        <section className="h-panel">
          <div className="h-panel-head">
            <HelpCircle size={17} aria-hidden="true" />
            <h2>{zh ? '使用指引' : 'Help & guide'}</h2>
          </div>
          {onOpenOnboarding && (
            <button type="button" className="h-navrow" data-slot="onboarding-trigger" onClick={onOpenOnboarding}>
              <span className="h-navrow-icon"><BookOpen size={20} aria-hidden="true" /></span>
              <span className="h-navrow-body">
                <strong>{zh ? '新手指引' : 'Quick tour'}</strong>
                <small>{zh ? '6 步了解建任务、排期、专注与复盘' : '6-step walkthrough of tasks, focus and stats'}</small>
              </span>
              <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
            </button>
          )}
          {onOpenDataGuide && (
            <button type="button" className="h-navrow" data-slot="data-guide-settings-trigger" onClick={onOpenDataGuide}>
              <span className="h-navrow-icon"><HelpCircle size={20} aria-hidden="true" /></span>
              <span className="h-navrow-body">
                <strong>{zh ? '如何看懂画像数据' : 'How to read your data'}</strong>
                <small>{zh ? '实测 vs 估算、点阵图与四色占比' : 'Measured vs. estimated, matrix and mix bar'}</small>
              </span>
              <ChevronRight size={17} className="h-navrow-arrow" aria-hidden="true" />
            </button>
          )}
        </section>
      )}
    </div>
  );
};

export default MobileSettingsView;
