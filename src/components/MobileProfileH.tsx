import React, { useEffect, useMemo, useRef, useState } from 'react';
import { HelpCircle, Info } from 'lucide-react';
import { Dialog, Empty } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDateLocal, parseDateLocal } from '../services/storage';
import { getFocusHistoryReport, getMeasuredSecondsByDate } from '../services/focusReports';
import {
  buildDayDotBlocks,
  DOT_BLOCK_SECONDS,
  FOCUS_STACKS,
  focusHistoryBuckets,
} from './focusChartData';
import { getTaskTimeRange, minutesToTime } from '../services/scheduling';
import { normalizeTaskPriority } from '../services/taskPriority';
import { Task } from '../types';

type MixRange = '1' | '7' | '30';
type HeatView = 'grid' | 'bars';

const formatHM = (seconds: number) => {
  const totalMin = Math.max(0, Math.floor(seconds / 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
};

const shortMD = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}/${d}`;
};

const priorityColor = (p: Task['priority']) => {
  if (p === 'P1') return 'var(--p1-solid)';
  if (p === 'P2') return 'var(--p2-solid)';
  if (p === 'P3') return 'var(--p3-solid)';
  return 'var(--pnone-solid)';
};

export const MobileProfileH: React.FC<{ refreshToken?: number; onOpenDataGuide?: () => void }> = ({
  refreshToken = 0,
  onOpenDataGuide,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';

  const todayStr = formatDateLocal(new Date());
  const todayDate = parseDateLocal(todayStr);

  const [year, setYear] = useState(todayDate.getFullYear());
  const [month, setMonth] = useState(todayDate.getMonth() + 1);
  const [mixRange, setMixRange] = useState<MixRange>('30');
  const [heatView, setHeatView] = useState<HeatView>('grid');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(29);
  const heatScrollRef = useRef<HTMLDivElement>(null);

  const isCurrentMonth = year === todayDate.getFullYear() && month === todayDate.getMonth() + 1;
  const anchor = isCurrentMonth
    ? todayStr
    : formatDateLocal(new Date(year, month, 0));

  const report = useMemo(
    () => getFocusHistoryReport(anchor, '30d'),
    [anchor, refreshToken],
  );
  const buckets = useMemo(
    () => focusHistoryBuckets(report, anchor, '30d'),
    [report, anchor],
  );
  const measuredByDate = useMemo(() => getMeasuredSecondsByDate(), [refreshToken]);

  // Task completion counts per day for the 30-day window
  const days30 = useMemo(() => {
    const tasksByDate = new Map<string, Task[]>();
    for (const task of report.tasks) {
      if (task.status === 'deleted') continue;
      const list = tasksByDate.get(task.date) ?? [];
      list.push(normalizeTaskPriority(task));
      tasksByDate.set(task.date, list);
    }

    return buckets.map((bucket) => {
      const items = (tasksByDate.get(bucket.from) ?? []).slice().sort((a, b) => {
        if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
        if (a.startTime) return -1;
        if (b.startTime) return 1;
        return a.name.localeCompare(b.name);
      });
      const doneCount = items.filter((item) => item.status === 'completed').length;
      return {
        ...bucket,
        items,
        doneCount,
        totalCount: items.length,
      };
    });
  }, [buckets, report.tasks]);

  useEffect(() => {
    setSelectedIdx(Math.max(0, days30.length - 1));
  }, [anchor, days30.length]);

  useEffect(() => {
    if (heatView === 'grid' && heatScrollRef.current) {
      heatScrollRef.current.scrollLeft = heatScrollRef.current.scrollWidth;
    }
  }, [heatView, year, refreshToken]);

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
  };

  // Matrix rows: 20 rows = 10h default (30m per cell)
  const rows = useMemo(() => {
    let peak = 20;
    for (const day of days30) {
      let actualCount = 0;
      for (const key of FOCUS_STACKS) {
        if (day.stacks[key] > 0) {
          actualCount += Math.max(1, Math.round(day.stacks[key] / DOT_BLOCK_SECONDS));
        }
      }
      const plannedCount = day.plannedSeconds > 0
        ? Math.max(actualCount, Math.round(day.plannedSeconds / DOT_BLOCK_SECONDS))
        : actualCount;
      if (plannedCount > peak) peak = plannedCount;
    }
    const capped = Math.min(24, peak);
    return capped + (capped % 2);
  }, [days30]);

  const actual30Sec = days30.reduce((sum, day) => sum + day.measuredSeconds, 0);
  const progressPct = Math.min(100, Math.round((actual30Sec * 100) / (30 * 4 * 3600)));

  const safeSelIdx = Math.max(0, Math.min(days30.length - 1, selectedIdx));
  const selectedDay = days30[safeSelIdx];

  // Shared 1/7/30 day window for Task Completion + Mix Card
  const rangeDays = useMemo(() => {
    if (mixRange === '1') return days30.slice(-1);
    if (mixRange === '7') return days30.slice(-7);
    return days30;
  }, [days30, mixRange]);

  const rDone = rangeDays.reduce((s, d) => s + d.doneCount, 0);
  const rTotal = rangeDays.reduce((s, d) => s + d.totalCount, 0);
  const rPct = rTotal > 0 ? Math.round((rDone * 100) / rTotal) : 0;
  const rHistSec = rangeDays.reduce((s, d) => s + d.historicalSeconds, 0);

  const mixCounts = useMemo(() => {
    const out = { P1: 0, P2: 0, P3: 0, none: 0 };
    for (const day of rangeDays) {
      out.P1 += day.stacks.P1;
      out.P2 += day.stacks.P2;
      out.P3 += day.stacks.P3;
      out.none += day.stacks.none + day.stacks.unassigned;
    }
    return out;
  }, [rangeDays]);

  const totalMixSec = mixCounts.P1 + mixCounts.P2 + mixCounts.P3 + mixCounts.none;

  const mixItems = [
    { key: 'P1', label: zh ? 'P1 重点' : 'P1 Focus', color: 'var(--p1-solid)', sec: mixCounts.P1 },
    { key: 'P2', label: zh ? 'P2 重要' : 'P2 Important', color: 'var(--p2-solid)', sec: mixCounts.P2 },
    { key: 'P3', label: zh ? 'P3 常规' : 'P3 Regular', color: 'var(--p3-solid)', sec: mixCounts.P3 },
    { key: 'none', label: zh ? '临时任务' : 'One-time', color: 'var(--pnone-solid)', sec: mixCounts.none },
  ];

  // Ring geometry
  const ringR = 19;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0, Math.min(100, rPct)) / 100);

  // Sparkline bars data
  const sparkData = useMemo(() => {
    if (mixRange === '1') {
      const todayItems = days30[days30.length - 1]?.items ?? [];
      return (['P1', 'P2', 'P3'] as const).map((p) => {
        const subset = todayItems.filter((it) => it.priority === p);
        const dn = subset.filter((it) => it.status === 'completed').length;
        const pct = subset.length > 0 ? Math.round((dn * 100) / subset.length) : 0;
        return {
          key: p,
          label: `${p} ${dn}/${subset.length}`,
          pct: dn > 0 ? Math.max(18, pct) : 0,
          color: dn > 0 ? priorityColor(p) : undefined,
          hi: false,
        };
      });
    }
    return rangeDays.map((day) => {
      const pct = day.totalCount > 0 ? Math.round((day.doneCount * 100) / day.totalCount) : 0;
      return {
        key: day.from,
        label: `${shortMD(day.from)} ${pct}%`,
        pct,
        color: undefined,
        hi: pct >= 85,
      };
    });
  }, [mixRange, rangeDays, days30]);

  // Annual heatmap & monthly bars for `year`
  const annual = useMemo(() => {
    const jan1 = new Date(year, 0, 1);
    const dec31 = new Date(year, 11, 31);
    const cutoff = year === todayDate.getFullYear() ? todayDate : dec31;
    const startPad = (jan1.getDay() + 6) % 7; // Mon=0..Sun=6
    const cells: Array<{ empty: boolean; date: string; level: number; seconds: number }> = [];
    for (let i = 0; i < startPad; i += 1) {
      cells.push({ empty: true, date: '', level: 0, seconds: 0 });
    }
    const monthCols: Record<number, number> = {};
    const monthHours = new Array<number>(12).fill(0);
    let totalSec = 0;
    const cursor = new Date(jan1);
    let dayIdx = 0;

    while (cursor <= cutoff) {
      const iso = formatDateLocal(cursor);
      const col = Math.floor((startPad + dayIdx) / 7);
      if (cursor.getDate() === 1) monthCols[cursor.getMonth()] = col;
      const sec = measuredByDate[iso] || 0;
      totalSec += sec;
      const hours = sec / 3600;
      monthHours[cursor.getMonth()] += hours;
      const level = sec <= 0 ? 0 : hours <= 1 ? 1 : hours <= 2.5 ? 2 : hours <= 4 ? 3 : hours <= 6 ? 4 : 5;
      cells.push({ empty: false, date: iso, level, seconds: sec });
      cursor.setDate(cursor.getDate() + 1);
      dayIdx += 1;
    }

    const totalCols = Math.ceil(cells.length / 7);
    return {
      cells,
      monthCols,
      monthHours,
      totalHours: totalSec / 3600,
      totalCols,
    };
  }, [year, measuredByDate, todayDate]);

  const maxMonthHour = Math.max(1, ...annual.monthHours);

  const handleMatrixPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && !event.buttons) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const ratio = (event.clientX - bounds.left) / bounds.width;
    const idx = Math.max(0, Math.min(days30.length - 1, Math.floor(ratio * days30.length)));
    setSelectedIdx(idx);
  };

  const detailDay = detailDate ? days30.find((d) => d.from === detailDate) ?? null : null;

  const rangeSeg = (
    <div className="h-dp-seg" role="group" aria-label={zh ? '统计范围' : 'Stats range'}>
      {([
        ['1', zh ? '当日' : 'Day'],
        ['7', zh ? '7日' : '7d'],
        ['30', zh ? '30日' : '30d'],
      ] as const).map(([val, label]) => (
        <button
          key={val}
          type="button"
          aria-pressed={mixRange === val}
          onClick={() => setMixRange(val)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const monthLabel = zh
    ? `${year}年${month}月`
    : parseDateLocal(anchor).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });

  return (
    <div className="h-profile" data-slot="profile-view" data-guide-target="profile">
      {/* Top month selector + basis info button */}
      <div className="h-ep-topbar">
        <div className="h-ep-month-pill" role="group" aria-label={zh ? '选择月份' : 'Select month'}>
          <button type="button" aria-label={zh ? '上个月' : 'Previous month'} onClick={() => shiftMonth(-1)}>‹</button>
          <span>{monthLabel}</span>
          <button type="button" aria-label={zh ? '下个月' : 'Next month'} onClick={() => shiftMonth(1)}>›</button>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {onOpenDataGuide && (
            <button type="button" className="h-ep-info-btn" data-slot="data-guide-trigger" onClick={onOpenDataGuide}>
              <HelpCircle size={14} aria-hidden="true" />
              <span>{zh ? '看图' : 'Guide'}</span>
            </button>
          )}
          <button type="button" className="h-ep-info-btn" onClick={() => setRulesOpen(true)}>
            <Info size={14} aria-hidden="true" />
            <span>{zh ? '统计口径' : 'Basis'}</span>
          </button>
        </div>
      </div>

      {/* Fixed 30-day interactive dot matrix */}
      <section className="h-dp-card" aria-label={zh ? '专注投入矩阵' : 'Focus dot matrix'}>
        <div className="h-dp-card-top">
          <h2>{zh ? '专注投入矩阵' : 'Focus matrix'}</h2>
          <span className="h-dp-pill">{zh ? '近 30 日' : '30 days'}</span>
        </div>

        <div className="h-dp-metric-row">
          <div className="h-dp-big">
            {Math.floor(actual30Sec / 3600)}<small>h</small>{' '}
            {Math.floor((actual30Sec % 3600) / 60)}<small>m</small>
          </div>
          <span className="h-dp-sub">{zh ? '30 日实计' : '30d measured'}</span>
        </div>
        <div className="h-dp-bar" aria-hidden="true">
          <i style={{ width: `${progressPct}%` }} />
        </div>

        <div className="h-dp-matrix-wrap">
          <div className="h-dp-yaxis" aria-hidden="true">
            <span>10h</span><span>8h</span><span>6h</span><span>4h</span><span>2h</span><span>0h</span>
          </div>
          <div
            className="h-dp-matrix-cols"
            data-has-sel="true"
            onPointerDown={handleMatrixPointer}
            onPointerMove={handleMatrixPointer}
          >
            {days30.map((day, idx) => {
              const { cells } = buildDayDotBlocks(day.stacks, day.plannedSeconds, rows);
              const isSel = safeSelIdx === idx;
              const showTick = idx === 0 || idx === 5 || idx === 10 || idx === 15 || idx === 20 || idx === 24 || idx === days30.length - 1;
              return (
                <button
                  key={day.from}
                  type="button"
                  className="h-dp-col"
                  aria-pressed={isSel}
                  aria-label={`${shortMD(day.from)} ${zh ? '实计' : 'Measured'} ${formatHM(day.measuredSeconds)} ${zh ? '完成' : 'Done'} ${day.doneCount}/${day.totalCount}`}
                  onClick={() => {
                    if (safeSelIdx === idx) setDetailDate(day.from);
                    else setSelectedIdx(idx);
                  }}
                >
                  {cells.map((cell, rowIdx) => (
                    <i
                      key={rowIdx}
                      aria-hidden="true"
                      className={`h-dp-dot h-dot-${cell}`}
                    />
                  ))}
                  {showTick && (
                    <span className="h-dp-date-tick" aria-hidden="true">{shortMD(day.from)}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-dp-legend">
          <div className="h-dp-legend-items">
            <span><i style={{ background: 'var(--p1-solid)' }} />P1</span>
            <span><i style={{ background: 'var(--p2-solid)' }} />P2</span>
            <span><i style={{ background: 'var(--p3-solid)' }} />P3</span>
            <span><i style={{ background: 'var(--pnone-solid)' }} />{zh ? '临时' : 'Temp'}</span>
            <span><i style={{ background: 'var(--dot-planned)' }} />{zh ? '未完' : 'Plan'}</span>
          </div>
          <span className="h-dp-legend-unit">30m/{zh ? '格' : 'cell'}</span>
        </div>

        {selectedDay && (
          <button
            type="button"
            className="h-fg-readout"
            onClick={() => setDetailDate(selectedDay.from)}
          >
            <span className="h-fg-readout-main">
              <b>{shortMD(selectedDay.from)}</b>
              <span>
                {zh ? '实计' : 'Meas.'} {formatHM(selectedDay.measuredSeconds)} · {zh ? '完成' : 'Done'} {selectedDay.doneCount}/{selectedDay.totalCount}
                {selectedDay.historicalSeconds > 0
                  ? ` · ${zh ? '估算' : 'Est.'} ${formatHM(selectedDay.historicalSeconds)}`
                  : ''}
              </span>
            </span>
            <span className="h-fg-readout-more">{zh ? '详情 ›' : 'Details ›'}</span>
          </button>
        )}
      </section>

      {/* Task completion ring + sparkline card */}
      <section className="h-dp-card h-fg-comp-card" aria-label={zh ? '任务完成' : 'Task completion'}>
        <div className="h-dp-card-top">
          <h2>{zh ? '任务完成' : 'Completion'}</h2>
          {rangeSeg}
        </div>
        <div className="h-fg-comp-row">
          <div className="h-fg-comp-left">
            <div className="h-fg-ring">
              <svg viewBox="0 0 46 46" aria-hidden="true">
                <circle cx="23" cy="23" r={ringR} fill="none" stroke="var(--border)" strokeWidth="5" />
                <circle
                  cx="23"
                  cy="23"
                  r={ringR}
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringC.toFixed(1)}
                  strokeDashoffset={ringOffset.toFixed(1)}
                />
              </svg>
              <b>{rPct}%</b>
            </div>
            <div>
              <strong>{rDone} / {rTotal}</strong>
              <small>
                {mixRange === '1'
                  ? (zh ? '今日已完成' : 'Done today')
                  : (zh ? `近 ${mixRange} 日已完成` : `Done in ${mixRange}d`)}
              </small>
            </div>
          </div>
          <div className="h-fg-spark" aria-hidden="true">
            <div className="h-fg-spark-bars">
              {sparkData.map((bar) => (
                <div key={bar.key} className="h-fg-spark-bar" title={bar.label}>
                  <i
                    className={bar.hi ? 'is-hi' : bar.pct > 0 ? 'is-fill' : undefined}
                    style={{
                      height: `${bar.pct}%`,
                      background: bar.color,
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="h-fg-spark-axis">
              {mixRange === '1' ? (
                <>
                  <span>{zh ? 'P1 · P2 · P3 完成度' : 'P1 · P2 · P3'}</span>
                  <span>{rHistSec > 0 ? (zh ? `估算 ${formatHM(rHistSec)}` : `Est. ${formatHM(rHistSec)}`) : ''}</span>
                </>
              ) : (
                <>
                  <span>{rangeDays[0] ? shortMD(rangeDays[0].from) : ''}</span>
                  <span>{rangeDays[rangeDays.length - 1] ? shortMD(rangeDays[rangeDays.length - 1].from) : ''}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Compact Focus Mix card with floating full-rounded pill bar */}
      <section className="h-dp-card h-ep-mix-card" aria-label={zh ? '投入结构占比' : 'Focus mix'}>
        <div className="h-dp-card-top">
          <h2>{zh ? '投入结构占比' : 'Focus mix'}</h2>
          <span className="h-dp-sub">
            {mixRange === '1' ? (zh ? '当日' : 'Day') : (zh ? `近 ${mixRange} 日` : `${mixRange}d`)}
            {rHistSec > 0 ? (zh ? ` · 估算 ${formatHM(rHistSec)}` : ` · Est. ${formatHM(rHistSec)}`) : ''}
          </span>
        </div>

        <div className="h-ep-mix-bar" aria-hidden="true">
          {totalMixSec > 0 && mixItems
            .filter((item) => item.sec > 0)
            .map((item) => (
              <i
                key={item.key}
                style={{
                  width: `${((item.sec * 100) / totalMixSec).toFixed(2)}%`,
                  background: item.color,
                }}
              />
            ))}
        </div>

        <div className="h-ep-mix-grid">
          {mixItems.map((item) => {
            const pct = totalMixSec > 0 ? Math.round((item.sec * 100) / totalMixSec) : 0;
            return (
              <div key={item.key} className="h-ep-mix-row">
                <span className="h-ep-mix-lbl">
                  <i style={{ background: item.color }} aria-hidden="true" />
                  {item.label}
                </span>
                <span className="h-ep-mix-val">
                  {formatHM(item.sec)}
                  <b>{pct}%</b>
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Annual focus heatmap / monthly bars */}
      <section className="h-dp-card" aria-label={zh ? `${year} 年度专注` : `${year} annual focus`}>
        <div className="h-dp-card-top">
          <h2>{zh ? `${year} 年度专注` : `${year} Focus`}</h2>
          <div className="h-dp-seg" role="group" aria-label={zh ? '视图切换' : 'Annual view'}>
            <button
              type="button"
              aria-pressed={heatView === 'grid'}
              onClick={() => setHeatView('grid')}
            >
              {zh ? '热力图' : 'Heatmap'}
            </button>
            <button
              type="button"
              aria-pressed={heatView === 'bars'}
              onClick={() => setHeatView('bars')}
            >
              {zh ? '月柱' : 'Months'}
            </button>
          </div>
        </div>
        <div className="h-dp-year-sub">
          <span>{zh ? '总计' : 'Total'} <b>{annual.totalHours.toFixed(1)} h</b></span>
          <span>{zh ? '仅实测计时' : 'Measured only'}</span>
        </div>

        {heatView === 'grid' ? (
          <>
            <div className="h-dp-heat-wrap">
              <div className="h-dp-week-axis" aria-hidden="true">
                <span>{zh ? '一' : t('weekday_monday_short')}</span><span /><span>{zh ? '三' : t('weekday_wednesday_short')}</span><span /><span>{zh ? '五' : t('weekday_friday_short')}</span><span /><span />
              </div>
              <div className="h-dp-heat-scroll" ref={heatScrollRef}>
                <div className="h-dp-months-row" style={{ width: `${annual.totalCols * 14}px` }}>
                  {Object.entries(annual.monthCols).map(([mIdx, col]) => (
                    <span key={mIdx} style={{ left: `${col * 14}px` }}>
                      {zh ? `${Number(mIdx) + 1}月` : Number(mIdx) + 1}
                    </span>
                  ))}
                </div>
                <div className="h-dp-heat-grid">
                  {annual.cells.map((cell, idx) => (
                    <i
                      key={cell.empty ? `e-${idx}` : cell.date}
                      title={cell.empty ? undefined : `${cell.date} · ${formatHM(cell.seconds)}`}
                      className={`h-dp-cell${cell.empty ? ' is-empty' : cell.level ? ` l${cell.level}` : ''}`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="h-dp-heat-foot">
              <span>{zh ? '全年滚动视图' : 'Full year'}</span>
              <span className="h-dp-scale" aria-hidden="true">
                {zh ? '少' : 'Less'}
                <i className="h-dp-cell" />
                <i className="h-dp-cell l1" />
                <i className="h-dp-cell l2" />
                <i className="h-dp-cell l3" />
                <i className="h-dp-cell l4" />
                <i className="h-dp-cell l5" />
                {zh ? '多' : 'More'}
              </span>
            </div>
          </>
        ) : (
          <div className="h-dp-bars">
            {annual.monthHours.map((val, i) => {
              const hPct = val > 0 ? Math.max(8, Math.round((val * 100) / maxMonthHour)) : 0;
              const isPeak = val > 0 && val >= maxMonthHour * 0.99;
              const isCur = year === todayDate.getFullYear() && i === todayDate.getMonth();
              return (
                <div key={i} className={`h-dp-bar-col${isCur ? ' is-cur' : ''}`}>
                  <span className="h-dp-bar-val">{val >= 1 ? Math.round(val) : ''}</span>
                  <div className="h-dp-bar-wrap">
                    <i
                      className={`h-dp-bar-fill${isPeak ? ' is-peak' : val > 0 ? ' is-has' : ''}`}
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="h-dp-bar-lbl">{i + 1}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Basis / Rules modal */}
      <Dialog
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        size="sm"
        sheet
        title={zh ? '统计口径' : 'Statistics basis'}
        closeLabel={t('close')}
        bodyPadding="md"
      >
        <div className="h-ep-rules">
          <p><b>{zh ? '实际专注：' : 'Measured focus: '}</b>{zh ? '仅统计专注计时器真实运行并保存的时长。' : 'Counts only recorded focus timer sessions.'}</p>
          <p><b>{zh ? '历史估算：' : 'Historical/est.: '}</b>{zh ? '含手动标记完成但未计时的任务及保留的历史时长。' : 'Includes manually completed tasks without timer records and retained history.'}</p>
          <p><b>{zh ? '专注矩阵：' : 'Focus matrix: '}</b>{zh ? '固定展示所选月份近 30 日，每格代表 30 分钟；灰色格为未完成计划。' : 'Shows 30 days ending on the selected month. Each cell represents 30 minutes.'}</p>
          <p><b>{zh ? '年度热力图：' : 'Annual heatmap: '}</b>{zh ? '仅计入实测专注时长，可切换「月柱」一屏查看全年趋势。' : 'Measured time only. Toggle Months for a 12-month bar overview.'}</p>
          <button type="button" className="h-confirm-primary" onClick={() => setRulesOpen(false)}>
            {zh ? '知道了' : 'Got it'}
          </button>
        </div>
      </Dialog>

      {/* Day Breakdown popup sheet (NO strikethrough on planned/est chips!) */}
      <Dialog
        open={detailDay !== null}
        onClose={() => setDetailDate(null)}
        size="sm"
        sheet
        title={detailDay ? `${shortMD(detailDay.from)} · ${zh ? '完成明细' : 'Day details'}` : ''}
        closeLabel={t('close')}
        bodyPadding="md"
      >
        {detailDay && (
          <div className="h-day-pop">
            <div className="h-day-pop-meta">
              <span className="h-day-pop-chip">{zh ? '实计' : 'Meas.'} {formatHM(detailDay.measuredSeconds)}</span>
              <span className="h-day-pop-chip">{zh ? '完成' : 'Done'} {detailDay.doneCount}/{detailDay.totalCount}</span>
              {detailDay.plannedSeconds > 0 && (
                <span className="h-day-pop-chip is-neutral">{zh ? '计划' : 'Plan'} {formatHM(detailDay.plannedSeconds)}</span>
              )}
              {detailDay.historicalSeconds > 0 && (
                <span className="h-day-pop-chip is-neutral">{zh ? '估算' : 'Est.'} {formatHM(detailDay.historicalSeconds)}</span>
              )}
            </div>

            {detailDay.items.length > 0 ? (
              <div className="h-day-pop-list">
                {detailDay.items.map((item) => {
                  const isDone = item.status === 'completed';
                  const rangeLabel = item.startTime
                    ? `${item.startTime}–${minutesToTime(getTaskTimeRange(item).end)}`
                    : (zh ? '待安排' : 'Inbox');
                  return (
                    <div key={item.id} className="h-day-pop-row">
                      <i style={{ background: priorityColor(item.priority) }} aria-hidden="true" />
                      <div className="h-day-pop-body">
                        <b>{item.name}</b>
                        <small>
                          {rangeLabel} · {item.durationMinutes} {zh ? '分钟' : 'min'}
                          {isDone && !item.actualFocusMinutes ? (zh ? ' · 估算' : ' · est.') : ''}
                        </small>
                      </div>
                      <span className={`h-day-pop-state ${isDone ? 'is-ok' : 'is-todo'}`}>
                        {isDone ? (zh ? '已完成' : 'Done') : (zh ? '未完成' : 'Pending')}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Empty title={zh ? '当日暂无任务记录' : 'No task records for this day'} />
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
};

export default MobileProfileH;
