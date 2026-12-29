import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  ChevronRight,
  Clock,
  Database,
  HelpCircle,
  Moon,
  Plus,
  Repeat,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getHabits } from '../services/storage';
import { getFocusSettings, saveFocusSettings } from '../services/focusSettings';
import { getProfileSettings } from '../services/profileSettings';
import { getPlannerSettings } from '../services/plannerSettings';
import { ThemePreference, resolveTheme } from '../services/theme';
import { Switch } from '../ui';
import type { Habit } from '../types';

interface DesktopSettingsViewProps {
  dateEyebrow: string;
  themePreference: ThemePreference;
  refreshToken: number;
  onChangeTheme: (pref: ThemePreference) => void;
  onOpenHabits: () => void;
  onAddHabit?: () => void;
  onOpenSettingsDialog: () => void;
  onChangeLanguage: () => void;
  onOpenOnboarding?: () => void;
  onOpenDataGuide?: () => void;
}

const priorityDotColor = (p: Habit['priority']) => {
  if (p === 'P1') return 'var(--p1-solid, #8a5cf6)';
  if (p === 'P2') return 'var(--p2-solid, #1d74f5)';
  return 'var(--p3-solid, #f97316)';
};

export const DesktopSettingsView: React.FC<DesktopSettingsViewProps> = ({
  dateEyebrow,
  themePreference,
  refreshToken,
  onChangeTheme,
  onOpenHabits,
  onAddHabit,
  onOpenSettingsDialog,
  onChangeLanguage,
  onOpenOnboarding,
  onOpenDataGuide,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';
  const resolved = resolveTheme(themePreference);

  const [habits, setHabits] = useState<Habit[]>(() => getHabits());
  const [focusSettings, setFocusSettings] = useState(() => getFocusSettings());
  const [profileSettings, setProfileSettings] = useState(() => getProfileSettings());
  const [plannerSettings, setPlannerSettings] = useState(() => getPlannerSettings());

  useEffect(() => {
    setHabits(getHabits());
    setFocusSettings(getFocusSettings());
    setProfileSettings(getProfileSettings());
    setPlannerSettings(getPlannerSettings());
  }, [refreshToken]);

  const toggleSound = () => {
    const next = saveFocusSettings({ ...focusSettings, soundEnabled: !focusSettings.soundEnabled });
    setFocusSettings(next);
  };
  const setFocusDisplayMode = (mode: 'modal' | 'panel') => {
    const next = saveFocusSettings({ ...focusSettings, focusDisplayMode: mode });
    setFocusSettings(next);
  };
  const weeklyTargetHours = Math.round((profileSettings.weeklyTargetMinutes / 60) * 10) / 10;

  const weekdayLabel = (habit: Habit) => {
    if (!habit.weekdays || habit.weekdays.length === 0 || habit.weekdays.length === 7) {
      return zh ? '每天' : 'Daily';
    }
    return habit.weekdays
      .map((d) => new Date(2024, 0, 7 + d).toLocaleDateString(t('date_locale'), { weekday: 'short' }))
      .join('·');
  };

  return (
    <div className="w5c-settings-wrap" data-slot="desktop-settings-view">
      <div className="w5c-settings-head">
        <p>{dateEyebrow}</p>
        <h1>{t('settings_title')}</h1>
      </div>

      <div className="w5c-settings-grid">
        <section className="w5c-set-group">
          <div className="w5c-set-head">
            <Repeat size={17} aria-hidden="true" />
            <h2>{zh ? '习惯计划' : 'Habits'}</h2>
            <span className="w5c-cnt" style={{ marginLeft: 'auto' }}>
              {zh ? `${habits.length} 项启用` : `${habits.length} active`}
            </span>
          </div>

          <button type="button" className="w5c-navrow" onClick={onAddHabit ?? onOpenHabits}>
            <span className="w5c-navrow-icon"><Plus size={18} aria-hidden="true" /></span>
            <span className="w5c-navrow-body">
              <strong>{zh ? '新增习惯' : 'Add habit'}</strong>
              <small>{zh ? '设置重复频率、时长与优先级（P1 / P2 / P3）' : 'Configure frequency, duration and priority'}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>

          <button type="button" className="w5c-navrow" onClick={onOpenHabits}>
            <span className="w5c-navrow-icon"><SlidersHorizontal size={18} aria-hidden="true" /></span>
            <span className="w5c-navrow-body">
              <strong>{zh ? '管理习惯' : 'Manage habits'}</strong>
              <small>{zh ? '调整已有习惯的时长、频率、目标或删除' : 'Edit duration, schedule, goal or remove habits'}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>

          {habits.length > 0 && (
            <>
              <div style={{ marginTop: 10, fontSize: 11, fontWeight: 700, color: 'var(--w5c-dim)' }}>
                {zh ? '当前启用' : 'Active habits'}
              </div>
              {habits.map((habit) => (
                <button
                  key={habit.id}
                  type="button"
                  className="w5c-habit-mgmt-row"
                  onClick={onOpenHabits}
                  title={zh ? '管理习惯' : 'Manage habits'}
                >
                  <span>
                    <i style={{ background: priorityDotColor(habit.priority) }} aria-hidden="true" />
                    {habit.name}
                  </span>
                  <small>
                    {weekdayLabel(habit)} · {habit.defaultDurationMinutes}m · {habit.priority}
                  </small>
                </button>
              ))}
            </>
          )}
        </section>

        <div className="w5c-settings-col">
          <section className="w5c-set-group">
            <div className="w5c-set-head">
              {resolved === 'dark' ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
              <h2>{zh ? '外观与偏好' : 'Appearance & preferences'}</h2>
            </div>

            <div className="w5c-pref-row" id="w5c-appearance-row">
              <div>
                <strong>{zh ? '外观主题' : 'Appearance'}</strong>
                <small>{zh ? '同步昼夜专注卡插画' : 'Syncs day/night focus artwork'}</small>
              </div>
              <div className="w5c-seg-pill" role="group" aria-label={zh ? '外观主题' : 'Appearance'}>
                {([
                  ['system', zh ? '跟随系统' : 'System'],
                  ['light', zh ? '浅色' : 'Light'],
                  ['dark', zh ? '深色' : 'Dark'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-theme-pref={key}
                    aria-pressed={themePreference === key}
                    onClick={() => onChangeTheme(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="w5c-pref-row">
              <div>
                <strong>{zh ? '计时提示音' : 'Timer sound'}</strong>
                <small>{zh ? '专注或休息结束时播放提示音' : 'Play alert sound when a timer finishes'}</small>
              </div>
              <Switch
                checked={focusSettings.soundEnabled}
                onChange={toggleSound}
                aria-label={zh ? '计时提示音' : 'Timer sound'}
              />
            </div>

            <div className="w5c-pref-row" id="w5c-focus-display-row">
              <div>
                <strong>{zh ? '专注默认模式' : 'Focus display mode'}</strong>
                <small>{zh ? '开始专注时打开大弹窗，或仅在右侧小面板计时' : 'Open full focus modal or run in the right panel'}</small>
              </div>
              <div className="w5c-seg-pill" role="group" aria-label={zh ? '专注默认模式' : 'Focus display mode'}>
                {([
                  ['modal', zh ? '大弹窗' : 'Full modal'],
                  ['panel', zh ? '仅右侧小面板' : 'Side panel'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-focus-display={key}
                    aria-pressed={(focusSettings.focusDisplayMode || 'modal') === key}
                    onClick={() => setFocusDisplayMode(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="w5c-pref-row">
              <div>
                <strong>{zh ? '界面语言' : 'Language'}</strong>
                <small>{zh ? '当前：简体中文' : 'Current: English'}</small>
              </div>
              <button
                type="button"
                className="w5c-sched-btn"
                onClick={onChangeLanguage}
              >
                {zh ? '切换为 EN' : '切换为中文'}
              </button>
            </div>
          </section>

          <section className="w5c-set-group">
            <div className="w5c-set-head">
              <Bell size={17} aria-hidden="true" />
              <h2>{zh ? '专注与计划目标' : 'Focus & schedule targets'}</h2>
            </div>

            <button
              type="button"
              className="w5c-navrow"
              data-slot="settings-trigger"
              onClick={onOpenSettingsDialog}
            >
              <span className="w5c-navrow-icon"><BarChart3 size={18} aria-hidden="true" /></span>
              <span className="w5c-navrow-body">
                <strong>{zh ? '画像目标与休息时长' : 'Weekly targets & breaks'}</strong>
                <small>
                  {zh
                    ? `每周目标 ${weeklyTargetHours}h · 休息 ${focusSettings.breakDurationMinutes} 分钟`
                    : `Weekly target ${weeklyTargetHours}h · Break ${focusSettings.breakDurationMinutes} min`}
                </small>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>

            <button type="button" className="w5c-navrow" onClick={onOpenSettingsDialog}>
              <span className="w5c-navrow-icon"><Clock size={18} aria-hidden="true" /></span>
              <span className="w5c-navrow-body">
                <strong>{zh ? '排期时间范围' : 'Timeline range'}</strong>
                <small>
                  {plannerSettings.timelineMode === 'fullDay'
                    ? (zh ? '当前为 00:00 – 24:00（全天）' : '00:00 – 24:00 (Full day)')
                    : (zh ? '当前为 08:00 – 22:00（14 小时）' : '08:00 – 22:00 (14 hours)')}
                </small>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </section>

          <section className="w5c-set-group">
            <div className="w5c-set-head">
              <Database size={17} aria-hidden="true" />
              <h2>{zh ? '数据管理' : 'Data management'}</h2>
            </div>

            <button type="button" className="w5c-navrow" onClick={onOpenSettingsDialog}>
              <span className="w5c-navrow-icon"><Database size={18} aria-hidden="true" /></span>
              <span className="w5c-navrow-body">
                <strong>{zh ? '备份、导出与恢复' : 'Backup, export & restore'}</strong>
                <small>{zh ? '导出完整 v8 / 兼容备份 JSON 或从快照恢复' : 'Export full v8 or compatible JSON backups'}</small>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </section>

          {(onOpenOnboarding || onOpenDataGuide) && (
            <section className="w5c-set-group">
              <div className="w5c-set-head">
                <HelpCircle size={17} aria-hidden="true" />
                <h2>{zh ? '使用指引' : 'Help & guide'}</h2>
              </div>

              {onOpenOnboarding && (
                <button
                  type="button"
                  className="w5c-navrow"
                  data-slot="onboarding-trigger"
                  onClick={onOpenOnboarding}
                >
                  <span className="w5c-navrow-icon"><BookOpen size={18} aria-hidden="true" /></span>
                  <span className="w5c-navrow-body">
                    <strong>{zh ? '新手指引' : 'Quick tour'}</strong>
                    <small>{zh ? '6 步了解建任务、排时间轴、专注与复盘' : '6-step walkthrough of tasks, timeline, focus and stats'}</small>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              )}

              {onOpenDataGuide && (
                <button
                  type="button"
                  className="w5c-navrow"
                  data-slot="data-guide-settings-trigger"
                  onClick={onOpenDataGuide}
                >
                  <span className="w5c-navrow-icon"><HelpCircle size={18} aria-hidden="true" /></span>
                  <span className="w5c-navrow-body">
                    <strong>{zh ? '如何看懂画像数据' : 'How to read your data'}</strong>
                    <small>{zh ? '实测 vs 估算、点阵矩阵、四色占比与年度热力图' : 'Measured vs. estimated, dot matrix, mix bar and heatmap'}</small>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default DesktopSettingsView;
