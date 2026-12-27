import React, { useEffect, useMemo, useState } from 'react';
import { Target, Volume2, Bell, Minimize2, Coffee } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { isAndroid } from '../services/platform';
import { Field, FieldLegend, FieldSet, NumberField, Switch } from '../ui';
import SegmentedControl from './SegmentedControl';
import { ThemePreference, applyTheme, readTheme, writeTheme } from '../services/theme';
import type { FocusSettings } from '../services/focusSettings';
import type { ProfileSettings } from '../services/profileSettings';
import type { DesktopSettings } from '../services/desktopSettings';
import type { PlannerSettings } from '../services/plannerSettings';
import AndroidReminderSettings from './AndroidReminderSettings';
interface Props {
 focusSettings: FocusSettings; profileSettings: ProfileSettings; desktopSettings: DesktopSettings; plannerSettings: PlannerSettings;
 handleFocusSettingsChange: (patch: Partial<FocusSettings>) => void;
 handleProfileSettingsChange: (patch: Partial<ProfileSettings>) => void;
 handleDesktopSettingsChange: (patch: Partial<DesktopSettings>) => void;
 handlePlannerSettingsChange: (patch: Partial<PlannerSettings>) => void;
 hideAppearance?: boolean;
}
const BREAK_DURATION_OPTIONS = [3, 5, 10, 15];

/**
 * The in-page sections this navigation jumps between. `#settings-data` lives in
 * the parent panel rather than here, so the list has to be resolved against the
 * document, not against a parent element.
 */
const SETTINGS_SECTIONS = [
  ['#settings-appearance', 'theme_setting'],
  ['#settings-profile', 'profile_settings_title'],
  ['#settings-focus', 'focus_preferences'],
  ['#settings-desktop', 'desktop_section_title'],
  ['#settings-planner', 'planner_settings_title'],
  ['#settings-data', 'data_management'],
] as const;
const GROUP_CLASS = 'rounded-xl border border-gray-100 bg-gray-50 divide-y divide-gray-100';
const ROW_CLASS = 'px-4 py-3';
export default function PreferencesSettings({ focusSettings, profileSettings, desktopSettings, plannerSettings,
 handleFocusSettingsChange, handleProfileSettingsChange, handleDesktopSettingsChange, handlePlannerSettingsChange,
 hideAppearance = false }: Props) {
 const { t } = useLanguage();
 const decreaseLabel = (label: string) => t('stepper_decrease', { label });
 const increaseLabel = (label: string) => t('stepper_increase', { label });

  const [theme, setTheme] = useState<ThemePreference>(() => readTheme());

  const handleThemeChange = (value: string) => {
    const preference = value as ThemePreference;
    writeTheme(preference);
    applyTheme(preference);
    setTheme(preference);
  };

  const sections = useMemo(
    () => SETTINGS_SECTIONS.filter(([href]) => {
      if (hideAppearance && href === '#settings-appearance') return false;
      if (isAndroid() && href === '#settings-desktop') return false;
      return true;
    }),
    [hideAppearance],
  );
  const [activeSection, setActiveSection] = useState<string>(sections[0][0]);
  const navRef = React.useRef<HTMLElement>(null);
  const lockRef = React.useRef<string | null>(null);
  const lockTimer = React.useRef<number | null>(null);

  /**
   * Follow the scroll position.
   *
   * A hash link would not work here: the panel scrolls inside the dialog body,
   * not the document, so the browser would scroll the page behind the dialog
   * and put the fragment in the URL. The navigation scrolls the container
   * itself and reports which section is under the header.
   */
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-slot="dialog-body"]');
    if (!root) return undefined;
    const update = () => {
      const rootTop = root.getBoundingClientRect().top;
      const navHeight = navRef.current?.offsetHeight ?? 48;
      // Pick the lowest heading that has already passed the sticky nav, rather
      // than the last one in the list: the two orders are not the same thing
      // once a section is shorter than the viewport.
      let current = sections[0][0];
      let bestTop = -Infinity;
      for (const [id] of sections) {
        const target = document.getElementById(id.slice(1));
        if (!target) continue;
        const top = target.getBoundingClientRect().top - rootTop;
        if (top <= navHeight + 24 && top > bestTop) {
          bestTop = top;
          current = id;
        }
      }
      if (lockRef.current) {
        setActiveSection(lockRef.current);
        return;
      }
      setActiveSection(current);
    };
    root.addEventListener('scroll', update, { passive: true });
    update();
    return () => root.removeEventListener('scroll', update);
  }, [sections]);

  const jumpTo = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    event.preventDefault();
    const root = document.querySelector<HTMLElement>('[data-slot="dialog-body"]');
    const target = document.getElementById(id.slice(1));
    if (!root || !target) return;
    const navHeight = navRef.current?.offsetHeight ?? 48;
    const offset = target.getBoundingClientRect().top - root.getBoundingClientRect().top - navHeight - 12;
    root.scrollTo({ top: root.scrollTop + offset, behavior: 'smooth' });
    // Hold the clicked entry while the smooth scroll runs. Without this the
    // scroll handler overwrites it on the very next frame, and a click on a
    // section that cannot reach the top of the viewport lands on the wrong
    // label entirely.
    lockRef.current = id;
    setActiveSection(id);
    if (lockTimer.current) window.clearTimeout(lockTimer.current);
    lockTimer.current = window.setTimeout(() => { lockRef.current = null; }, 1200);
  };
 return <>
<nav
              ref={navRef}
              aria-label={t('settings_title')}
              className="sticky -top-6 z-10 -mx-6 -mt-6 flex items-center gap-2 overflow-x-auto bg-[var(--card)]/95 px-4 py-2.5 text-xs backdrop-blur-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {sections.map(([href, key]) => (
                <a
                  key={href}
                  href={href}
                  onClick={(event) => jumpTo(event, href)}
                  aria-current={activeSection === href ? 'location' : undefined}
                  className={`inline-flex min-h-[38px] shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 ${
                    href === '#settings-desktop' ? 'hidden md:inline-flex ' : ''
                  }${
                    activeSection === href
                      ? 'border-transparent bg-[var(--primary-soft)] text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--card)] text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {t(key)}
                </a>
              ))}
            </nav>
          {!hideAppearance && (
          <FieldSet>
            <FieldLegend id="settings-appearance" className="mb-3 block scroll-mt-16">
              {t('theme_setting')}
            </FieldLegend>
            <SegmentedControl
              label={t('theme_setting')}
              value={theme}
              options={[
                { value: 'system', label: t('theme_system') },
                { value: 'light', label: t('theme_light') },
                { value: 'dark', label: t('theme_dark') },
              ]}
              onChange={handleThemeChange}
            />
          </FieldSet>
          )}

          {/* Profile settings */}
          <div className={hideAppearance ? '' : 'border-t border-gray-100 pt-6'}>
            <h3 id="settings-profile" className="mb-3 block scroll-mt-16 text-[13px] font-semibold text-gray-600">
              {t('profile_settings_title')}
            </h3>
            <div className={GROUP_CLASS}>
              <Field
                label={<><Target size={16} />{t('weekly_target_setting')}</>}
                labelVariant="row"
                tone="card"
                className={ROW_CLASS}
              >
                <NumberField
                  value={Math.round(profileSettings.weeklyTargetMinutes / 60)}
                  onChange={(next) => handleProfileSettingsChange({ weeklyTargetMinutes: (next === '' ? 10 : next) * 60 })}
                  min={1}
                  max={80}
                  controls={false}
                  suffix={t('hours_suffix')}
                  decreaseLabel={decreaseLabel(t('weekly_target_setting'))}
                  increaseLabel={increaseLabel(t('weekly_target_setting'))}
                />
              </Field>
            </div>
          </div>

          {/* Focus preferences */}
          <div className="border-t border-gray-100 pt-6">
            <h3 id="settings-focus" className="mb-3 block scroll-mt-16 text-[13px] font-semibold text-gray-600">
              {t('focus_preferences')}
            </h3>
            <div className={GROUP_CLASS}>
              <Field
                orientation="horizontal"
                labelVariant="row"
                label={<><Volume2 size={16} />{t('sound_enabled')}</>}
                className={ROW_CLASS}
              >
                <Switch
                  checked={focusSettings.soundEnabled}
                  onChange={(event) => handleFocusSettingsChange({ soundEnabled: event.target.checked })}
                />
              </Field>

              <Field
                orientation="horizontal"
                labelVariant="row"
                label={<><Bell size={16} />{t('notifications_enabled')}</>}
                className={ROW_CLASS}
              >
                <Switch
                  checked={focusSettings.notificationsEnabled}
                  onChange={(event) => handleFocusSettingsChange({ notificationsEnabled: event.target.checked })}
                />
              </Field>

              {isAndroid() && <>
                <Field
                  orientation="horizontal"
                  labelVariant="row"
                  label={t('vibration_enabled')}
                  className={ROW_CLASS}
                >
                  <Switch
                    checked={focusSettings.vibrationEnabled !== false}
                    onChange={(event) => handleFocusSettingsChange({ vibrationEnabled: event.target.checked })}
                  />
                </Field>
                <div className={ROW_CLASS}>
                  <AndroidReminderSettings />
                </div>
              </>}

              <FieldSet className={ROW_CLASS}>
                <FieldLegend variant="row">
                  <Coffee size={16} />
                  {t('break_duration_setting')}
                </FieldLegend>
                <div className="grid grid-cols-4 gap-2">
                  {BREAK_DURATION_OPTIONS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      onClick={() => handleFocusSettingsChange({ breakDurationMinutes: minutes })}
                      aria-pressed={focusSettings.breakDurationMinutes === minutes}
                      className={`rounded-lg border px-2 py-2 text-[13px] font-medium transition-colors ${focusSettings.breakDurationMinutes === minutes ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100'}`}
                    >
                      {t('break_duration_option', { minutes })}
                    </button>
                  ))}
                </div>
              </FieldSet>
            </div>
          </div>

          {/* Desktop Section */}
          <div className={`border-t border-gray-100 pt-6 ${isAndroid() ? 'hidden' : 'hidden md:block'}`}>
            <h3 id="settings-desktop" className="mb-3 block scroll-mt-16 text-[13px] font-semibold text-gray-600">
              {t('desktop_section_title')}
            </h3>
            <div className={GROUP_CLASS}>
              <Field
                orientation="horizontal"
                labelVariant="row"
                label={<><Minimize2 size={16} />{t('minimize_to_tray_setting')}</>}
                description={t('minimize_to_tray_hint')}
                className={ROW_CLASS}
              >
                <Switch
                  checked={desktopSettings.minimizeToTray}
                  onChange={(event) => handleDesktopSettingsChange({ minimizeToTray: event.target.checked })}
                />
              </Field>
            </div>
          </div>

          <FieldSet className="border-t border-gray-100 pt-6">
            <FieldLegend id="settings-planner" className="mb-3 block scroll-mt-16">
              {t('planner_settings_title')}
            </FieldLegend>
            <div className="grid grid-cols-2 gap-2">
              {(['daytime', 'fullDay'] as const).map((mode) => (
                <button key={mode} type="button" onClick={() => handlePlannerSettingsChange({ timelineMode: mode })}
                  aria-pressed={plannerSettings.timelineMode === mode}
                  className={`rounded-lg border p-2 text-sm ${plannerSettings.timelineMode === mode ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-gray-50 text-gray-700'}`}>
                  {t(mode === 'daytime' ? 'timeline_mode_daytime' : 'timeline_mode_full_day')}
                </button>
              ))}
            </div>
          </FieldSet>

 </>;
}
