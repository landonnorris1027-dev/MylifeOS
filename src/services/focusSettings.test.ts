import { DEFAULT_FOCUS_SETTINGS, getFocusSettings, saveFocusSettings } from './focusSettings';

const FOCUS_SETTINGS_KEY = 'mylifeos_focus_settings';

describe('focus settings', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns defaults when no settings are stored', () => {
    expect(getFocusSettings()).toEqual(DEFAULT_FOCUS_SETTINGS);
  });

  it('saves and reloads focus preferences', () => {
    const saved = saveFocusSettings({
      soundEnabled: false,
      notificationsEnabled: false,
      breakDurationMinutes: 10,
    });

    expect(saved).toEqual({
      soundEnabled: false,
      notificationsEnabled: false,
      breakDurationMinutes: 10,
      vibrationEnabled: true,
    });
    expect(getFocusSettings()).toEqual(saved);
  });

  it('saves panel focus display mode and omits invalid values for backup compatibility', () => {
    const saved = saveFocusSettings({
      soundEnabled: true,
      notificationsEnabled: true,
      breakDurationMinutes: 5,
      focusDisplayMode: 'panel',
    });
    expect(saved.focusDisplayMode).toBe('panel');
    expect(getFocusSettings().focusDisplayMode).toBe('panel');

    localStorage.setItem(FOCUS_SETTINGS_KEY, JSON.stringify({
      soundEnabled: true,
      notificationsEnabled: true,
      breakDurationMinutes: 5,
      focusDisplayMode: 'unknown',
    }));
    expect(getFocusSettings().focusDisplayMode).toBeUndefined();
  });

  it('normalizes unsupported break durations', () => {
    localStorage.setItem(FOCUS_SETTINGS_KEY, JSON.stringify({
      soundEnabled: false,
      notificationsEnabled: true,
      breakDurationMinutes: 99,
    }));

    expect(getFocusSettings()).toEqual({
      soundEnabled: false,
      notificationsEnabled: true,
      breakDurationMinutes: DEFAULT_FOCUS_SETTINGS.breakDurationMinutes,
      vibrationEnabled: true,
    });
  });
});

