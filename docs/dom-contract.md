# DOM 契约清单

> 本文件由 `scripts/dom-contract.mjs` 从测试源码自动生成，请勿手改。
> 重新生成：`npm run contract:dom`　校验漂移：`npm run contract:dom:check`

本项目不使用 Testing Library，测试直接对渲染结果跑 `querySelector` / `closest`。
因此**选择器就是契约**：改类名、多包一层 div、删掉一个 `data-slot`，都可能让断言静默失效。
本清单把这份隐式契约摊开；分级说明的是"哪一类改动会让它断"。

## 摘要

| 项目 | 数量 | 说明 |
| --- | --- | --- |
| 选择器契约 | 186 | 测试直接查询的 DOM 选择器 |
| 依赖它们的测试文件 | 31 | 改契约的影响面 |
| 直接断言的可见文案 | 91 | 文案改动会断的断言 |
| 结构 | 4 | 依赖 DOM 层级或兄弟顺序 |
| 类名 | 94 | 依赖样式类名 |
| 组合 | 8 | 组合选择器 |
| 语义 | 65 | 依赖 role / aria-* / data-* / title 等语义属性 |
| 标签 | 15 | 只依赖标签名 |

## 文案型选择器（切语言就会失配）

这些选择器把中文文案写进了 `aria-label` / `title` 查询条件。测试固定跑在中文下，
所以今天能过；一旦测试切到英文，或界面文案被改写，它们会静默不再匹配。
改造方向：查 `[data-slot]` 或 `role`，把文案留给译文表。

| 选择器 | 使用者 |
| --- | --- |
| `[aria-label="仅删除今天"]` | `components/TaskCard.test.tsx` |
| `[aria-label="关闭"]` | `components/OnboardingGuide.test.tsx`<br>`components/h-redesign.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `[aria-label="确认仅删除今天"]` | `components/TaskCard.test.tsx` |
| `[title="提前完成"]` | `components/PomodoroTimer.test.tsx`<br>`m04-focus-reliability.test.tsx` |
| `button[aria-label="排入 19:30"]` | `components/w5c-desktop.test.tsx` |
| `button[title="编辑习惯"]` | `components/DurationInputs.test.tsx` |

## 结构契约（最易碎：改 DOM 层级就断）

_依赖 DOM 层级或兄弟顺序 · 4 条_

| 选择器 | 使用处 | 使用者 |
| --- | --- | --- |
| `.profile-pagination button:last-child` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-review-detail > div:last-child` | 1 | `components/DesktopFocusStats.test.tsx` |
| `:scope > li` | 1 | `components/DesktopFocusStats.test.tsx` |
| `:scope > li > details` | 1 | `components/DesktopFocusStats.test.tsx` |

## 类名契约（改样式类就断）

_依赖样式类名 · 94 条_

| 选择器 | 使用处 | 使用者 |
| --- | --- | --- |
| `.cell-P1` | 1 | `components/FocusCharts.test.tsx` |
| `.cell-bg` | 1 | `components/FocusCharts.test.tsx` |
| `.cell-planned` | 1 | `components/FocusCharts.test.tsx` |
| `.cell-unassigned` | 1 | `components/FocusCharts.test.tsx` |
| `.focus-history-column` | 4 | `components/DesktopFocusStats.test.tsx`<br>`components/FocusCharts.test.tsx`<br>`components/StorageBoundary.android.test.tsx`<br>…另 1 个 |
| `.focus-history-details .profile-caption` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.focus-history-tooltip` | 2 | `components/FocusCharts.test.tsx`<br>`m05-statistics-accuracy.test.tsx` |
| `.focus-history-tooltip-session b` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.focus-history-total strong` | 2 | `components/FocusCharts.test.tsx`<br>`m05-statistics-accuracy.test.tsx` |
| `.focus-matrix-range` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.h-day-pop-chip.muted` | 1 | `components/h-redesign.test.tsx` |
| `.h-dp-bar-col` | 1 | `components/h-redesign.test.tsx` |
| `.h-dp-col` | 1 | `components/h-redesign.test.tsx` |
| `.h-dp-seg button` | 1 | `components/h-redesign.test.tsx` |
| `.h-dp-week-axis span` | 1 | `components/h-redesign.test.tsx` |
| `.h-dur-pills button` | 1 | `components/h-redesign.test.tsx` |
| `.h-fg-readout` | 1 | `components/h-redesign.test.tsx` |
| `.h-hero-panel.is-day` | 1 | `components/h-redesign.test.tsx` |
| `.h-hero-panel.is-night` | 1 | `components/h-redesign.test.tsx` |
| `.h-live-session-pill` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.h-mobile-focus-hero` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.h-prio-pills` | 1 | `components/h-redesign.test.tsx` |
| `.h-slot-grid button` | 1 | `components/h-redesign.test.tsx` |
| `.h-slot-pick-item` | 1 | `components/h-redesign.test.tsx` |
| `.h-unplan-btn` | 1 | `components/h-redesign.test.tsx` |
| `.motion-clock-digits` | 1 | `components/PomodoroTimer.test.tsx` |
| `.motion-container` | 1 | `app-views.a11y.test.tsx` |
| `.motion-focus-close` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.motion-focus-overlay` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.motion-focus-primary` | 2 | `components/PomodoroTimer.test.tsx`<br>`m04-focus-reliability.test.tsx` |
| `.motion-saved-actions` | 1 | `components/PomodoroTimer.test.tsx` |
| `.motion-secondary` | 1 | `m04-focus-reliability.test.tsx` |
| `.motion-task-focus` | 1 | `components/TaskCard.test.tsx` |
| `.ob-zone` | 1 | `components/OnboardingGuide.test.tsx` |
| `.profile-activity-compact` | 1 | `components/StorageBoundary.android.test.tsx` |
| `.profile-distribution-card` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-distribution-duration` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-donut` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-donut-segment` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-donut-total strong` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-donut-track` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `.profile-month-btn` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-pagination` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-pagination button:disabled` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-period-summary` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-period-summary dt` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-ratio-card .profile-caption` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-ratio-grid` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-ratio-item` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-review` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-review-list` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-review-list details` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-review-summary` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-session-list` | 1 | `components/DesktopFocusStats.test.tsx` |
| `.profile-stats-basis` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.profile-summary-note` | 1 | `m05-statistics-accuracy.test.tsx` |
| `.rare-duration-input` | 2 | `components/DurationInputs.test.tsx`<br>`components/ManualTaskModal.test.tsx` |
| `.rare-duration-surface` | 1 | `components/h-redesign.test.tsx` |
| `.rare-duration-toggle` | 2 | `components/DurationInputs.test.tsx`<br>`components/ManualTaskModal.test.tsx` |
| `.ui-btn` | 1 | `components/dialog-actions.test.tsx` |
| `.ui-calendar-action` | 1 | `ui/date-picker.test.tsx` |
| `.ui-command-input` | 1 | `components/CommandPalette.test.tsx` |
| `.ui-command-item` | 1 | `components/CommandPalette.test.tsx` |
| `.ui-command-item-label` | 1 | `components/CommandPalette.test.tsx` |
| `.ui-toast-action` | 1 | `ui/toast.test.tsx` |
| `.w5c-cal-axis` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-cal-end` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-cal-hour` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-dur-pill` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-heat-week span` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-hero-expand` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.w5c-hero-progress` | 2 | `components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `.w5c-hero-timer` | 2 | `components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `.w5c-hero.is-compact.is-day` | 1 | `components/mobile-focus-hero.test.tsx` |
| `.w5c-hero.is-day` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-hero.is-night` | 2 | `components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `.w5c-hpri` | 2 | `components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `.w5c-hsec` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-kpi-tile` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-mat-col` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-prof-top-right .w5c-seg-pill button` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-quick-add-row input` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-rail` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-rail button` | 1 | `hooks/useAppShortcuts.test.tsx` |
| `.w5c-rail-btn span` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-readout-bar` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-sched-btn` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-subbar` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-trow-title` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-undo-btn` | 1 | `components/w5c-desktop.test.tsx` |
| `.w5c-year-bar-col` | 1 | `components/w5c-desktop.test.tsx` |
| `details.h-exact-fold` | 1 | `components/h-redesign.test.tsx` |
| `form.w5c-quick-add` | 1 | `components/w5c-desktop.test.tsx` |
| `path.profile-donut-segment` | 1 | `components/CompletedFocusDistribution.test.tsx` |

## 组合契约

_组合选择器 · 8 条_

| 选择器 | 使用处 | 使用者 |
| --- | --- | --- |
| `#hDaySky` | 3 | `components/h-redesign.test.tsx`<br>`components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `#hNightSky` | 3 | `components/h-redesign.test.tsx`<br>`components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `#settings-appearance` | 1 | `components/h-redesign.test.tsx` |
| `li strong` | 1 | `components/CompletedFocusDistribution.test.tsx` |
| `nav button` | 2 | `app-views.a11y.test.tsx`<br>`components/OnboardingGuide.test.tsx` |
| `tbody tr` | 3 | `components/DesktopFocusStats.test.tsx`<br>`components/FocusCharts.test.tsx`<br>`m05-statistics-accuracy.test.tsx` |
| `tfoot tr` | 1 | `m05-statistics-accuracy.test.tsx` |
| `thead th` | 1 | `m05-statistics-accuracy.test.tsx` |

## 语义契约（推荐长期依赖）

_依赖 role / aria-* / data-* / title 等语义属性 · 65 条_

| 选择器 | 使用处 | 使用者 |
| --- | --- | --- |
| `[aria-haspopup="menu"]` | 2 | `components/CompletedTaskCard.test.tsx`<br>`components/TaskCard.test.tsx` |
| `[aria-label="2026-12-09"]` | 1 | `ui/date-picker.test.tsx` |
| `[aria-label="2026-12-20"]` | 1 | `ui/date-picker.test.tsx` |
| `[aria-label="2026-12-31"]` | 1 | `ui/date-picker.test.tsx` |
| `[aria-label="仅删除今天"]` | 1 | `components/TaskCard.test.tsx` |
| `[aria-label="关闭"]` | 3 | `components/OnboardingGuide.test.tsx`<br>`components/h-redesign.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `[aria-label="确认仅删除今天"]` | 1 | `components/TaskCard.test.tsx` |
| `[aria-live]` | 1 | `components/FocusCharts.test.tsx` |
| `[aria-selected="true"]` | 1 | `components/h-redesign.test.tsx` |
| `[data-category="unassigned"]` | 1 | `m05-statistics-accuracy.test.tsx` |
| `[data-focus-display="modal"]` | 1 | `components/w5c-desktop.test.tsx` |
| `[data-focus-display="panel"]` | 1 | `components/w5c-desktop.test.tsx` |
| `[data-modal-cancel]` | 2 | `components/M03Restore.test.tsx`<br>`components/dialog-actions.test.tsx` |
| `[data-motion-state="closed"]` | 1 | `components/M03Restore.test.tsx` |
| `[data-overlay]` | 1 | `hooks/useMotionPresence.test.tsx` |
| `[data-side="prefix"]` | 1 | `ui/field.test.tsx` |
| `[data-side="suffix"]` | 1 | `ui/field.test.tsx` |
| `[data-slot="data-guide-trigger"]` | 1 | `components/OnboardingGuide.test.tsx` |
| `[data-slot="date-picker"]` | 1 | `ui/date-picker.test.tsx` |
| `[data-slot="date-picker-calendar"]` | 1 | `ui/date-picker.test.tsx` |
| `[data-slot="desktop-settings-view"]` | 1 | `app-views.a11y.test.tsx` |
| `[data-slot="dialog-overlay"]` | 1 | `ui/dialog.test.tsx` |
| `[data-slot="empty"]` | 1 | `components/CommandPalette.test.tsx` |
| `[data-slot="field-error"]` | 1 | `components/ManualTaskModal.test.tsx` |
| `[data-slot="icon-button"]` | 2 | `components/dialog-actions.test.tsx`<br>`ui/dialog.test.tsx` |
| `[data-slot="onboarding-guide"]` | 1 | `components/OnboardingGuide.test.tsx` |
| `[data-slot="onboarding-trigger"]` | 1 | `components/OnboardingGuide.test.tsx` |
| `[data-slot="profile-view"]` | 2 | `app-views.a11y.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `[data-slot="settings-trigger"]` | 1 | `app-views.a11y.test.tsx` |
| `[data-slot="toast"]` | 2 | `components/dialog-actions.test.tsx`<br>`ui/toast.test.tsx` |
| `[data-slot="toaster"]` | 1 | `ui/toast.test.tsx` |
| `[data-task-id="ov-1"]` | 1 | `components/w5c-desktop.test.tsx` |
| `[data-task-id="ov-2"]` | 1 | `components/w5c-desktop.test.tsx` |
| `[data-task-id]` | 2 | `components/CompletedTaskCard.test.tsx`<br>`components/TaskCard.test.tsx` |
| `[data-testid="first-input"]` | 1 | `hooks/useModalBehavior.test.tsx` |
| `[data-testid="last-button"]` | 1 | `hooks/useModalBehavior.test.tsx` |
| `[data-testid="trigger"]` | 1 | `hooks/useModalBehavior.test.tsx` |
| `[data-theme-pref="dark"]` | 2 | `components/h-redesign.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| `[data-trigger]` | 1 | `hooks/useMotionPresence.test.tsx` |
| `[inert]` | 3 | `components/DeleteButton.test.tsx`<br>`components/M03Restore.test.tsx`<br>`hooks/useModalBehavior.test.tsx` |
| `[inert], fieldset` | 1 | `components/StorageBoundary.android.test.tsx` |
| `[role="alert"]` | 3 | `components/DeleteButton.test.tsx`<br>`components/PomodoroTimer.test.tsx`<br>`m04-focus-reliability.test.tsx` |
| `[role="alertdialog"]` | 2 | `components/M03Restore.test.tsx`<br>`components/dialog-actions.test.tsx` |
| `[role="alertdialog"], [role="dialog"]` | 1 | `ui/dialog.test.tsx` |
| `[role="dialog"]` | 4 | `app-views.a11y.test.tsx`<br>`components/w5c-desktop.test.tsx`<br>`hooks/useModalBehavior.test.tsx`<br>…另 1 个 |
| `[role="dialog"] button` | 1 | `packaged-ui.test.ts` |
| `[role="img"]` | 1 | `components/ManualTaskModal.test.tsx` |
| `[role="menuitem"]` | 2 | `components/CompletedTaskCard.test.tsx`<br>`components/TaskCard.test.tsx` |
| `[role="radio"]` | 1 | `components/ManualTaskModal.test.tsx` |
| `[role="radiogroup"]` | 1 | `components/ManualTaskModal.test.tsx` |
| `[role="radiogroup"] [role="radio"]` | 1 | `components/h-redesign.test.tsx` |
| `[role="switch"]` | 1 | `ui/field.test.tsx` |
| `[role="tab"]` | 2 | `components/OnboardingGuide.test.tsx`<br>`components/h-redesign.test.tsx` |
| `[role=button]` | 1 | `components/StorageBoundary.test.tsx` |
| `[title="提前完成"]` | 2 | `components/PomodoroTimer.test.tsx`<br>`m04-focus-reliability.test.tsx` |
| `a[href="#settings-appearance"]` | 1 | `components/h-redesign.test.tsx` |
| `a[href="#settings-profile"]` | 1 | `components/h-redesign.test.tsx` |
| `button[aria-label="排入 19:30"]` | 1 | `components/w5c-desktop.test.tsx` |
| `button[title="编辑习惯"]` | 1 | `components/DurationInputs.test.tsx` |
| `input[type="date"]` | 1 | `ui/date-picker.test.tsx` |
| `input[type="file"]` | 2 | `components/HabitConfig.test.tsx`<br>`components/M03Restore.test.tsx` |
| `input[type="text"]` | 2 | `components/DurationInputs.test.tsx`<br>`components/ManualTaskModal.test.tsx` |
| `input[type=file]` | 1 | `components/StorageBoundary.test.tsx` |
| `section[aria-label="Data save status"]` | 1 | `components/StorageBoundary.android.test.tsx` |
| `select[aria-label="Select year"]` | 1 | `components/DesktopFocusStats.test.tsx` |

## 标签契约（最稳，也最粗）

_只依赖标签名 · 15 条_

| 选择器 | 使用处 | 使用者 |
| --- | --- | --- |
| `a` | 1 | `ui/button.test.tsx` |
| `button` | 17 | `app-views.a11y.test.tsx`<br>`components/DesktopFocusStats.test.tsx`<br>`components/DurationInputs.test.tsx`<br>…另 14 个 |
| `circle` | 1 | `components/DeleteButton.test.tsx` |
| `dt` | 1 | `components/DesktopFocusStats.test.tsx` |
| `fieldset` | 2 | `components/StorageBoundary.android.test.tsx`<br>`components/StorageBoundary.test.tsx` |
| `form` | 2 | `components/DurationInputs.test.tsx`<br>`components/ManualTaskModal.test.tsx` |
| `h2` | 1 | `ui/dialog.test.tsx` |
| `input` | 2 | `hooks/useMotionPresence.test.tsx`<br>`ui/field.test.tsx` |
| `label` | 1 | `ui/field.test.tsx` |
| `summary` | 1 | `components/DesktopFocusStats.test.tsx` |
| `svg` | 2 | `components/CompletedFocusDistribution.test.tsx`<br>`ui/button.test.tsx` |
| `td` | 2 | `components/DesktopFocusStats.test.tsx`<br>`m05-statistics-accuracy.test.tsx` |
| `textarea` | 1 | `ui/field.test.tsx` |
| `th` | 1 | `m05-statistics-accuracy.test.tsx` |
| `ul` | 1 | `components/CompletedFocusDistribution.test.tsx` |

## 文案契约（改文案就断）

| 文案 | 使用者 |
| --- | --- |
| 0/20 | `components/w5c-desktop.test.tsx` |
| 00:57 | `components/w5c-desktop.test.tsx` |
| 01:00 | `components/w5c-desktop.test.tsx` |
| 09:00–09:30 | `components/FocusCharts.test.tsx` |
| 09:07 | `components/TaskCard.test.tsx` |
| 1 / 2 | `components/DesktopFocusStats.test.tsx` |
| 100.0% | `components/CompletedFocusDistribution.test.tsx` |
| 16:30 – 16:40 | `components/h-redesign.test.tsx` |
| 2 / 2 | `components/DesktopFocusStats.test.tsx` |
| 2026-10-05 – 2026-10-11 | `components/CompletedFocusDistribution.test.tsx` |
| 2026-10-06 | `components/FocusCharts.test.tsx` |
| 2026-10-09 | `components/CompletedFocusDistribution.test.tsx` |
| 2026-12-29 | `ui/date-picker.test.tsx` |
| 22:00 | `components/w5c-desktop.test.tsx` |
| 44:27 | `components/mobile-focus-hero.test.tsx` |
| 44:29 | `components/mobile-focus-hero.test.tsx` |
| 50% | `m05-statistics-accuracy.test.tsx` |
| <1 min | `components/CompletedFocusDistribution.test.tsx` |
| D:/Backups/full-only.json | `components/M03Restore.test.tsx` |
| D:/Backups/full-v8-for-v6.json | `components/M03Restore.test.tsx` |
| Diagnostic copy only | `components/StorageBoundary.test.tsx` |
| How to read your data | `components/OnboardingGuide.test.tsx` |
| Measured focus time | `components/StorageBoundary.android.test.tsx` |
| Measured vs. Estimated | `components/OnboardingGuide.test.tsx` |
| No task records in this period | `components/DesktopFocusStats.test.tsx` |
| P1 · P2 · P3 完成度 | `components/h-redesign.test.tsx` |
| Period review | `components/StorageBoundary.android.test.tsx` |
| Reason: Native data changed; reload before retrying | `components/StorageBoundary.android.test.tsx` |
| Retried task | `components/StorageBoundary.test.tsx` |
| Rolled back task | `components/StorageBoundary.test.tsx` |
| Task name is required | `components/ManualTaskModal.test.tsx` |
| disk full | `components/M03Restore.test.tsx` |
| fault recovery export, not a regular full backup | `components/StorageBoundary.test.tsx` |
| maps manual task priority none to P3 | `components/M03Restore.test.tsx` |
| pending | `components/StorageBoundary.android.test.tsx` |
| vibration preferences | `components/M03Restore.test.tsx` |
| writes are blocked | `components/StorageBoundary.test.tsx` |
| 不携带会话记录、排期精度、撤销保留的历史时长、专注默认模式及振动设置，且手动任务无优先级会映射为 P3 | `components/M03Restore.test.tsx` |
| 专注投入矩阵 | `components/OnboardingGuide.test.tsx` |
| 临时任务 | `components/h-redesign.test.tsx`<br>`ui/dialog.test.tsx` |
| 任务 B | `ui/toast.test.tsx` |
| 任务: 日期无效 x2 | `components/M03Restore.test.tsx` |
| 休息 | `m04-focus-reliability.test.tsx` |
| 六级词汇 | `components/mobile-focus-hero.test.tsx` |
| 删除未完成 | `components/DeleteButton.test.tsx` |
| 取消 | `components/M03Restore.test.tsx` |
| 名称重复 | `ui/field.test.tsx` |
| 外观 | `components/h-redesign.test.tsx` |
| 如何看懂画像数据 | `components/OnboardingGuide.test.tsx` |
| 完成 | `components/mobile-focus-hero.test.tsx` |
| 完成明细 | `components/h-redesign.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| 完整 v8 备份包含会话、排期精度、撤销保留的历史时长、可选专注默认模式与手动任务无优先级 | `components/M03Restore.test.tsx` |
| 小时 | `ui/field.test.tsx` |
| 已保存 | `components/dialog-actions.test.tsx` |
| 已删除 | `components/DeleteButton.test.tsx` |
| 已取消或未完成完整 v8 备份，已停止导出兼容备份。 | `components/M03Restore.test.tsx` |
| 已过滤 0 条无效习惯和 2 条无效任务 | `components/M03Restore.test.tsx` |
| 开始休息 | `components/PomodoroTimer.test.tsx` |
| 恢复预览： | `components/M03Restore.test.tsx` |
| 搜索 | `components/w5c-desktop.test.tsx` |
| 撤销 | `components/w5c-desktop.test.tsx`<br>`ui/toast.test.tsx` |
| 数学真题精练 | `components/FocusCharts.test.tsx` |
| 数据归你自己 | `components/OnboardingGuide.test.tsx` |
| 日期范围 | `components/h-redesign.test.tsx` |
| 暂停 | `components/PomodoroTimer.test.tsx`<br>`components/mobile-focus-hero.test.tsx`<br>`components/w5c-desktop.test.tsx` |
| 暂无已完成任务的实际计时 | `components/CompletedFocusDistribution.test.tsx` |
| 最多 60 字 | `ui/field.test.tsx` |
| 未能创建当前数据备份，已停止恢复。 | `components/HabitConfig.test.tsx`<br>`components/M03Restore.test.tsx` |
| 欢迎使用 MyLifeOS | `components/OnboardingGuide.test.tsx` |
| 正在保存 | `components/PomodoroTimer.test.tsx` |
| 正在删除 | `components/DeleteButton.test.tsx` |
| 正在启动 | `components/PomodoroTimer.test.tsx` |
| 每周目标 | `app-views.a11y.test.tsx` |
| 目标: 重复 ID x1 | `components/M03Restore.test.tsx` |
| 管理已有习惯 (0) | `components/h-redesign.test.tsx` |
| 线性代数错题 | `components/h-redesign.test.tsx` |
| 结束后播放提示 | `ui/field.test.tsx` |
| 继续 | `components/PomodoroTimer.test.tsx`<br>`components/mobile-focus-hero.test.tsx` |
| 自选星期 | `components/h-redesign.test.tsx` |
| 要恢复 | `components/M03Restore.test.tsx` |
| 计时器启动失败，请重试。 | `components/PomodoroTimer.test.tsx` |
| 设置 | `components/h-redesign.test.tsx` |
| 请先结束当前专注或休息，再导入或恢复 | `components/M03Restore.test.tsx` |
| 请输入 1–180 之间的整数分钟 | `components/ManualTaskModal.test.tsx` |
| 请输入任务名称 | `components/ManualTaskModal.test.tsx` |
| 输入任务名、目标或备注试试 | `components/CommandPalette.test.tsx` |
| 过滤明细： | `components/M03Restore.test.tsx` |
| 近 30 日 | `components/h-redesign.test.tsx` |
| 重试保存 | `components/PomodoroTimer.test.tsx` |
| 长期生效 | `components/h-redesign.test.tsx` |
| 顶部 4 个 KPI | `components/OnboardingGuide.test.tsx` |

## 怎么用

1. **要动 `structural` 里的结构**：先跑 `npm run contract:dom:check` 确认清单是干净的，改完再跑一次，把 diff 和代码改动放在同一个 commit 里。
2. **新增测试**：优先用 `attribute` 级选择器（`[data-slot]`、`[role]`、`aria-*`），不要用 `.class` 或 `div > div:last-child`。
3. **`class` 和 `structural` 两级的数量只应下降**。上升说明新代码在加深耦合。
4. **`失效契约` 段落必须为空**。不为空说明有测试在断言不存在的东西。
