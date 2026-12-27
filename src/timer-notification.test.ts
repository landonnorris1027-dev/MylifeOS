import {
  createTimerNotificationController,
  getTimerNotificationContent,
  TIMER_NOTIFICATION_RETENTION_LIMIT,
  TimerNotificationContent,
} from './main/timer-notification';

class FakeNotification {
  readonly handlers = new Map<string, () => void>();
  shown = false;

  constructor(readonly content: TimerNotificationContent) {}

  once(event: 'click' | 'close' | 'failed', listener: () => void): this {
    this.handlers.set(event, listener);
    return this;
  }

  show(): void {
    this.shown = true;
  }

  emit(event: 'click' | 'close' | 'failed'): void {
    this.handlers.get(event)?.();
    this.handlers.delete(event);
  }
}

function setup(options: { supported?: boolean; quitting?: boolean; showThrows?: boolean } = {}) {
  const created: FakeNotification[] = [];
  let focused = false;
  const showMainWindow = vi.fn(() => { focused = true; });
  const controller = createTimerNotificationController({
    isSupported: () => options.supported ?? true,
    createNotification: (content) => {
      const notification = new FakeNotification(content);
      if (options.showThrows) {
        notification.show = () => { throw new Error('show failed'); };
      }
      created.push(notification);
      return notification;
    },
    showMainWindow,
    isMainWindowFocused: () => focused,
    isQuitting: () => options.quitting ?? false,
  });

  return { controller, created, showMainWindow };
}

describe('timer notifications', () => {
  it('uses focus and break wording with fallbacks', () => {
    expect(getTimerNotificationContent({
      isFocusMode: true,
      notificationMessages: {
        focusCompleteTitle: '专注完成', focusCompleteBody: '已保存',
        breakFinishedTitle: '休息结束', breakFinishedBody: '继续吧',
      },
    })).toEqual({ title: '专注完成', body: '已保存' });

    expect(getTimerNotificationContent({ isFocusMode: false })).toEqual({
      title: 'Break finished',
      body: 'Time to get back to work.',
    });
    expect(getTimerNotificationContent({ isFocusMode: true })).toEqual({
      title: 'Focus session completed',
      body: 'Your focus was saved.',
    });
  });

  it('registers click for focus notifications and reveals the main window', () => {
    const { controller, created, showMainWindow } = setup();

    controller.show({ isFocusMode: true });

    expect(created).toHaveLength(1);
    expect(created[0].content).toEqual({
      title: 'Focus session completed',
      body: 'Your focus was saved.',
    });
    expect(created[0].shown).toBe(true);
    expect(controller.activeCount).toBe(1);

    created[0].emit('click');

    expect(showMainWindow).toHaveBeenCalledTimes(1);
    expect(controller.activeCount).toBe(0);
  });

  it('registers click for break notifications with custom wording', () => {
    const { controller, created, showMainWindow } = setup();

    controller.show({
      isFocusMode: false,
      notificationMessages: {
        focusCompleteTitle: 'Focus done',
        focusCompleteBody: 'Saved',
        breakFinishedTitle: '休息结束',
        breakFinishedBody: '继续下一个专注',
      },
    });

    expect(created[0].content).toEqual({ title: '休息结束', body: '继续下一个专注' });
    created[0].emit('click');

    expect(showMainWindow).toHaveBeenCalledTimes(1);
    expect(controller.activeCount).toBe(0);
  });

  it('does not reopen the main window while quitting', () => {
    const { controller, created, showMainWindow } = setup({ quitting: true });

    controller.show({ isFocusMode: true });
    created[0].emit('click');
    controller.handleActivation({ type: 'click' });

    expect(showMainWindow).not.toHaveBeenCalled();
    expect(controller.activeCount).toBe(0);
  });

  it('skips notifications that are disabled or unsupported', () => {
    const disabled = setup();
    disabled.controller.show({ isFocusMode: true, notificationsEnabled: false });
    expect(disabled.created).toHaveLength(0);
    expect(disabled.controller.activeCount).toBe(0);

    const unsupported = setup({ supported: false });
    unsupported.controller.show({ isFocusMode: true });
    expect(unsupported.created).toHaveLength(0);
    expect(unsupported.controller.activeCount).toBe(0);
  });

  it('releases references after close, failure, or a failed show', () => {
    const { controller, created } = setup();

    controller.show({ isFocusMode: true });
    created[0].emit('close');
    expect(controller.activeCount).toBe(0);

    controller.show({ isFocusMode: false });
    created[1].emit('failed');
    expect(controller.activeCount).toBe(0);

    const failing = setup({ showThrows: true });
    expect(() => failing.controller.show({ isFocusMode: true })).toThrow('show failed');
    expect(failing.controller.activeCount).toBe(0);
  });

  it('tracks each notification independently and reveals only on click activation', () => {
    const { controller, created, showMainWindow } = setup();

    controller.show({ isFocusMode: true });
    controller.show({ isFocusMode: false });
    expect(controller.activeCount).toBe(2);

    controller.handleActivation({ type: 'action' });
    controller.handleActivation({ type: 'reply' });
    expect(showMainWindow).not.toHaveBeenCalled();

    controller.handleActivation({ type: 'click' });
    expect(showMainWindow).toHaveBeenCalledTimes(1);

    created[1].emit('click');
    expect(showMainWindow).toHaveBeenCalledTimes(1);
    expect(controller.activeCount).toBe(1);
  });

  it('does not show or focus twice when instance click and global activation fire together', () => {
    const { controller, created, showMainWindow } = setup();

    controller.show({ isFocusMode: false });
    created[0].emit('click');
    controller.handleActivation({ type: 'click' });

    expect(showMainWindow).toHaveBeenCalledTimes(1);
  });

  it('never retains more than the bounded number of notification instances', () => {
    const { controller } = setup();

    for (let index = 0; index < TIMER_NOTIFICATION_RETENTION_LIMIT + 3; index += 1) {
      controller.show({ isFocusMode: true });
    }

    expect(controller.activeCount).toBe(TIMER_NOTIFICATION_RETENTION_LIMIT);

    controller.show({ isFocusMode: false });
    expect(controller.activeCount).toBe(TIMER_NOTIFICATION_RETENTION_LIMIT);
  });
});
