import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, HelpCircle, Info } from 'lucide-react';
import { Dialog, Empty } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import { formatDateLocal, parseDateLocal } from '../services/storage';
import { getFocusHistoryReport, getMeasuredSecondsByDate } from '../services/focusReports';
import { getTaskTimeRange, minutesToTime } from '../services/scheduling';
import { normalizeTaskPriority } from '../services/taskPriority';
import type { Task } from '../types';
import {
  buildDayDotBlocks,
  DOT_BLOCK_SECONDS,
  FOCUS_STACKS,
  focusHistoryBuckets,
} from './focusChartData';

type MatrixRange = '30d' | '60d';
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
  if (p === 'P1') return 'var(--p1-solid, #8a5cf6)';
  if (p === 'P2') return 'var(--p2-solid, #1d74f5)';
  if (p === 'P3') return 'var(--p3-solid, #f97316)';
  return 'var(--pnone-solid, #10b981)';
};

export const DesktopProfileW5C: React.FC<{ refreshToken?: number; onOpenDataGuide?: () => void }> = ({
  refreshToken = 0,
  onOpenDataGuide,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';

  const todayStr = formatDateLocal(new Date());
  const todayDate = parseDateLocal(todayStr);

  const [year, setYear] = useState(todayDate.getFullYear());
  const [month, setMonth] = useState(todayDate.getMonth() + 1);
  const [matrixRange, setMatrixRange] = useState<MatrixRange>('30d');
  const [mixRange, setMixRange] = useState<MixRange>('30');
  const [heatView, setHeatView] = useState<HeatView>('grid');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [detailDate, setDetailDate] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(29);

  const isCurrentMonth = year === todayDate.getFullYear() && month === todayDate.getMonth() + 1;
  const anchor = isCurrentMonth
    ? todayStr
    : formatDateLocal(new Date(year, month, 0));

  const report = useMemo(
    () => getFocusHistoryReport(anchor, matrixRange),
    [anchor, matrixRange, refreshToken],
  );
  const buckets = useMemo(
    () => focusHistoryBuckets(report, anchor, matrixRange),
    [report, anchor, matrixRange],
  );
  const report30 = useMemo(
    () => (matrixRange === '30d' ? report : getFocusHistoryReport(anchor, '30d')),
    [anchor, matrixRange, report, refreshToken],
  );
  const buckets30 = useMemo(
    () => (matrixRange === '30d' ? buckets : focusHistoryBuckets(report30, anchor, '30d')),
    [anchor, buckets, matrixRange, report30],
  );
  const measuredByDate = useMemo(() => getMeasuredSecondsByDate(), [refreshToken]);

  const enrichDays = (srcBuckets: typeof buckets, srcTasks: Task[]) => {
    const tasksByDate = new Map<string, Task[]>();
    for (const task of srcTasks) {
      if (task.status === 'deleted') continue;
      const list = tasksByDate.get(task.date) ?? [];
      list.push(normalizeTaskPriority(task));
      tasksByDate.set(task.date, list);
    }
    return srcBuckets.map((bucket) => {
      const items = (tasksByDate.get(bucket.from) ?? []).slice().sort((a, b) => {
        if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
        if (a.startTime) return -1;
        if (b.startTime) return 1;
        return a.name.localeCompare(b.name);
      });
      return {
        ...bucket,
        items,
        doneCount: items.filter((item) => item.status === 'completed').length,
        totalCount: items.length,
      };
    });
  };

  const matrixDays = useMemo(() => enrichDays(buckets, report.tasks), [buckets, report.tasks]);
  const days30 = useMemo(
    () => (matrixRange === '30d' ? matrixDays : enrichDays(buckets30, report30.tasks)),
    [buckets30, matrixDays, matrixRange, report30.tasks],
  );

  // Top 4 KPI strip computed directly from active period real data
  const periodMeasuredSec = matrixDays.reduce((s, d) => s + d.measuredSeconds, 0);
  const periodPlannedSec = matrixDays.reduce((s, d) => s + d.plannedSeconds, 0);
  const periodHistoricalSec = matrixDays.reduce((s, d) => s + d.historicalSeconds, 0);
  const periodDone = matrixDays.reduce((s, d) => s + d.doneCount, 0);
  const periodTotal = matrixDays.reduce((s, d) => s + d.totalCount, 0);
  const periodDonePct = periodTotal > 0 ? Math.round((periodDone * 100) / periodTotal) : 0;
  const periodPlanPct = periodPlannedSec > 0
    ? Math.min(100, Math.round((periodMeasuredSec * 100) / periodPlannedSec))
    : 0;

  // Matrix rows: compact 14 rows (7h) baseline matching W5C prototype, auto-expands up to 24 rows (12h) if real data exceeds
  const matrixRows = useMemo(() => {
    let peak = 14;
    for (const day of matrixDays) {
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
  }, [matrixDays]);

  const yLabels = useMemo(() => {
    const maxH = Math.round(matrixRows / 2);
    const step = maxH <= 8 ? 2 : maxH <= 10 ? 2 : 3;
    const out: string[] = [];
    for (let h = maxH; h >= 0; h -= step) out.push(`${h}h`);
    if (out[out.length - 1] !== '0h') out.push('0h');
    return out;
  }, [matrixRows]);

  const safeSelIdx = Math.max(0, Math.min(matrixDays.length - 1, selectedIdx));
  const selectedDay = matrixDays[safeSelIdx];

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
    { key: 'P1', label: 'P1', color: 'var(--p1-solid, #8a5cf6)', sec: mixCounts.P1 },
    { key: 'P2', label: 'P2', color: 'var(--p2-solid, #1d74f5)', sec: mixCounts.P2 },
    { key: 'P3', label: 'P3', color: 'var(--p3-solid, #f97316)', sec: mixCounts.P3 },
    { key: 'none', label: zh ? '临时' : 'Temp', color: 'var(--pnone-solid, #10b981)', sec: mixCounts.none },
  ];

  // Ring geometry
  const ringR = 19;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - Math.max(0, Math.min(100, rPct)) / 100);

  // Sparkline bars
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
        hi: pct >= 80,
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
    return { cells, monthCols, monthHours, totalHours: totalSec / 3600, totalCols };
  }, [year, measuredByDate, todayDate]);

  const maxMonthHour = Math.max(1, ...annual.monthHours);

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth() + 1);
    setSelectedIdx(matrixRange === '60d' ? 59 : 29);
  };

  const handleMatrixRange = (next: MatrixRange) => {
    setMatrixRange(next);
    setSelectedIdx(next === '60d' ? 59 : 29);
  };

  const monthLabel = zh
    ? `${year}年${month}月`
    : parseDateLocal(anchor).toLocaleDateString('en-US', { year: 'numeric', month: 'short' });

  const detailDay = detailDate ? matrixDays.find((d) => d.from === detailDate) ?? null : null;

  return (
    <div className="w5c-profile" data-slot="profile-view" data-guide-target="profile">
      {/* Top month selector + basis info + 30/60d range */}
      <div className="w5c-prof-top">
        <div className="w5c-month-pill" role="group" aria-label={zh ? '选择月份' : 'Select month'}>
          <button type="button" aria-label={zh ? '上个月' : 'Previous month'} onClick={() => shiftMonth(-1)}>
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <span>{monthLabel}</span>
          <button type="button" aria-label={zh ? '下个月' : 'Next month'} onClick={() => shiftMonth(1)}>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="w5c-prof-top-right">
          {onOpenDataGuide && (
            <button type="button" className="w5c-chip-btn" data-slot="data-guide-trigger" onClick={onOpenDataGuide}>
              <HelpCircle size={14} aria-hidden="true" />
              <span>{zh ? '看图指引' : 'Guide'}</span>
            </button>
          )}
          <button type="button" className="w5c-chip-btn" onClick={() => setRulesOpen(true)}>
            <Info size={14} aria-hidden="true" />
            <span>{zh ? '统计口径' : 'Basis'}</span>
          </button>
          <div className="w5c-seg-pill" role="group" aria-label={zh ? '矩阵周期' : 'Matrix range'}>
            <button
              type="button"
              aria-pressed={matrixRange === '30d'}
              onClick={() => handleMatrixRange('30d')}
            >
              {zh ? '近 30 日' : '30d'}
            </button>
            <button
              type="button"
              aria-pressed={matrixRange === '60d'}
              onClick={() => handleMatrixRange('60d')}
            >
              {zh ? '近 60 日' : '60d'}
            </button>
          </div>
        </div>
      </div>

      {/* 4 Compact KPI Tiles */}
      <div className="w5c-kpi-strip" aria-label={zh ? '周期核心指标' : 'Key metrics'}>
        <div className="w5c-kpi-tile">
          <span>{zh ? '实际专注' : 'Measured'}</span>
          <strong>{formatHM(periodMeasuredSec)}</strong>
        </div>
        <div className="w5c-kpi-tile">
          <span>{zh ? '完成任务' : 'Completed'}</span>
          <strong>
            {periodDone} / {periodTotal}
            <em>{periodDonePct}%</em>
          </strong>
        </div>
        <div className="w5c-kpi-tile">
          <span>{zh ? '历史估算' : 'Historical est.'}</span>
          <strong>{formatHM(periodHistoricalSec)}</strong>
        </div>
        <div className="w5c-kpi-tile">
          <span>{zh ? '计划达成' : 'Plan attainment'}</span>
          <strong>{periodPlanPct}%</strong>
        </div>
      </div>

      {/* 2-Column Bento Row: Interactive Matrix + (Completion & Capsule Mix) */}
      <div className="w5c-prof-bento">
        <section className="w5c-panel" aria-label={zh ? '专注投入矩阵' : 'Focus dot matrix'}>
          <div className="w5c-panel-head">
            <h2>
              <span>{zh ? '专注投入矩阵' : 'Focus matrix'}</span>
              <span className="w5c-cnt">{matrixRange === '60d' ? (zh ? '近 60 日' : '60d') : (zh ? '近 30 日' : '30d')}</span>
            </h2>
            <b style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: 'var(--w5c-ink)' }}>
              {formatHM(periodMeasuredSec)}
            </b>
          </div>

          <div className="w5c-mat-wrap">
            <div className="w5c-mat-y" aria-hidden="true">
              {yLabels.map((lbl) => <span key={lbl}>{lbl}</span>)}
            </div>
            <div
              className="w5c-mat-cols"
              style={{ gridTemplateColumns: `repeat(${matrixDays.length}, minmax(0, 1fr))` }}
            >
              {matrixDays.map((day, idx) => {
                const { cells } = buildDayDotBlocks(day.stacks, day.plannedSeconds, matrixRows);
                const isSel = safeSelIdx === idx;
                const step = matrixDays.length > 40 ? 15 : 10;
                const showTick = idx === 0 || idx === matrixDays.length - 1 || idx % step === step - 1;
                return (
                  <button
                    key={day.from}
                    type="button"
                    className={`w5c-mat-col${isSel ? ' is-sel' : ''}`}
                    aria-pressed={isSel}
                    aria-label={`${shortMD(day.from)} ${zh ? '实计' : 'Measured'} ${formatHM(day.measuredSeconds)} ${zh ? '完成' : 'Done'} ${day.doneCount}/${day.totalCount}`}
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={() => {
                      if (safeSelIdx === idx) setDetailDate(day.from);
                      else setSelectedIdx(idx);
                    }}
                  >
                    {cells.map((cell, rIdx) => (
                      <i key={rIdx} aria-hidden="true" className={`h-dot-${cell}`} />
                    ))}
                    {showTick && <span className="w5c-mat-tick" aria-hidden="true">{shortMD(day.from)}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedDay && (
            <button
              type="button"
              className="w5c-readout-bar"
              onClick={() => setDetailDate(selectedDay.from)}
            >
              <span>
                <b>{shortMD(selectedDay.from)}</b>{' '}
                {zh ? '实计' : 'Meas.'} {formatHM(selectedDay.measuredSeconds)} · {zh ? '完成' : 'Done'} {selectedDay.doneCount}/{selectedDay.totalCount}
                {selectedDay.historicalSeconds > 0
                  ? ` · ${zh ? '估算' : 'Est.'} ${formatHM(selectedDay.historicalSeconds)}`
                  : ''}
              </span>
              <span className="w5c-readout-more">{zh ? '详情 ›' : 'Details ›'}</span>
            </button>
          )}
        </section>

        <div className="w5c-prof-side">
          {/* Task Completion Ring + Sparkline */}
          <section className="w5c-panel" aria-label={zh ? '任务完成' : 'Task completion'}>
            <div className="w5c-panel-head">
              <h3>{zh ? '任务完成' : 'Completion'}</h3>
              <div className="w5c-seg-pill" role="group" aria-label={zh ? '统计范围' : 'Stats range'}>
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
            </div>

            <div className="w5c-prof-comp-row">
              <div className="w5c-ring">
                <svg viewBox="0 0 46 46" aria-hidden="true">
                  <circle cx="23" cy="23" r={ringR} fill="none" stroke="var(--w5c-line)" strokeWidth="4.8" />
                  <circle
                    cx="23"
                    cy="23"
                    r={ringR}
                    fill="none"
                    stroke="var(--w5c-accent)"
                    strokeWidth="4.8"
                    strokeLinecap="round"
                    strokeDasharray={ringC.toFixed(1)}
                    strokeDashoffset={ringOffset.toFixed(1)}
                  />
                </svg>
                <b>{rPct}%</b>
              </div>
              <div className="w5c-prof-comp-meta">
                <strong>{rDone} / {rTotal}</strong>
                <small>
                  {mixRange === '1'
                    ? (zh ? '今日已完成' : 'Done today')
                    : (zh ? `近 ${mixRange} 日已完成` : `Done in ${mixRange}d`)}
                </small>
              </div>
              <div className="w5c-spark" aria-hidden="true">
                <div className="w5c-spark-bars">
                  {sparkData.map((bar) => (
                    <div key={bar.key} title={bar.label}>
                      <i
                        className={bar.hi ? 'is-hi' : bar.pct > 0 ? 'is-fill' : undefined}
                        style={{ height: `${bar.pct}%`, background: bar.color }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Compact Focus Mix Card with Floating Full-Rounded Capsule Bar */}
          <section className="w5c-panel" aria-label={zh ? '投入结构占比' : 'Focus mix'}>
            <div className="w5c-panel-head">
              <h3>{zh ? '投入结构占比' : 'Focus mix'}</h3>
              <span className="w5c-subtag">
                {mixRange === '1' ? (zh ? '当日' : 'Day') : (zh ? `近 ${mixRange} 日` : `${mixRange}d`)}
                {rHistSec > 0 ? (zh ? ` · 估算 ${formatHM(rHistSec)}` : ` · Est. ${formatHM(rHistSec)}`) : ''}
              </span>
            </div>

            <div className={`w5c-mix-bar${totalMixSec === 0 ? ' is-empty' : ''}`} style={{ height: 11, margin: '8px 0 10px' }} aria-hidden="true">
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

            <div className="w5c-mix-grid" style={{ gap: '6px 14px' }}>
              {mixItems.map((item) => {
                const pct = totalMixSec > 0 ? Math.round((item.sec * 100) / totalMixSec) : 0;
                return (
                  <div key={item.key} className="w5c-mix-item" style={{ fontSize: 11.5 }}>
                    <span>
                      <i style={{ background: item.color }} aria-hidden="true" />
                      {item.label}
                    </span>
                    <small>
                      {formatHM(item.sec)}
                      <b>{pct}%</b>
                    </small>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Full-Width Annual Focus Heatmap / Monthly Bars */}
      <section className="w5c-panel" style={{ marginTop: 12 }} aria-label={zh ? `${year} 年度专注` : `${year} annual focus`}>
        <div className="w5c-panel-head">
          <h2>
            <span>{zh ? `${year} 年度专注` : `${year} Focus`}</span>
            <span className="w5c-subtag" style={{ fontWeight: 600, marginLeft: 4 }}>
              {zh ? `实计 ${annual.totalHours.toFixed(1)}h` : `Measured ${annual.totalHours.toFixed(1)}h`}
            </span>
          </h2>
          <div className="w5c-seg-pill" role="group" aria-label={zh ? '年度视图' : 'Annual view'}>
            <button type="button" aria-pressed={heatView === 'grid'} onClick={() => setHeatView('grid')}>
              {zh ? '热力图' : 'Heatmap'}
            </button>
            <button type="button" aria-pressed={heatView === 'bars'} onClick={() => setHeatView('bars')}>
              {zh ? '月柱' : 'Months'}
            </button>
          </div>
        </div>

        {heatView === 'grid' ? (
          <div className="w5c-heat-wrap">
            <div className="w5c-heat-week" aria-hidden="true">
              <span>{zh ? '一' : t('weekday_monday_short')}</span><span /><span>{zh ? '三' : t('weekday_wednesday_short')}</span><span /><span>{zh ? '五' : t('weekday_friday_short')}</span><span /><span />
            </div>
            <div className="w5c-heat-scroll">
              <div className="w5c-heat-months" style={{ width: `${annual.totalCols * 15}px` }}>
                {Object.entries(annual.monthCols).map(([mIdx, col]) => (
                  <span key={mIdx} style={{ left: `${col * 15}px` }}>
                    {zh ? `${Number(mIdx) + 1}月` : Number(mIdx) + 1}
                  </span>
                ))}
              </div>
              <div className="w5c-heat-grid">
                {annual.cells.map((cell, idx) => (
                  <i
                    key={cell.empty ? `e-${idx}` : cell.date}
                    title={cell.empty ? undefined : `${cell.date} · ${formatHM(cell.seconds)}`}
                    className={`w5c-hc${cell.empty ? ' is-empty' : cell.level ? ` l${cell.level}` : ''}`}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="w5c-year-bars">
            {annual.monthHours.map((val, i) => {
              const hPct = val > 0 ? Math.max(8, Math.round((val * 100) / maxMonthHour)) : 0;
              const isCur = year === todayDate.getFullYear() && i === todayDate.getMonth();
              return (
                <div key={i} className={`w5c-year-bar-col${isCur ? ' is-cur' : ''}`}>
                  <span className="w5c-year-bar-val">{val >= 1 ? `${Math.round(val)}h` : ''}</span>
                  <div className="w5c-year-bar-track">
                    <i style={{ height: `${hPct}%` }} />
                  </div>
                  <span className="w5c-year-bar-lbl">{zh ? `${i + 1}月` : i + 1}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Statistics Basis Modal */}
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
          <p><b>{zh ? '专注矩阵：' : 'Focus matrix: '}</b>{zh ? '展示所选月份近 30 日或 60 日，每格代表 30 分钟；灰色格为未完成计划。' : 'Shows 30 or 60 days ending on the selected month. Each cell represents 30 minutes.'}</p>
          <p><b>{zh ? '年度热力图：' : 'Annual heatmap: '}</b>{zh ? '仅计入实测专注时长，可切换「月柱」一屏查看全年趋势。' : 'Measured time only. Toggle Months for a 12-month bar overview.'}</p>
          <button type="button" className="h-confirm-primary" onClick={() => setRulesOpen(false)}>
            {zh ? '知道了' : 'Got it'}
          </button>
        </div>
      </Dialog>

      {/* Day Breakdown Popup */}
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

export default DesktopProfileW5C;
