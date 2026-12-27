import type { FocusTimer } from './focus-runtime';

export interface TimerNotificationContent {
  title: string;
  body: string;
}

export interface TimerNotificationHandle {
  once(event: 'click', listener: () => void): unknown;
  once(event: 'close', listener: () => void): unknown;
  once(event: 'failed', listener: () => void): unknown;
  show(): void;
}

type TimerNotificationSource = Pick<FocusTimer, 'isFocusMode' | 'notificationsEnabled' | 'notificationMessages'>;

export const TIMER_NOTIFICATION_RETENTION_LIMIT = 16;

export function getTimerNotificationContent(timer: TimerNotificationSource): TimerNotificationContent {
  const messages = timer.notificationMessages;
  return {
    title: timer.isFocusMode ? messages?.focusCompleteTitle || 'Focus session completed' : messages?.breakFinishedTitle || 'Break finished',
    body: timer.isFocusMode ? messages?.focusCompleteBody || 'Your focus was saved.' : messages?.breakFinishedBody || 'Time to get back to work.',
  };
}

export function createTimerNotificationController<NotificationType extends TimerNotificationHandle>(options: {
  isSupported: () => boolean;
  createNotification: (content: TimerNotificationContent) => NotificationType;
  showMainWindow: () => void;
  isMainWindowFocused: () => boolean;
  isQuitting: () => boolean;
}) {
  const activeNotifications = new Set<NotificationType>();

  const release = (notification: NotificationType): void => {
    activeNotifications.delete(notification);
  };

  const revealMainWindow = (): void => {
    if (options.isQuitting()) return;
    if (options.isMainWindowFocused()) return;
    options.showMainWindow();
  };

  return {
    get activeCount(): number {
      return activeNotifications.size;
    },

    show(timer: TimerNotificationSource): void {
      if (timer.notificationsEnabled === false) return;
      if (!options.isSupported()) return;

      const notification = options.createNotification(getTimerNotificationContent(timer));
      if (activeNotifications.size >= TIMER_NOTIFICATION_RETENTION_LIMIT) {
        const oldest = activeNotifications.values().next().value;
        if (oldest) activeNotifications.delete(oldest);
      }
      activeNotifications.add(notification);
      notification.once('click', () => {
        release(notification);
        revealMainWindow();
      });
      notification.once('close', () => release(notification));
      notification.once('failed', () => release(notification));
      try {
        notification.show();
      } catch (error) {
        release(notification);
        throw error;
      }
    },

    handleActivation(details: { type?: string }): void {
      if (details?.type !== 'click') return;
      revealMainWindow();
    },
  };
}
