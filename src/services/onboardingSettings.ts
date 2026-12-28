import { KEYS, getStorageItem, safeParse } from './storage/localStorageStore';

export type OnboardingStatus = 'unseen' | 'completed' | 'skipped';

export interface OnboardingState {
  status: OnboardingStatus;
  version: number;
  updatedAt?: string;
}

export const ONBOARDING_KEY = 'mylifeos_onboarding_v1';
export const ONBOARDING_VERSION = 1;

export const readOnboardingState = (): OnboardingState => {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    if (!raw) return { status: 'unseen', version: 0 };
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    if (
      parsed &&
      (parsed.status === 'completed' || parsed.status === 'skipped' || parsed.status === 'unseen') &&
      typeof parsed.version === 'number'
    ) {
      return {
        status: parsed.status,
        version: parsed.version,
        ...(typeof parsed.updatedAt === 'string' ? { updatedAt: parsed.updatedAt } : {}),
      };
    }
  } catch {
    /* storage unavailable or corrupted */
  }
  return { status: 'unseen', version: 0 };
};

export const writeOnboardingState = (status: OnboardingStatus): OnboardingState => {
  const next: OnboardingState = {
    status,
    version: ONBOARDING_VERSION,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  return next;
};

/**
 * Checks whether the current local store already has any user records.
 * Reads through the storage abstraction so Web, Electron, and Android all agree.
 */
export const hasAnyUserData = (): boolean => {
  try {
    const habits = safeParse<unknown[]>(getStorageItem(KEYS.HABITS), []);
    if (Array.isArray(habits) && habits.length > 0) return true;

    const goals = safeParse<unknown[]>(getStorageItem(KEYS.GOALS), []);
    if (Array.isArray(goals) && goals.length > 0) return true;

    const sessions = safeParse<unknown[]>(getStorageItem(KEYS.FOCUS_SESSIONS), []);
    if (Array.isArray(sessions) && sessions.length > 0) return true;

    const logs = safeParse<Record<string, { tasks?: Array<{ status?: string }> }>>(
      getStorageItem(KEYS.DAILY_LOGS),
      {},
    );
    if (logs && typeof logs === 'object') {
      for (const day of Object.values(logs)) {
        if (Array.isArray(day?.tasks) && day.tasks.some((task) => task?.status !== 'deleted')) {
          return true;
        }
      }
    }
  } catch {
    // If storage cannot be read safely, avoid forcing an unrequested popup.
    return true;
  }
  return false;
};

/**
 * Only auto-open the onboarding tour for a brand-new empty library.
 * Existing users upgrading from older versions are never interrupted.
 */
export const shouldAutoOpenOnboarding = (hasData: boolean): boolean => {
  if (hasData) return false;
  const state = readOnboardingState();
  return state.status === 'unseen';
};
