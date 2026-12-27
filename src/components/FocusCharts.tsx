import React, { useMemo, useState } from 'react';
import { FocusHistoryPeriod, FocusReport } from '../services/focusReports';
import { parseDateLocal } from '../services/storage';
import { reportMinutes } from './focusDisplay';
import {
  buildDayDotBlocks,
  DOT_BLOCK_SECONDS,
  FOCUS_STACKS,
  FocusStack,
  focusHistoryBuckets,
} from './focusChartData';
import SegmentedControl from './SegmentedControl';
import './focus-history.css';

const formatDurationLabel = (seconds: number, zh: boolean) => {
  const wholeMinutes = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(wholeMinutes / 60);
  const m = wholeMinutes % 60;
  if (zh) return h > 0 ? `${h}小时 ${m}分钟` : `${m}分钟`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

const shortDayLabel = (isoDate: string) => {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${m}/${d}`;
};

export default function FocusCharts({
  report,
  anchor,
  period,
  onPeriodChange,
  zh,
}: {
  report: FocusReport;
  anchor: string;
  period: FocusHistoryPeriod;
  onPeriodChange: (period: FocusHistoryPeriod) => void;
  zh: boolean;
}) {
  const buckets = useMemo(
    () => focusHistoryBuckets(report, anchor, period),
    [report, anchor, period],
  );
  const [selected, setSelected] = useState<number | null>(null);
  const active = selected === null ? null : buckets[selected];
  const mobileReadoutBucket = active ?? [...buckets].reverse().find((b) => b.measuredSeconds > 0 || b.plannedSeconds > 0) ?? buckets[buckets.length - 1];

  const stackLabel = (key: FocusStack) => {
    if (key === 'P1') return zh ? 'P1 重点' : 'P1 Focus';
    if (key === 'P2') return zh ? 'P2 重要' : 'P2 Important';
    if (key === 'P3') return zh ? 'P3 常规' : 'P3 Regular';
    if (key === 'none') return zh ? '临时任务' : 'One-time';
    return zh ? '未分类' : 'Unassigned';
  };

  const unit = zh ? '分钟' : 'min';
  const plannedLabel = zh ? '计划' : 'Planned';
  const measuredLabel = zh ? '实际' : 'Measured';
  const uncompletedLabel = zh ? '未完成计划' : 'Uncompleted plan';
  const untitledLabel = zh ? '未命名任务' : 'Untitled task';

  const totalMeasured = buckets.reduce((sum, b) => sum + b.measuredSeconds, 0);
  const totalPlanned = buckets.reduce((sum, b) => sum + b.plannedSeconds, 0);
  const totalHistorical = buckets.reduce((sum, b) => sum + b.historicalSeconds, 0);
  const totalShortfall = Math.max(0, totalPlanned - totalMeasured);
  const attainment = totalPlanned > 0 ? Math.round((totalMeasured / totalPlanned) * 100) : 0;

  const hasUnassigned = buckets.some((b) => b.stacks.unassigned > 0);
  const visibleLegendStacks = FOCUS_STACKS.filter(
    (key) => key !== 'unassigned' || hasUnassigned,
  );

  // Default 20 rows = 10 hours (30m each). Grow in pairs of rows only when a day exceeds 10 hours.
  const rows = useMemo(() => {
    let peak = 20;
    for (const bucket of buckets) {
      let actualCount = 0;
      for (const key of FOCUS_STACKS) {
        if (bucket.stacks[key] > 0) {
          actualCount += Math.max(1, Math.round(bucket.stacks[key] / DOT_BLOCK_SECONDS));
        }
      }
      const plannedCount = bucket.plannedSeconds > 0
        ? Math.max(actualCount, Math.round(bucket.plannedSeconds / DOT_BLOCK_SECONDS))
        : actualCount;
      if (plannedCount > peak) peak = plannedCount;
    }
    const capped = Math.min(24, peak);
    return capped + (capped % 2);
  }, [buckets]);

  const maxHours = rows / 2;
  const yTicks = useMemo(() => {
    if (rows === 20) return ['10h', '8h', '6h', '4h', '2h', '0h'];
    return Array.from({ length: 5 }, (_, idx) => `${Math.round((maxHours * (4 - idx)) / 4)}h`);
  }, [maxHours, rows]);

  const columnsData = useMemo(
    () => buckets.map((bucket) => buildDayDotBlocks(bucket.stacks, bucket.plannedSeconds, rows)),
    [buckets, rows],
  );

  const anchorDate = parseDateLocal(anchor);
  const ymLabel = zh
    ? `${anchorDate.getFullYear()}年${anchorDate.getMonth() + 1}月`
    : anchorDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
  const rangeText = `${shortDayLabel(buckets[0].from)} – ${shortDayLabel(buckets[buckets.length - 1].to)}`;

  const sessionSummaryText = (bucket: (typeof buckets)[number]) => {
    if (!bucket.sessions.length) return '';
    const items = bucket.sessions.slice(0, 4).map((entry) =>
      `${entry.timeRange} ${entry.taskName || untitledLabel} ${reportMinutes(entry.seconds)}`,
    );
    return ` · ${items.join('; ')}`;
  };

  const bucketStackSummary = (bucket: (typeof buckets)[number]) => {
    const summary = FOCUS_STACKS
      .filter((key) => bucket.stacks[key] > 0)
      .map((key) => `${stackLabel(key)} ${reportMinutes(bucket.stacks[key])} ${unit}`)
      .join(', ');
    return summary ? ` · ${summary}` : '';
  };

  const bucketLabel = (bucket: (typeof buckets)[number]) =>
    `${bucket.from} · ${plannedLabel} ${reportMinutes(bucket.plannedSeconds)} ${unit} · ${measuredLabel} ${reportMinutes(bucket.measuredSeconds)} ${unit} · ${uncompletedLabel} ${reportMinutes(bucket.shortfallSeconds)} ${unit} · ${zh ? '历史' : 'Historical'} ${reportMinutes(bucket.historicalSeconds)} ${unit}${sessionSummaryText(bucket)}${bucketStackSummary(bucket)}`;

  const onArrow = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = buckets.length - 1;
    if (event.key === 'Escape') {
      setSelected(null);
      return;
    }
    const next = event.key === 'ArrowRight'
      ? Math.min(last, index + 1)
      : event.key === 'ArrowLeft'
        ? Math.max(0, index - 1)
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? last
            : -1;
    if (next < 0) return;
    event.preventDefault();
    setSelected(next);
    (event.currentTarget.parentElement?.children[next] as HTMLElement)?.focus();
  };

  const scrub = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return;
    const colsEl = event.currentTarget.querySelector('.focus-matrix-columns');
    const bounds = (colsEl ?? event.currentTarget).getBoundingClientRect();
    if (!bounds.width) return;
    const ratio = (event.clientX - bounds.left) / bounds.width;
    const idx = Math.max(0, Math.min(buckets.length - 1, Math.floor(ratio * buckets.length)));
    setSelected(idx);
  };

  const tickStep = buckets.length <= 30 ? 5 : 10;
  const minEndGap = buckets.length <= 30 ? 2 : 4;

  return (
    <div className="focus-history">
      <section className="profile-panel focus-history-card" aria-label={zh ? '专注投入方块矩阵' : 'Focus dot matrix'}>
        <div className="focus-history-heading">
          <div className="focus-matrix-title-block">
            <div className="focus-matrix-title-row">
              <h2>{zh ? '专注投入方块矩阵' : 'Focus dot matrix'}</h2>
              <span className="focus-matrix-badge">{zh ? '每块 = 30 分钟' : '1 block = 30m'}</span>
              <span className="focus-matrix-range">{ymLabel} · {rangeText}</span>
            </div>
            <div className="focus-history-total">
              <strong key={`${period}:${anchor}:${totalMeasured}`}>
                {formatDurationLabel(totalMeasured, zh)}
              </strong>
              <span className="focus-matrix-subkpi">
                {zh
                  ? `计划投入 ${formatDurationLabel(totalPlanned, true)} · 达成 ${attainment}%`
                  : `Planned ${formatDurationLabel(totalPlanned, false)} · ${attainment}% done`}
              </span>
            </div>
            <div className="focus-matrix-progress" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(0, attainment))}%` }} />
            </div>
          </div>

          <SegmentedControl
            label={zh ? '时间窗口' : 'Time window'}
            value={period}
            options={[
              { value: '30d', label: zh ? '近 30 日' : '30 days' },
              { value: '60d', label: zh ? '近 60 日' : '60 days' },
            ]}
            onChange={(value) => {
              setSelected(null);
              onPeriodChange(value as FocusHistoryPeriod);
            }}
          />
        </div>

        <div className="focus-history-inline-legend" aria-hidden="true">
          {visibleLegendStacks.map((key) => (
            <span key={key}>
              <i className={`focus-history-key stack-${key}`} />
              {stackLabel(key)}
            </span>
          ))}
          <span>
            <i className="focus-history-key planned" />
            {uncompletedLabel}
          </span>
          {!totalMeasured && (
            <span className="focus-history-inline-empty">
              {zh ? '该时段暂无实际计时' : 'No measured focus in this window'}
            </span>
          )}
        </div>

        <div
          className={`focus-matrix-plot ${buckets.length > 30 ? 'is-60d' : 'is-30d'}`}
          onPointerDown={scrub}
          onPointerMove={scrub}
          onPointerLeave={() => setSelected(null)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSelected(null);
          }}
        >
          <div className="focus-matrix-inner">
            <div className="focus-matrix-yaxis" aria-hidden="true">
              {yTicks.map((tick) => <span key={tick}>{tick}</span>)}
            </div>

            <div className="focus-matrix-grid-wrap">
              <div
                key={`${period}:${anchor}`}
                className="focus-matrix-columns"
                style={{ '--cols': buckets.length } as React.CSSProperties}
                data-active={selected !== null}
              >
                {buckets.map((bucket, index) => {
                  const { cells } = columnsData[index];
                  const isActive = selected === index;
                  return (
                    <button
                      type="button"
                      key={bucket.from}
                      className="focus-history-column focus-matrix-column"
                      data-motion-feedback="self"
                      aria-label={bucketLabel(bucket)}
                      aria-pressed={isActive}
                      onClick={() => setSelected((prev) => (prev === index ? null : index))}
                      onFocus={() => setSelected(index)}
                      onMouseEnter={() => setSelected(index)}
                      onKeyDown={(event) => onArrow(event, index)}
                    >
                      {isActive && <span className="focus-matrix-crosshair" aria-hidden="true" />}
                      {[...cells].reverse().map((cell, rowIdx) => (
                        <span
                          key={rowIdx}
                          aria-hidden="true"
                          className={`focus-matrix-cell cell-${cell}`}
                        />
                      ))}
                    </button>
                  );
                })}
              </div>

              <div
                className="focus-matrix-xlabels"
                style={{ '--cols': buckets.length } as React.CSSProperties}
                aria-hidden="true"
              >
                {buckets.map((bucket, index) => {
                  const isLast = index === buckets.length - 1;
                  const show = index === 0 || isLast || (index % tickStep === 0 && buckets.length - 1 - index >= minEndGap);
                  return (
                    <span key={bucket.from}>
                      {show ? shortDayLabel(bucket.from) : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {active && selected !== null && (() => {
            const visibleSessions = active.sessions.slice(0, 5);
            const extraSessions = active.sessions.slice(5);
            const extraSeconds = extraSessions.reduce((sum, item) => sum + item.seconds, 0);
            const leftPercent = ((selected + 0.5) / buckets.length) * 100;
            return (
              <div
                className="focus-history-tooltip"
                aria-hidden="true"
                style={{ left: `clamp(0px, calc(${leftPercent}% - 128px), calc(100% - 256px))` }}
              >
                <div className="focus-history-tooltip-heading">
                  <strong>{active.from}</strong>
                  <span>
                    {measuredLabel} {reportMinutes(active.measuredSeconds)}{unit} / {plannedLabel} {reportMinutes(active.plannedSeconds)}{unit}
                  </span>
                </div>

                {visibleSessions.length > 0 ? (
                  <div className="focus-history-tooltip-sessions">
                    {visibleSessions.map((entry) => (
                      <div key={entry.id} className="focus-history-tooltip-session">
                        <i className={`focus-history-key stack-${entry.priority}`} />
                        <time>{entry.timeRange}</time>
                        <span className="focus-history-tooltip-name">{entry.taskName || untitledLabel}</span>
                        <b>{reportMinutes(entry.seconds)} {unit}</b>
                      </div>
                    ))}
                    {extraSessions.length > 0 && (
                      <div className="focus-history-tooltip-more">
                        <span>{zh ? `其余 ${extraSessions.length} 条会话` : `+${extraSessions.length} more sessions`}</span>
                        <b>{reportMinutes(extraSeconds)} {unit}</b>
                      </div>
                    )}
                  </div>
                ) : active.measuredSeconds > 0 ? (
                  <div className="focus-history-tooltip-sessions">
                    {FOCUS_STACKS.filter((key) => active.stacks[key] > 0).map((key) => (
                      <div key={key} className="focus-history-tooltip-session">
                        <i className={`focus-history-key stack-${key}`} />
                        <span className="focus-history-tooltip-name">{stackLabel(key)}</span>
                        <b>{reportMinutes(active.stacks[key])} {unit}</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="focus-history-tooltip-empty">
                    {zh ? '当日暂无实际计时会话' : 'No measured sessions this day'}
                  </div>
                )}

                {active.historicalSeconds > 0 && (
                  <span className="focus-history-tooltip-shortfall focus-history-tooltip-historical">
                    <i className="focus-history-key stack-unassigned" />
                    {zh ? '历史/估算（不计入点阵）' : 'Historical/est. (excluded)'}
                    <b>{reportMinutes(active.historicalSeconds)} {unit}</b>
                  </span>
                )}

                {active.shortfallSeconds > 0 && (
                  <span className="focus-history-tooltip-shortfall">
                    <i className="focus-history-key planned" />
                    {uncompletedLabel}
                    <b>{reportMinutes(active.shortfallSeconds)} {unit}</b>
                  </span>
                )}
              </div>
            );
          })()}
        </div>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {active ? bucketLabel(active) : ''}
        </p>
        {mobileReadoutBucket && (
          <div className="focus-matrix-readout">
            <strong>{shortDayLabel(mobileReadoutBucket.from)}</strong>
            <span>
              {measuredLabel} {reportMinutes(mobileReadoutBucket.measuredSeconds)}m · {plannedLabel} {reportMinutes(mobileReadoutBucket.plannedSeconds)}m
              {mobileReadoutBucket.historicalSeconds > 0 ? ` · ${zh ? '历史' : 'Hist.'} ${reportMinutes(mobileReadoutBucket.historicalSeconds)}m` : ''}
            </span>
          </div>
        )}
      </section>

      <details className="focus-history-details">
        <summary>{zh ? '查看时段每日明细表' : 'View daily breakdown table'}</summary>
        <p className="profile-caption">
          {zh
            ? '彩色方块代表实际专注（每块约 30 分钟），灰色方块代表未完成的当日计划，历史估算单独统计不堆入点阵。时长先按秒求和，再截断为整分钟展示，因此单行数值或“计划 − 实际”可能与合计行或时段汇总略有差异。'
            : 'Coloured blocks show measured focus (~30 min each); neutral grey shows uncompleted plan; historical estimates are counted separately. Durations are summed in seconds first and truncated to whole minutes, so individual rows or Planned − Measured may differ from the total row or period total.'}
        </p>
        <div className="profile-table-scroll">
          <table>
            <caption className="sr-only">{zh ? '时段专注明细，单位分钟' : 'Period focus details in minutes'}</caption>
            <thead>
              <tr>
                {[zh ? '日期' : 'Date', plannedLabel, measuredLabel, zh ? '历史' : 'Historical', uncompletedLabel].map((label) => (
                  <th key={label} scope="col">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {buckets.map((bucket) => (
                <tr key={bucket.from}>
                  <th scope="row">{bucket.from}</th>
                  <td>{reportMinutes(bucket.plannedSeconds)}</td>
                  <td>{reportMinutes(bucket.measuredSeconds)}</td>
                  <td>{reportMinutes(bucket.historicalSeconds)}</td>
                  <td>{reportMinutes(bucket.shortfallSeconds)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{zh ? '合计（按秒求和）' : 'Total (summed)'}</th>
                <td>{reportMinutes(totalPlanned)}</td>
                <td>{reportMinutes(totalMeasured)}</td>
                <td>{reportMinutes(totalHistorical)}</td>
                <td>{reportMinutes(totalShortfall)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>
    </div>
  );
}
