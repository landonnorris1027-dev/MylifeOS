import PreferencesSettings from './PreferencesSettings';
import BuildInformation from './BuildInformation';
import DeleteButton from './DeleteButton';
import HabitForm, { HabitFormPayload } from './HabitForm';
import React, { useState, useRef, useEffect } from 'react';
import { X, Plus, Download, Upload, Pencil, Sparkles, Settings2, SlidersHorizontal } from 'lucide-react';
import { Button, Dialog, IconButton } from '../ui';
import { Priority, PRIORITY_STYLES, Habit } from '../types';
import {
  addGoal,
  addHabit,
  getGoals,
  getHabits,
  deleteHabit,
  getAllDataJSON,
  importDataJSON,
  previewImportDataJSON,
  checkRestoreAllowed,
  updateHabit,
  formatDateLocal,
  ImportDataResult,
  getDataRecoveryPoints,
  restoreDataRecoveryPoint,
  RecoveryPoint,
} from '../services/storage';
import { useLanguage } from '../contexts/LanguageContext';
import type { TranslationKey } from '../locales';
import { FocusSettings, getFocusSettings, saveFocusSettings } from '../services/focusSettings';
import { ProfileSettings, getProfileSettings, saveProfileSettings } from '../services/profileSettings';
import { DesktopSettings, getDesktopSettings, saveDesktopSettings } from '../services/desktopSettings';
import { PlannerSettings, getPlannerSettings, savePlannerSettings } from '../services/plannerSettings';
import { saveJSONFile, shareJSONFile } from '../services/platformFiles';
import { isAndroid } from '../services/platform';
import { flushStorageWrites } from '../services/storage/localStorageStore';
import { formatImportFilterReasons } from '../services/importReport';
import AlertModal from './AlertModal';
import ConfirmModal from './ConfirmModal';


interface HabitTemplate {
  id: string;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  habits: Array<{
    nameKey: TranslationKey;
    priority: Priority;
    quota: number;
    duration: number;
  }>;
}

const STARTER_TEMPLATES: HabitTemplate[] = [
  {
    id: 'exam',
    titleKey: 'template_exam_title',
    descriptionKey: 'template_exam_desc',
    habits: [
      { nameKey: 'template_exam_habit_1', priority: 'P1', quota: 2, duration: 45 },
      { nameKey: 'template_exam_habit_2', priority: 'P1', quota: 1, duration: 45 },
      { nameKey: 'template_exam_habit_3', priority: 'P2', quota: 1, duration: 30 },
    ],
  },
  {
    id: 'focus',
    titleKey: 'template_focus_title',
    descriptionKey: 'template_focus_desc',
    habits: [
      { nameKey: 'template_focus_habit_1', priority: 'P1', quota: 2, duration: 50 },
      { nameKey: 'template_focus_habit_2', priority: 'P2', quota: 1, duration: 25 },
    ],
  },
  {
    id: 'wellness',
    titleKey: 'template_wellness_title',
    descriptionKey: 'template_wellness_desc',
    habits: [
      { nameKey: 'template_wellness_habit_1', priority: 'P2', quota: 1, duration: 30 },
      { nameKey: 'template_wellness_habit_2', priority: 'P3', quota: 1, duration: 20 },
      { nameKey: 'template_wellness_habit_3', priority: 'P3', quota: 1, duration: 10 },
    ],
  },
];


const formatBackupTimestamp = (date: Date) => {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${formatDateLocal(date)}_${hours}${minutes}${seconds}`;
};

const EDITOR_FORM_ID = 'habit-editor-form';

interface HabitConfigProps {
  isOpen: boolean;
  onClose: () => void;
  onAdded: () => void;
  section?: 'habits' | 'settings';
  hideAppearance?: boolean;
  /** Optional handler to jump to the unified create flow (e.g. QuickNewSheet on the habit tab). */
  onAddHabit?: () => void;
}

const HabitConfig: React.FC<HabitConfigProps> = ({
  isOpen,
  onClose,
  onAdded,
  section = 'habits',
  hideAppearance = false,
  onAddHabit,
}) => {
  const { t, language } = useLanguage();
  const zh = language === 'zh';
  const [editorState, setEditorState] = useState<{ open: boolean; habit: Habit | null }>({
    open: false,
    habit: null,
  });
  const [editorResetToken, setEditorResetToken] = useState(0);
  const [focusSettings, setFocusSettings] = useState<FocusSettings>(() => getFocusSettings());
  const [profileSettings, setProfileSettings] = useState<ProfileSettings>(() => getProfileSettings());
  const [desktopSettings, setDesktopSettings] = useState<DesktopSettings>(() => getDesktopSettings());
  const [plannerSettings, setPlannerSettings] = useState<PlannerSettings>(() => getPlannerSettings());

  const [existingHabits, setExistingHabits] = useState<Habit[]>([]);
  const [goalOptions, setGoalOptions] = useState(() => getGoals());
  const [recoveryPoints, setRecoveryPoints] = useState<RecoveryPoint[]>([]);

  const [alertConfig, setAlertConfig] = useState<{ isOpen: boolean; message: string; tone?: 'alert' | 'success' }>({
    isOpen: false,
    message: '',
  });
  const [confirmConfig, setConfirmConfig] = useState({ 
    isOpen: false, 
    message: '', 
    onConfirm: () => {} 
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshList = () => {
    const habits = getHabits();
    setExistingHabits(habits);
    setGoalOptions(getGoals());
    setRecoveryPoints(getDataRecoveryPoints());
  };
  const refreshSettings = () => {
    setFocusSettings(getFocusSettings());
    setProfileSettings(getProfileSettings());
    setDesktopSettings(getDesktopSettings());
    setPlannerSettings(getPlannerSettings());
  };

  useEffect(() => {
    if (isOpen) {
      refreshList();
      setFocusSettings(getFocusSettings());
      setProfileSettings(getProfileSettings());
      setDesktopSettings(getDesktopSettings());
      setPlannerSettings(getPlannerSettings());
    }
  }, [isOpen]);

  const closeEditor = () => {
    setEditorState({ open: false, habit: null });
  };

  const openCreateEditor = () => {
    if (onAddHabit) {
      onClose();
      onAddHabit();
      return;
    }
    setEditorResetToken((n) => n + 1);
    setEditorState({ open: true, habit: null });
  };

  const handleSaveHabit = (payload: HabitFormPayload) => {
    try {
      const goal = payload.goalName ? addGoal(payload.goalName) : null;
      const goalId = goal?.id;

      if (editorState.habit) {
        updateHabit({
          id: editorState.habit.id,
          goalId,
          name: payload.name,
          priority: payload.priority,
          dailyQuota: payload.dailyQuota,
          defaultDurationMinutes: payload.defaultDurationMinutes,
          effectiveType: payload.effectiveType,
          startDate: payload.startDate,
          endDate: payload.endDate,
          weekdays: payload.weekdays,
        });
      } else {
        addHabit(
          payload.name,
          payload.priority,
          payload.dailyQuota,
          payload.defaultDurationMinutes,
          payload.effectiveType,
          payload.startDate,
          payload.endDate,
          goalId,
          payload.weekdays,
        );
      }

      closeEditor();
      refreshList();
      onAdded();
    } catch (error) {
      console.error("CRITICAL: Failed to save habit:", error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handleEdit = (habit: Habit) => {
    setEditorResetToken((n) => n + 1);
    setEditorState({ open: true, habit });
  };

  const handleApplyTemplate = (template: HabitTemplate) => {
    try {
      template.habits.forEach((habit) => {
        addHabit(t(habit.nameKey), habit.priority, habit.quota, habit.duration);
      });
      refreshList();
      onAdded();
    } catch (error) {
      console.error("CRITICAL: Failed to apply starter template:", error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handleFocusSettingsChange = (patch: Partial<FocusSettings>) => {
    try {
      const nextSettings = saveFocusSettings({ ...focusSettings, ...patch });
      setFocusSettings(nextSettings);
    } catch (error) {
      console.error("CRITICAL: Failed to save focus settings:", error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handleProfileSettingsChange = (patch: Partial<ProfileSettings>) => {
    try {
      const nextSettings = saveProfileSettings({ ...profileSettings, ...patch });
      setProfileSettings(nextSettings);
      onAdded();
    } catch (error) {
      console.error("CRITICAL: Failed to save profile settings:", error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handleDesktopSettingsChange = (patch: Partial<DesktopSettings>) => {
    try {
      const nextSettings = saveDesktopSettings({ ...desktopSettings, ...patch });
      setDesktopSettings(nextSettings);
    } catch (error) {
      console.error("CRITICAL: Failed to save desktop settings:", error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handlePlannerSettingsChange = (patch: Partial<PlannerSettings>) => {
    try {
      setPlannerSettings(savePlannerSettings({ ...plannerSettings, ...patch }));
      window.dispatchEvent(new Event('mylifeos-storage-restored'));
    } catch (error) {
      console.error('Failed to save planner settings', error);
      setAlertConfig({ isOpen: true, message: t('storage_write_failed') });
    }
  };

  const handleDelete = (habitId: string) => {
    deleteHabit(habitId);
    if (editorState.habit?.id === habitId) closeEditor();
    refreshList();
    onAdded();
    return true;
  };

  const buildBackupFilename = (desktopCompatible: boolean | 'android' = false) => {
    const date = formatDateLocal(new Date());
    if (desktopCompatible === true) return `mylifeos_backup_${date}_v6_desktop.json`;
    if (desktopCompatible === 'android') return `mylifeos_backup_${date}_v7_android.json`;
    return `mylifeos_backup_${date}_v8.json`;
  };

  const handleBackup = async (desktopCompatible: boolean | 'android' = false, share = false) => {
    const filename = buildBackupFilename(desktopCompatible);

    try {
      await flushStorageWrites();
      const json = getAllDataJSON(desktopCompatible);
      if (share) { await shareJSONFile(json, filename); return; }
      const savedPath = await saveJSONFile(json, filename);
      if (savedPath) {
        setAlertConfig({ isOpen: true, message: t('backup_saved_to', { path: savedPath }), tone: 'success' });
      }
    } catch (error) {
      setAlertConfig({
        isOpen: true,
        message: `${t('import_error')} ${error instanceof Error ? error.message : ''}`.trim(),
      });
    }
  };

  const handleCompatibleBackup = async (target: true | 'android') => {
    let fullSavedPath: string | null = null;
    try {
      await flushStorageWrites();
      const fullJson = getAllDataJSON(false);
      fullSavedPath = await saveJSONFile(fullJson, buildBackupFilename(false));
    } catch (error) {
      setAlertConfig({
        isOpen: true,
        message: `${t('import_error')} ${error instanceof Error ? error.message : ''}`.trim(),
      });
      return;
    }
    if (!fullSavedPath) {
      setAlertConfig({ isOpen: true, message: t('backup_full_required_before_compatible') });
      return;
    }
    const warningKey = target === true ? 'backup_desktop_warning' : 'backup_android_warning';
    setConfirmConfig({
      isOpen: true,
      message: [
        t('backup_full_saved_before_compatible', { path: fullSavedPath }),
        t(warningKey),
      ].join('\n'),
      onConfirm: () => {
        setConfirmConfig(c => ({ ...c, isOpen: false }));
        void handleBackup(target);
      },
    });
  };

  const formatRecoveryPointTime = (point: RecoveryPoint) => {
    return new Date(point.createdAt).toLocaleString(t('date_locale'), {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getRecoveryPointReasonLabel = (point: RecoveryPoint) => {
    if (point.reason === 'pre-import') return t('recovery_point_pre_import');
    if (point.reason === 'pre-recovery-restore') return t('recovery_point_pre_restore');
    return t('recovery_point_auto_daily');
  };

  const handleRestoreRecoveryPoint = (point: RecoveryPoint) => {
    setConfirmConfig({
      isOpen: true,
      message: t('recovery_point_restore_confirm', {
        time: formatRecoveryPointTime(point),
        habits: point.habitCount,
        days: point.dayCount,
      }),
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
        try {
          await checkRestoreAllowed();
        } catch (error) {
          setAlertConfig({
            isOpen: true,
            message: `${t('import_error')} ${error instanceof Error ? error.message : ''}`.trim(),
          });
          return;
        }
        try {
          if (!await downloadPreRestoreBackup()) {
            setAlertConfig({ isOpen: true, message: t('pre_restore_backup_failed') });
            return;
          }
        } catch {
          setAlertConfig({ isOpen: true, message: t('pre_restore_backup_failed') });
          return;
        }
        const result = await restoreDataRecoveryPoint(point.id);
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));

        if (result.ok) {
          setAlertConfig({ isOpen: true, message: t('recovery_point_restore_success') });
          refreshList();
          refreshSettings();
          onAdded();
          return;
        }

        setAlertConfig({ isOpen: true, message: `${t('import_error')} ${result.message}`.trim() });
      },
    });
  };

  const handleRestoreClick = () => {
    fileInputRef.current?.click();
  };

  const buildImportDetailParts = (result: ImportDataResult) => {
    const detailParts = [
      t('import_summary_counts', { habits: result.importedHabitCount, days: result.importedDayCount }),
      t('import_summary_extended', { goals: result.importedGoalCount, tasks: result.importedTaskCount, settings: result.importedSettingCount, filteredGoals: result.filteredGoalCount }),
    ];

    if (result.migratedFromVersion !== null) {
      detailParts.push(t('import_summary_migrated', { from: result.migratedFromVersion, to: result.schemaVersion }));
    }

    if ((result.filteredDayCount || 0) > 0) {
      detailParts.push(t('import_summary_filtered_days', { days: result.filteredDayCount || 0 }));
    }

    if (result.filteredHabitCount > 0 || result.filteredTaskCount > 0) {
      detailParts.push(t('import_summary_filtered', { habits: result.filteredHabitCount, tasks: result.filteredTaskCount }));
    }

    if (result.filteredReasons?.length) {
      detailParts.push(`${t('import_summary_filter_reasons')} ${formatImportFilterReasons(result.filteredReasons, language)}`);
    }

    if (result.faultExport) {
      detailParts.push(t('import_summary_fault_export'));
    }

    if (result.pendingFocusIds?.length) {
      detailParts.push((language === 'zh' ? '待提交专注（按 ID 去重）' : 'Pending focus (deduplicated by ID) ') + result.pendingFocusIds.join(', '));
    }
    return detailParts;
  };

  const buildRestorePreviewMessage = (preview: ImportDataResult) => {
    return [
      t('restore_preview_intro'),
      ...buildImportDetailParts(preview),
      t('restore_preview_backup_notice'),
      t('restore_confirm'),
    ].join('\n');
  };

  const downloadPreRestoreBackup = async () => {
    await flushStorageWrites();
    const filename = `mylifeos_pre_restore_${formatBackupTimestamp(new Date())}.json`;
    return saveJSONFile(getAllDataJSON(), filename);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      const preview = previewImportDataJSON(content);

      if (!preview.ok) {
        setAlertConfig({ isOpen: true, message: `${t('import_error')} ${preview.message}`.trim() });
        return;
      }

      void (async () => {
        try {
          await checkRestoreAllowed();
        } catch (error) {
          setAlertConfig({
            isOpen: true,
            message: `${t('import_error')} ${error instanceof Error ? error.message : ''}`.trim(),
          });
          return;
        }

        setConfirmConfig({
          isOpen: true,
          message: buildRestorePreviewMessage(preview),
          onConfirm: async () => {
            setConfirmConfig(prev => ({ ...prev, isOpen: false }));

            try {
              await checkRestoreAllowed();
            } catch (error) {
              setAlertConfig({
                isOpen: true,
                message: `${t('import_error')} ${error instanceof Error ? error.message : ''}`.trim(),
              });
              return;
            }

            let backupPath: string | null = null;
            try {
              backupPath = await downloadPreRestoreBackup();
            } catch (error) {
              console.error('Failed to create pre-restore backup', error);
              setAlertConfig({ isOpen: true, message: t('pre_restore_backup_failed') });
              return;
            }

            if (!backupPath) {
              setAlertConfig({ isOpen: true, message: t('pre_restore_backup_failed') });
              return;
            }

            const result = await importDataJSON(content);
            if (result.ok) {
              const detailParts = buildImportDetailParts(result);
              setAlertConfig({
                isOpen: true,
                message: `${t('import_success')} ${t('pre_restore_backup_created', { filename: backupPath })} ${detailParts.join(' ')}`.trim(),
              });
              refreshList();
              refreshSettings();
              onAdded();
            } else {
              setAlertConfig({ isOpen: true, message: `${t('import_error')} ${result.message}`.trim() });
            }
          }
        });
      })();
    };

    reader.onerror = () => {
      setAlertConfig({ isOpen: true, message: t('import_error') });
    };

    reader.readAsText(file);
    e.target.value = ''; // Reset
  };

  const getHabitGoalName = (habit: Habit) => {
    if (!habit.goalId) return '';
    return goalOptions.find((goal) => goal.id === habit.goalId)?.name || t('goal_unknown');
  };

  const habitsFooter = section === 'habits' ? (
    <Button type="button" size="lg" block onClick={openCreateEditor}>
      <Plus size={16} aria-hidden="true" />
      {t('new_habit_title')}
    </Button>
  ) : undefined;

  return (
    <>
      <Dialog
        open={isOpen}
        onClose={() => {
          closeEditor();
          onClose();
        }}
        size="md"
        sheet
        title={t(section === 'habits' ? 'manage_habits_page_title' : 'settings_title')}
        icon={section === 'habits'
          ? <SlidersHorizontal size={18} className="text-gray-400" aria-hidden="true" />
          : <Settings2 size={18} className="text-gray-400" aria-hidden="true" />}
        headerClassName={section === 'settings' ? 'ui-dialog-header-borderless bg-[var(--card)] pb-1' : 'bg-[var(--card)]'}
        footer={habitsFooter}
        headerAction={(
          <IconButton
            aria-label={t('close')}
            size="sm"
            onClick={() => {
              closeEditor();
              onClose();
            }}
          >
            <X size={18} />
          </IconButton>
        )}
      >
        <div className="space-y-6">
          {section === 'habits' && <>
          <div className="flex items-center justify-between text-xs font-medium text-[var(--muted-foreground)]">
            <span>{zh ? `共 ${existingHabits.length} 项习惯` : `${existingHabits.length} active`}</span>
            <span>{zh ? '点铅笔编辑，点垃圾桶删除' : 'Edit or remove existing rules'}</span>
          </div>

          <div className="space-y-2.5">
            {existingHabits.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-center text-xs text-[var(--muted-foreground)]">
                  {t('no_habit_rules')}
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-blue-900">
                    <Sparkles size={16} aria-hidden="true" />
                    <h3 className="text-sm font-semibold">{t('starter_templates_title')}</h3>
                  </div>
                  <p className="mb-3.5 text-xs leading-relaxed text-blue-800">{t('starter_templates_desc')}</p>
                  <div className="grid grid-cols-1 gap-2">
                    {STARTER_TEMPLATES.map((template) => (
                      <button
                        key={template.id}
                        type="button"
                        onClick={() => handleApplyTemplate(template)}
                        className="rounded-lg border border-blue-100 bg-white px-3 py-2 text-left text-sm shadow-sm transition-colors hover:bg-blue-50"
                      >
                        <div className="font-semibold text-gray-900">{t(template.titleKey)}</div>
                        <div className="mt-1 text-xs text-gray-500">{t(template.descriptionKey)}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              existingHabits.map(habit => {
                const style = PRIORITY_STYLES[habit.priority];
                const habitGoalName = getHabitGoalName(habit);
                return (
                  <div key={habit.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-faint)] p-3.5 transition-colors hover:bg-[var(--card)]">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${style.accent}`} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--foreground)]">{habit.name}</p>
                        {habitGoalName && (
                          <p className="truncate text-xs font-medium text-[var(--primary)]">
                            {habitGoalName}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                          {t('habit_summary', {
                            quota: habit.dailyQuota,
                            duration: habit.defaultDurationMinutes,
                            effective: habit.effectiveType === 'permanent' ? t('mode_permanent') : `${habit.startDate || '?'} ~ ${habit.endDate || '?'}`,
                          })}
                        </p>
                        <p className="text-xs text-[var(--muted-foreground)]">
                          {habit.weekdays ? habit.weekdays.map((day) => new Date(2024, 0, 7 + day).toLocaleDateString(t('date_locale'), { weekday: 'short' })).join(' · ') : t('repeat_daily')}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <IconButton
                        aria-label={t('edit_habit')}
                        title={t('edit_habit')}
                        size="sm"
                        onClick={() => handleEdit(habit)}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </IconButton>
                      <DeleteButton label={`${t('delete_habit')} ${habit.name}`} description={t('delete_confirm')} onConfirm={() => handleDelete(habit.id)} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          </>}
          {section === 'settings' && <>
            <PreferencesSettings {...{ profileSettings, focusSettings, desktopSettings, plannerSettings,
              handleFocusSettingsChange, handleProfileSettingsChange, handleDesktopSettingsChange, handlePlannerSettingsChange,
              hideAppearance }} />
          {/* Local Data Management Section */}
          <div id="settings-data" className="scroll-mt-16 border-t border-gray-100 pt-6">
            <h3 className="mb-3 block text-[13px] font-semibold text-gray-600">
              {t('data_management')}
            </h3>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => void handleBackup()}
              >
                <Download size={14} aria-hidden="true" />
                {t('backup_data')}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={handleRestoreClick}
              >
                <Upload size={14} aria-hidden="true" />
                {t('restore_data')}
              </Button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".json"
                className="hidden"
                // Opened by the button above; named anyway so the control stays
                // labelled if it is ever revealed or reached directly.
                aria-label={t('restore_data')}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void handleCompatibleBackup(true)}>{t('backup_desktop_compatible')}</Button>
              <Button variant="secondary" size="sm" onClick={() => void handleCompatibleBackup('android')}>{t('backup_android_compatible')}</Button>
              {isAndroid() && <Button variant="secondary" size="sm" onClick={() => void handleBackup(false, true)}>{t('share_backup')}</Button>}
            </div>
            <p className="mt-2 text-xs text-gray-500">{t('backup_compatibility_hint')}</p>
            {recoveryPoints.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                <div className="border-b border-gray-100 px-3.5 py-2.5 text-[13px] font-semibold text-gray-600">
                  {t('recovery_points_title')}
                </div>
                <div className="divide-y divide-gray-100">
                  {recoveryPoints.slice(0, 3).map((point) => (
                    <div key={point.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-gray-700">
                          {formatRecoveryPointTime(point)}
                        </div>
                        <div className="text-xs text-gray-500">
                          {getRecoveryPointReasonLabel(point)} - {t('recovery_point_summary', { habits: point.habitCount, days: point.dayCount })}
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-shrink-0"
                        onClick={() => handleRestoreRecoveryPoint(point)}
                      >
                        {t('recovery_point_restore')}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <BuildInformation />
          </>}
        </div>
      </Dialog>

      <Dialog
        open={editorState.open}
        onClose={closeEditor}
        size="md"
        layer="alert"
        sheet
        title={t(editorState.habit ? 'edit_habit_title' : 'new_habit_title')}
        closeLabel={t('close')}
        footer={(
          <>
            <Button type="button" variant="secondary" size="lg" onClick={closeEditor}>
              {t('cancel')}
            </Button>
            <Button type="submit" form={EDITOR_FORM_ID} size="lg" block>
              {editorState.habit ? t('update_rule') : t('create_rule')}
            </Button>
          </>
        )}
      >
        <HabitForm
          formId={EDITOR_FORM_ID}
          goalOptions={goalOptions}
          initialHabit={editorState.habit}
          resetToken={editorResetToken}
          autoFocus
          onSave={handleSaveHabit}
          onAlert={(message) => setAlertConfig({ isOpen: true, message })}
        />
      </Dialog>

      <AlertModal
        isOpen={alertConfig.isOpen}
        message={alertConfig.message}
        tone={alertConfig.tone}
        onClose={() => setAlertConfig({ ...alertConfig, isOpen: false })}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        message={confirmConfig.message}
        onConfirm={confirmConfig.onConfirm}
        onCancel={() => setConfirmConfig({ ...confirmConfig, isOpen: false })}
      />
    </>
  );
};

export default HabitConfig;
