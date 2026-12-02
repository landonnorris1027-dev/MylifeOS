import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDateLocal, getProfileStats, parseDateLocal } from '../services/storage';
import {
  FocusHistoryPeriod,
  FocusReport,
  getFocusHistoryReport,
  getFocusTotals,
} from '../services/focusReports';
import { FocusBucketSession, FocusStack, focusHistoryBuckets } from './focusChartData';
import FocusCharts from './FocusCharts';
import SegmentedControl from './SegmentedControl';
import { Empty } from '../ui';

const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function DesktopFocusStats({
  refreshToken = 0,
}: {
  refreshToken?: number;
}) {
  const { t, language } = useLanguage();
  const zh = language === 'zh';
  const duration = (seconds: number) => {
    const wholeMinutes = Math.max(0, Math.floor(seconds / 60));
    return zh
      ? `${Math.floor(wholeMinutes / 60)}小时 ${wholeMinutes % 60}分钟`
      : `${Math.floor(wholeMinutes / 60)}h ${wholeMinutes % 60}m`;
  };

  const todayStr = formatDateLocal(new Date());
  const todayDate = parseDateLocal(todayStr);
  const [period, setPeriod] = useState<FocusHistoryPeriod>('30d');
  const [anchor, setAnchor] = useState(todayStr);

  const report = useMemo(
    () => getFocusHistoryReport(anchor, period),
    [anchor, period, refreshToken],
  );
  const buckets = useMemo(
    () => focusHistoryBuckets(report, anchor, period),
    [report, anchor, period],
  );
  const totals = useMemo(() => getFocusTotals(), [refreshToken]);
  const tasks = useMemo(() => getProfileStats(), [refreshToken]);
  const planned = report.days.reduce((sum, day) => sum + day.plannedSeconds, 0);

  const anchorDate = parseDateLocal(anchor);
  const selectedYear = anchorDate.getFullYear();
  const selectedMonth = anchorDate.getMonth() + 1;

  const years = useMemo(() => {
    const set = new Set<number>([todayDate.getFullYear() - 1, todayDate.getFullYear(), selectedYear]);
    for (const day of totals.days) {
      const y = Number(day.date.slice(0, 4));
      if (y > 0) set.add(y);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [totals.days, selectedYear, todayDate]);

  const jumpToYearMonth = (year: number, month: number) => {
    if (year === todayDate.getFullYear() && month === todayDate.getMonth() + 1) {
      setAnchor(todayStr);
    } else {
      setAnchor(formatDateLocal(new Date(year, month, 0)));
    }
  };

  return (
    <div className="profile-dashboard">
      <div className="profile-top-bar">
        <dl className="profile-period-summary">
          <div>
            <dt>{zh ? '实际计时总投入' : 'Measured focus time'}</dt>
            <dd>{duration(totals.measuredSeconds)}</dd>
          </div>
          <div>
            <dt>{t('profile_completed_tasks')}</dt>
            <dd>
              {tasks.completedTasks} / {tasks.totalTrackedTasks}
              <span className="profile-summary-note">{tasks.completionRate}%</span>
            </dd>
          </div>
          <div>
            <dt>{zh ? '历史时长（含估算）' : 'Historical (est.)'}</dt>
            <dd>{duration(totals.historicalSeconds)}</dd>
          </div>
          <div>
            <dt>{zh ? '时段计划 / 实计' : 'Planned / Measured'}</dt>
            <dd>
              {duration(planned)} / {duration(report.measuredSeconds)}
              <span className="profile-summary-note">
                {report.sessions.length}{zh ? '次' : ''}
              </span>
            </dd>
          </div>
        </dl>

        <div className="profile-ym-nav">
          <select
            aria-label={zh ? '选择年份' : 'Select year'}
            className="profile-year-select"
            value={selectedYear}
            onChange={(e) => jumpToYearMonth(Number(e.target.value), selectedMonth)}
          >
            {years.map((year) => (
              <option key={year} value={year}>
                {zh ? `${year}年` : year}
              </option>
            ))}
          </select>
          <span className="profile-ym-divider" aria-hidden="true" />
          <div
            className="profile-month-strip"
            role="group"
            aria-label={zh ? '选择月份跳转到对应点阵' : 'Select month to jump to dot matrix'}
          >
            {Array.from({ length: 12 }, (_, idx) => {
              const month = idx + 1;
              const active = selectedMonth === month;
              return (
                <button
                  key={month}
                  type="button"
                  className="profile-month-btn"
                  aria-pressed={active}
                  onClick={() => jumpToYearMonth(selectedYear, month)}
                >
                  {zh ? `${month}月` : MONTH_SHORT_EN[idx]}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <FocusCharts
        key={`charts:${anchor}:${period}`}
        anchor={anchor}
        zh={zh}
        report={report}
        period={period}
        onPeriodChange={setPeriod}
      />

      <FocusRatioStrip
        buckets={buckets}
        period={period}
        zh={zh}
        duration={duration}
      />

      <WeeklyReview
        key={`review:${anchor}:${period}`}
        report={report}
        zh={zh}
        duration={duration}
      />
    </div>
  );
}

type MixScope = 'today' | 'week' | 'period';

function FocusRatioStrip({
  buckets,
  period,
  zh,
  duration,
}: {
  buckets: {
    from: string;
    to: string;
    stacks: Record<FocusStack, number>;
    sessions: FocusBucketSession[];
  }[];
  period: FocusHistoryPeriod;
  zh: boolean;
  duration: (seconds: number) => string;
}) {
  const [scope, setScope] = useState<MixScope>('period');
  const slice = useMemo(() => {
    if (scope === 'today') return buckets.slice(-1);
    if (scope === 'week') return buckets.slice(-7);
    return buckets;
  }, [buckets, scope]);

  const totals = useMemo(() => {
    const out = { P1: 0, P2: 0, P3: 0, none: 0 };
    for (const day of slice) {
      out.P1 += day.stacks.P1;
      out.P2 += day.stacks.P2;
      out.P3 += day.stacks.P3;
      out.none += day.stacks.none;
    }
    return out;
  }, [slice]);

  const categories = [
    { key: 'P1', label: zh ? 'P1 重点' : 'P1 Focus', cssKey: 'p1', seconds: totals.P1 },
    { key: 'P2', label: zh ? 'P2 重要' : 'P2 Important', cssKey: 'p2', seconds: totals.P2 },
    { key: 'P3', label: zh ? 'P3 常规' : 'P3 Regular', cssKey: 'p3', seconds: totals.P3 },
    { key: 'none', label: zh ? '临时任务' : 'One-time', cssKey: 'pnone', seconds: totals.none },
  ] as const;

  const totalMeasured = categories.reduce((sum, item) => sum + item.seconds, 0);
  const CAPSULES = 8;
  const fromDate = slice[0]?.from ?? '';
  const toDate = slice[slice.length - 1]?.to ?? '';
  const periodLabel = period === '60d' ? (zh ? '近 60 日' : '60 days') : (zh ? '近 30 日' : '30 days');

  return (
    <section className="profile-panel profile-ratio-card" aria-label={zh ? '投入结构占比' : 'Focus mix'}>
      <div className="profile-ratio-heading">
        <div className="profile-ratio-heading-main">
          <h2>{zh ? '投入结构占比' : 'Focus mix'}</h2>
          <p className="profile-caption tabular-nums">
            {totalMeasured > 0
              ? `${fromDate === toDate ? fromDate : `${fromDate} – ${toDate}`} · ${zh ? '共' : 'Total'} ${duration(totalMeasured)}`
              : (zh ? `${fromDate === toDate ? fromDate : `${fromDate} – ${toDate}`} · 暂无实际计时` : `${fromDate} – ${toDate} · No measured focus yet`)}
          </p>
        </div>

        <SegmentedControl
          label={zh ? '占比统计范围' : 'Focus mix range'}
          value={scope}
          options={[
            { value: 'today', label: zh ? '当日' : 'Day' },
            { value: 'week', label: zh ? '近 7 日' : '7 days' },
            { value: 'period', label: periodLabel },
          ]}
          onChange={(value) => setScope(value as MixScope)}
        />
      </div>

      <div className="profile-ratio-grid">
        {categories.map((item) => {
          const share = totalMeasured > 0 ? (item.seconds / totalMeasured) * 100 : 0;
          const activeCount = item.seconds > 0 ? Math.max(1, Math.round((share / 100) * CAPSULES)) : 0;
          return (
            <div key={item.key} className="profile-ratio-item">
              <div className="profile-ratio-meta" style={{ borderColor: `var(--${item.cssKey}-solid)` }}>
                <div className="profile-ratio-title">
                  <span>{item.label}</span>
                  <strong>{share.toFixed(0)}<small>%</small></strong>
                </div>
                <span className="profile-ratio-time">{duration(item.seconds)}</span>
              </div>
              <div className="profile-ratio-capsules" aria-hidden="true">
                {Array.from({ length: CAPSULES }, (_, index) => (
                  <span
                    key={index}
                    className="profile-ratio-capsule"
                    style={{
                      background: index < activeCount
                        ? `var(--${item.cssKey}-solid)`
                        : `var(--${item.cssKey}-soft)`,
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function WeeklyReview({
  report,
  zh,
  duration,
}: {
  report: FocusReport;
  zh: boolean;
  duration: (seconds: number) => string;
}) {
  const { t } = useLanguage();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(report.tasks.length / 25));
  const currentPage = Math.min(page, pages - 1);
  const matchesTask = (
    session: (typeof report.sessions)[number],
    task: (typeof report.tasks)[number],
  ) => session.taskId === task.id && session.taskDate === task.date;
  const resultLabel = (value: 'completed' | 'stopped') =>
    value === 'completed'
      ? zh
        ? '完成'
        : 'Completed'
      : zh
        ? '主动停止'
        : 'Stopped';
  return (
    <section className="profile-panel profile-review">
      <div className="profile-section-heading">
        <div>
          <h2>{zh ? '时段复盘' : 'Period review'}</h2>
          <p className="profile-caption">
            {report.from} – {report.to}
          </p>
        </div>
        <span className="profile-count">
          {report.tasks.length} {zh ? '项任务' : 'tasks'}
        </span>
      </div>
      <p className="profile-caption profile-review-summary">
        {report.sessions.length} {zh ? '条会话' : 'sessions'} ·{' '}
        {zh ? '实际' : 'Measured'} {duration(report.measuredSeconds)} ·{' '}
        {zh ? '历史' : 'Historical'} {duration(report.historicalSeconds)}
      </p>
      <ul className="profile-review-list">
        {report.tasks
          .slice(currentPage * 25, (currentPage + 1) * 25)
          .map((task) => (
            <li key={`${task.date}:${task.id}`}>
              <details>
                <summary>
                  <span className="profile-review-date">
                    {task.date.slice(5).replace('-', '/')}
                  </span>
                  <span className="profile-review-name">{task.name}</span>
                  <span className={`profile-status status-${task.status}`}>
                    {t(`task_status_${task.status}`)}
                  </span>
                </summary>
                <div className="profile-review-detail">
                  <div>
                    <h3>{zh ? '任务笔记' : 'Task note'}</h3>
                    <p>{task.note || (zh ? '无任务笔记' : 'No task note')}</p>
                  </div>
                  <div>
                    <h3>{zh ? '复盘笔记' : 'Review note'}</h3>
                    <p>{task.review || (zh ? '无复盘笔记' : 'No review note')}</p>
                  </div>
                  <div>
                    <h3>{zh ? '关联会话' : 'Related sessions'}</h3>
                    <ul className="profile-session-list">
                      {report.sessions
                        .filter((s) => matchesTask(s, task))
                        .map((s) => (
                          <li key={s.id}>
                            {resultLabel(s.result)} ·{' '}
                            {duration(s.actualFocusSeconds)} ·{' '}
                            {s.measurement === 'measured'
                              ? zh
                                ? '实际计时'
                                : 'Measured'
                              : zh
                                ? '估算'
                                : 'Estimated'}
                          </li>
                        ))}
                    </ul>
                    {!report.sessions.some((s) => matchesTask(s, task)) && (
                      <p>—</p>
                    )}
                  </div>
                </div>
              </details>
            </li>
          ))}
      </ul>
      {!report.tasks.length && (
        <Empty
          icon={<CalendarDays size={24} />}
          title={zh ? '这个时段还没有任务记录' : 'No task records in this period'}
          description={zh
            ? '切换顶部月份或年份，查看其他时段的计划与复盘。'
            : 'Choose another month or year above to review earlier plans.'}
        />
      )}
      <nav
        aria-label={zh ? '复盘分页' : 'Review pagination'}
        className="profile-pagination"
      >
        <button
          type="button"
          className="motion-button motion-secondary"
          disabled={!currentPage}
          onClick={() => setPage(currentPage - 1)}
        >
          <ChevronLeft size={16} />
          {zh ? '上一页' : 'Previous'}
        </button>
        <span aria-live="polite">
          {currentPage + 1} / {pages}
        </span>
        <button
          type="button"
          className="motion-button motion-secondary"
          disabled={currentPage + 1 >= pages}
          onClick={() => setPage(currentPage + 1)}
        >
          {zh ? '下一页' : 'Next'}
          <ChevronRight size={16} />
        </button>
      </nav>
      {report.sessions.some(
        (s) => !report.tasks.some((task) => matchesTask(s, task)),
      ) && (
        <p className="profile-session-note">
          {zh
            ? '原任务已缺失的独立会话仍计入统计，并保留目标关联。'
            : 'Standalone sessions whose original tasks are missing remain included with their goal snapshots.'}
        </p>
      )}
    </section>
  );
}
