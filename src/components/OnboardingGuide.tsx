import React, { useEffect, useMemo, useState } from 'react';
import { Dialog } from '../ui';
import { useLanguage } from '../contexts/LanguageContext';
import type { ViewMode } from '../hooks/controller/types';
import '../styles/onboarding.css';

export type OnboardingMode = 'tour' | 'data';

export interface OnboardingGuideProps {
  open: boolean;
  mode: OnboardingMode;
  onClose: (reason: 'completed' | 'skipped' | 'dismissed') => void;
  onNavigateView?: (view: ViewMode) => void;
  onCreateHabit?: () => void;
  onCreateTask?: () => void;
}

interface StepDef {
  id: string;
  label: string;
  badge: string;
  title: string;
  sub: string;
  points: string[];
  hint: string;
  scene: 'welcome' | 'planner' | 'data' | 'safe';
  highlight?: 'inbox' | 'timeline' | 'focus';
  targetView?: ViewMode;
}

interface DataZoneDef {
  title: string;
  body: string;
  formulaTitle: string;
  bullets: string[];
}

const MATRIX_COLS: Array<Array<'p1' | 'p2' | 'p3' | 'pn' | 'pl'>> = [
  ['p1', 'p1', 'p2', 'pl'],
  ['p2', 'p3', 'pn'],
  ['p1', 'p1', 'p1', 'p2', 'p2'],
  ['p2', 'p3', 'pl', 'pl'],
  ['p1', 'p2', 'pn'],
  ['p3', 'pn'],
  ['p1', 'p1', 'p2', 'p3', 'p3'],
  ['p1', 'p2', 'pl'],
  ['p1', 'p1', 'p2', 'p2'],
  ['p2', 'p2', 'p3', 'pl'],
  ['p1', 'p1', 'p1', 'p3'],
  ['p1', 'p2', 'pn', 'pl'],
];

const HEAT_LEVELS = [
  0, 1, 2, 3, 1, 4, 2, 0, 3, 5, 2, 1, 3, 2, 4, 1, 0, 2, 3, 4, 5, 2, 1, 3, 4, 2,
  1, 3, 2, 4, 3, 1, 0, 2, 4, 3, 5, 2, 3, 1, 2, 4, 3, 0, 2, 5, 3, 1, 2, 4, 3, 2,
];

const DataGuideBoard: React.FC<{ zh: boolean }> = ({ zh }) => {
  const [activeZone, setActiveZone] = useState(0);

  const zones: DataZoneDef[] = useMemo(() => (zh ? [
    {
      title: '① 顶部 4 个 KPI：先区分「实测」和「估算」',
      body: '只有真正开启专注计时器并保存的秒数才计入「实际专注」；直接勾选完成的任务会算在「历史估算」里。',
      formulaTitle: '口径公式（与「统计口径」弹窗一致）',
      bullets: [
        '实际专注 = 已完成 + 主动停止的实测计时（扣暂停与休息）',
        '历史估算 = 手动勾完但未计时的任务 + 保留的历史时长',
        '计划达成 = 实际专注 ÷ 计划总时长（封顶 100%）',
      ],
    },
    {
      title: '② 专注投入矩阵：看清「做到了多少 vs 差了多少」',
      body: '每列代表 1 天：彩色格是实测时间，灰格是未完成的计划差额。悬停或轻点某列，底部汇总条会立刻更新。',
      formulaTitle: '读图小技巧',
      bullets: [
        '1 个方块约等于 30 分钟（视觉取整摘要）',
        '明细先累加底层实测秒数再取整，比数格子更准',
        '灰格偏多说明当天排期过满，可以适当拆小任务',
      ],
    },
    {
      title: '③ 投入结构占比：检查重点时间是否被琐事挤占',
      body: '切换「当日 / 7日 / 30日」会同步更新任务完成圆环与四色胶囊条，备考/科研时建议让 P1 紫 + P2 蓝占大头。',
      formulaTitle: '对账规则',
      bullets: [
        '只按实测专注时长计算占比，不掺入手动估算',
        '未关联或已删任务的会话仍会计入对账，总数不丢',
        '想调整优先级，去「设置 → 管理习惯」改 P1/P2/P3',
      ],
    },
    {
      title: '④ 年度专注：热力图看坚持，月柱看起伏',
      body: '汇总所选年份每天的实测专注时长，右上角可在「热力图」和「月柱」视图间切换。',
      formulaTitle: '颜色等级（仅实测计时）',
      bullets: [
        '0h 无色 · ≤1h 浅蓝 · ≤2.5h · ≤4h · ≤6h · >6h 最深',
        '悬停任意格子可查看具体日期与时长',
        '切换「月柱」可一屏对比 1–12 月总时长',
      ],
    },
    {
      title: '⑤ 单日「完成明细」：追溯到具体任务和时段',
      body: '先点一次某列选中，再点同一列（或点矩阵下方「详情 ›」）即可打开当天明细，核对哪些真正计过时。',
      formulaTitle: '复盘推荐问题',
      bullets: [
        '「标注估算的任务，明天是不是应该开计时器？」',
        '「未完成的任务，是不是单次时长设太长了？」',
        '点右上角「统计口径」可随时复查完整规则',
      ],
    },
  ] : [
    {
      title: '1. Top 4 KPIs: Measured vs. Estimated',
      body: 'Only saved focus timer seconds count as Measured focus. Manually checked tasks without a timer are tracked separately under Historical est.',
      formulaTitle: 'Calculation basis',
      bullets: [
        'Measured = completed + stopped timer sessions (excluding pause/break)',
        'Historical est. = manually completed tasks + retained history',
        'Plan attainment = Measured ÷ Planned (capped at 100%)',
      ],
    },
    {
      title: '2. Focus dot matrix: Done vs. Planned gap',
      body: 'Each column is one day: colored cells are measured time and gray cells are unfinished planned blocks. Select any day to update the readout bar.',
      formulaTitle: 'Reading tips',
      bullets: [
        'Each cell represents roughly 30 minutes (rounded visual summary)',
        'Totals sum exact measured seconds before rounding',
        'Many gray cells suggest over-planning — try smaller tasks',
      ],
    },
    {
      title: '3. Focus mix: Spot where real time goes',
      body: 'Switching Day / 7d / 30d updates both the completion ring and the four-color capsule bar so you can keep P1/P2 work front and center.',
      formulaTitle: 'Reconciliation',
      bullets: [
        'Uses measured timer seconds only (no manual estimates)',
        'Unassigned or deleted-task sessions still reconcile cleanly',
        'Update priorities anytime under Settings → Manage habits',
      ],
    },
    {
      title: '4. Annual focus: Heatmap vs. Monthly bars',
      body: 'Shows every day of the selected year using measured focus time. Switch between Heatmap and Months for a 12-month overview.',
      formulaTitle: 'Intensity scale (measured only)',
      bullets: [
        '0h empty · ≤1h · ≤2.5h · ≤4h · ≤6h · >6h deepest blue',
        'Hover any cell to see the exact date and duration',
        'Use Months to compare totals from Jan through Dec',
      ],
    },
    {
      title: '5. Day details popup: Trace exact sessions',
      body: 'Tap a selected column again (or tap Details › below the matrix) to inspect each task’s time slot, duration, and completion status.',
      formulaTitle: 'Quick review prompts',
      bullets: [
        'Which estimated tasks deserve a real focus timer tomorrow?',
        'Were unfinished tasks simply scheduled too long?',
        'Check Basis in the top-right corner anytime for all rules',
      ],
    },
  ]), [zh]);

  const current = zones[activeZone];

  return (
    <div className="ob-data-wrap">
      <button
        type="button"
        className="ob-zone"
        aria-pressed={activeZone === 0}
        onClick={() => setActiveZone(0)}
      >
        <div className="ob-zone-title">
          <span><i className="ob-pin" aria-hidden="true">1</i>{zh ? '周期核心指标（顶部 4 张瓦片）' : 'Key metrics (4 KPI tiles)'}</span>
          <span className="ob-mini-badge">{zh ? '右上切 30日 / 60日' : '30d / 60d'}</span>
        </div>
        <div className="ob-kpis">
          <div className="ob-kpi"><span>{zh ? '实际专注' : 'Measured'}</span><strong>18h 30m</strong></div>
          <div className="ob-kpi"><span>{zh ? '完成任务' : 'Completed'}</span><strong>24/31<em>77%</em></strong></div>
          <div className="ob-kpi"><span>{zh ? '历史估算' : 'Historical est.'}</span><strong>2h 00m</strong></div>
          <div className="ob-kpi"><span>{zh ? '计划达成' : 'Attainment'}</span><strong>78%</strong></div>
        </div>
      </button>

      <div className="ob-data-bento">
        <button
          type="button"
          className="ob-zone"
          aria-pressed={activeZone === 1}
          onClick={() => setActiveZone(1)}
        >
          <div className="ob-zone-title">
            <span><i className="ob-pin" aria-hidden="true">2</i>{zh ? '专注投入矩阵' : 'Focus matrix'}</span>
            <span className="ob-mini-badge">{zh ? '1 列 = 1 天' : '1 col = 1d'}</span>
          </div>
          <div className="ob-mat-key">
            <span><i style={{ background: 'var(--p1-solid, #8b46ff)' }} />P1</span>
            <span><i style={{ background: 'var(--p2-solid, #236ef2)' }} />P2</span>
            <span><i style={{ background: 'var(--p3-solid, #ff772e)' }} />P3</span>
            <span><i style={{ background: 'var(--pnone-solid, #1fbf72)' }} />{zh ? '临时' : 'Temp'}</span>
            <span><i style={{ background: 'var(--dot-planned, #d7dce3)' }} />{zh ? '未完成计划' : 'Gap'}</span>
          </div>
          <div className="ob-mat" aria-hidden="true">
            {MATRIX_COLS.map((col, cIdx) => (
              <div key={cIdx} className={`ob-mat-col${cIdx === MATRIX_COLS.length - 1 ? ' is-sel' : ''}`}>
                {col.map((cls, rIdx) => <i key={rIdx} className={`ob-dot ${cls}`} />)}
              </div>
            ))}
          </div>
          <div className="ob-readout">
            <span>{zh ? '12/28 实计 2h 00m · 完成 3/4' : '12/28 Meas. 2h · 3/4 done'}</span>
            <span style={{ color: 'var(--primary)' }}>{zh ? '详情 ›（见 ⑤）' : 'Details › (⑤)'}</span>
          </div>
        </button>

        <div className="ob-data-side">
          <button
            type="button"
            className="ob-zone"
            aria-pressed={activeZone === 2}
            onClick={() => setActiveZone(2)}
          >
            <div className="ob-zone-title">
              <span><i className="ob-pin" aria-hidden="true">3</i>{zh ? '投入结构占比' : 'Focus mix'}</span>
              <span className="ob-mini-badge">{zh ? '当日 / 7日 / 30日' : 'Day / 7d / 30d'}</span>
            </div>
            <div className="ob-mix-bar" aria-hidden="true">
              <i style={{ width: '42%', background: 'var(--p1-solid, #8b46ff)' }} />
              <i style={{ width: '31%', background: 'var(--p2-solid, #236ef2)' }} />
              <i style={{ width: '16%', background: 'var(--p3-solid, #ff772e)' }} />
              <i style={{ width: '11%', background: 'var(--pnone-solid, #1fbf72)' }} />
            </div>
            <div className="ob-mix-grid">
              <div className="ob-mix-item"><span><i className="ob-sw" style={{ background: 'var(--p1-solid, #8b46ff)' }} />{zh ? 'P1 重点' : 'P1 Focus'}</span><b>42%</b></div>
              <div className="ob-mix-item"><span><i className="ob-sw" style={{ background: 'var(--p2-solid, #236ef2)' }} />{zh ? 'P2 重要' : 'P2 Imp.'}</span><b>31%</b></div>
              <div className="ob-mix-item"><span><i className="ob-sw" style={{ background: 'var(--p3-solid, #ff772e)' }} />{zh ? 'P3 常规' : 'P3 Reg.'}</span><b>16%</b></div>
              <div className="ob-mix-item"><span><i className="ob-sw" style={{ background: 'var(--pnone-solid, #1fbf72)' }} />{zh ? '临时' : 'Temp'}</span><b>11%</b></div>
            </div>
          </button>

          <button
            type="button"
            className="ob-zone"
            aria-pressed={activeZone === 4}
            onClick={() => setActiveZone(4)}
          >
            <div className="ob-zone-title">
              <span><i className="ob-pin" aria-hidden="true">5</i>{zh ? '单日「完成明细」' : 'Day details popup'}</span>
              <span className="ob-mini-badge">{zh ? '再点同列打开' : 'Tap again'}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-soft, var(--muted-foreground))' }}>
              {zh
                ? '展示当天每项任务的起止时间、时长与状态；未计时勾完会标为「估算」。'
                : 'Lists each task’s time slot, duration, and status; manual completions are tagged est.'}
            </div>
          </button>
        </div>
      </div>

      <button
        type="button"
        className="ob-zone"
        aria-pressed={activeZone === 3}
        onClick={() => setActiveZone(3)}
      >
        <div className="ob-zone-title">
          <span><i className="ob-pin" aria-hidden="true">4</i>{zh ? '年度专注（热力图 ↔ 月柱）' : 'Annual focus (Heatmap / Months)'}</span>
          <span className="ob-mini-badge">{zh ? '颜色越深专注越久' : 'Darker = longer'}</span>
        </div>
        <div className="ob-heat-grid" aria-hidden="true">
          {HEAT_LEVELS.map((lvl, idx) => (
            <i key={idx} className={`ob-hc${lvl ? ` l${lvl}` : ''}`} />
          ))}
        </div>
      </button>

      <div className="ob-explain" aria-live="polite">
        <div>
          <h3>{current.title}</h3>
          <p>{current.body}</p>
        </div>
        <div className="ob-formula">
          <b>{current.formulaTitle}</b>
          <ul>
            {current.bullets.map((b) => <li key={b}>{b}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
};

export const OnboardingGuide: React.FC<OnboardingGuideProps> = ({
  open,
  mode,
  onClose,
  onNavigateView,
  onCreateHabit,
  onCreateTask,
}) => {
  const { language, t } = useLanguage();
  const zh = language === 'zh';
  const [step, setStep] = useState(0);

  const steps: StepDef[] = useMemo(() => (zh ? [
    {
      id: 'welcome',
      label: '欢迎总览',
      badge: '启动弹层',
      title: '1. 欢迎使用 MyLifeOS：先把一天串成一个闭环',
      sub: '首次空库启动时自动弹出（老用户升级不打扰）。按步骤即可快速掌握任务、排期、专注与数据复盘。',
      points: [
        '习惯负责长期重复，临时任务处理突发事项',
        '所有统计基于真实专注计时，不灌入假示例数据',
        '支持随时跳过，也可从「设置」重新打开',
        'Windows 与 Android 共用同一套 6 步逻辑',
      ],
      hint: '所有示例数值仅在导览内展示，不会写入你的本地记录',
      scene: 'welcome',
      targetView: 'planner',
    },
    {
      id: 'inbox',
      label: '建任务',
      badge: '计划页 · 左侧',
      title: '2. 怎么建任务：分清「习惯」和「临时任务」',
      sub: '左侧「待安排」汇总当天所有尚未排期的任务，也提供常用习惯入口。',
      points: [
        '长期重复的事（如背单词、读论文）点右下「习惯 · 管理 ›」',
        '临时事项直接输入名称，选 15/25/45/60m 一键添加',
        '四种颜色贯穿全应用：P1 紫 / P2 蓝 / P3 橙 / 临时绿',
        '支持按优先级筛选，底部可折叠查看「已完成」',
      ],
      hint: '小技巧：先用 25m 临时任务试跑一次完整流程',
      scene: 'planner',
      highlight: 'inbox',
      targetView: 'planner',
    },
    {
      id: 'timeline',
      label: '排时间轴',
      badge: '计划页 · 中间',
      title: '3. 怎么排时间：拖上 30 分钟比例时间轴',
      sub: '把任务放到具体时间块里，桌面端使用 Plan A 比例时间轴并自动分列。',
      points: [
        '从左侧拖动任务到时间槽，或点「排期」选择开始时间',
        '同一时段重叠的任务会自动并排分列，互不遮挡',
        '右上角可快速跳到「上午 / 下午 / 晚间 / 现在」',
        '不排期也能直接开始专注，已有排期会保留不变',
      ],
      hint: '手机端可在顶部「待安排 / 时间线」切换并使用排期弹窗',
      scene: 'planner',
      highlight: 'timeline',
      targetView: 'planner',
    },
    {
      id: 'focus',
      label: '开始专注',
      badge: '计划页 · 右侧',
      title: '4. 怎么专注：实时倒计时与两种显示模式',
      sub: '专注过程中实时显示 MM:SS 倒计时，关闭弹窗也会在后台持续同步。',
      points: [
        '桌面端可在设置里选「大弹窗」或「仅右侧小面板」',
        '关闭大弹窗后后台继续计时，实时 MM:SS 保持同步',
        '计时或暂停中点「完成」，立即按实测秒数结算',
        'Android 关闭弹窗后，顶部出现实时倒计时胶囊条',
      ],
      hint: '提前结束（如 30m 实际专了 24m），画像只记录实测 24m',
      scene: 'planner',
      highlight: 'focus',
      targetView: 'planner',
    },
    {
      id: 'data',
      label: '看懂数据',
      badge: '画像页 · ①–⑤ 解读',
      title: '5. 怎么看懂数据：点击上方任意 ①–⑤ 区域查看说明',
      sub: '已为你切换到「画像」页，用 3 个核心规则把图表翻译成人话。',
      points: [
        '先分清「实际专注（实测）」与「历史估算（手动勾完）」',
        '点阵图每列 1 天、每格约 30m，灰格是未完成计划',
        '四色胶囊条看重点时间占比，可切「当日 / 7日 / 30日」',
        '点击任意一天或「详情 ›」，可追溯到具体任务和时段',
      ],
      hint: '以后可在「画像 → 看图指引」随时单独打开这一页解读',
      scene: 'data',
      targetView: 'profile',
    },
    {
      id: 'safe',
      label: '备份与重开',
      badge: '完成 · 安全与入口',
      title: '6. 数据归你自己，随时可以重新打开指引',
      sub: '完成或跳过后不会再主动打扰。现在就可以创建第一条真实习惯或临时任务。',
      points: [
        '数据本地离线存储，换设备用「JSON 备份 v8」迁移',
        '指引状态独立保存在本机偏好，兼容旧版备份',
        '设置页新增「新手指引」与「如何看懂画像数据」入口',
        '结束导览后不会在库里留下任何测试或示例记录',
      ],
      hint: '点击右侧「开始使用」或直接创建你的第一项任务',
      scene: 'safe',
      targetView: 'planner',
    },
  ] : [
    {
      id: 'welcome',
      label: 'Overview',
      badge: 'Welcome',
      title: '1. Welcome to MyLifeOS: Your daily focus loop',
      sub: 'Shown automatically once on an empty library (never interrupts existing users). Master planning, focus, and stats in 6 short steps.',
      points: [
        'Habits generate recurring cards; one-time tasks handle ad-hoc work',
        'All stats come from real timer sessions — zero fake seed data',
        'Skip anytime and reopen later from Settings',
        'Same 6-step flow across Windows and Android',
      ],
      hint: 'Preview numbers inside this guide are never saved to your library',
      scene: 'welcome',
      targetView: 'planner',
    },
    {
      id: 'inbox',
      label: 'Add tasks',
      badge: 'Planner · Left',
      title: '2. Add tasks: Habits vs. one-time tasks',
      sub: 'The Inbox column holds unscheduled tasks for today and links directly to habit management.',
      points: [
        'Use Habits › for recurring routines (reading, practice, reviews)',
        'Quick-add one-time tasks with 15 / 25 / 45 / 60m pills',
        'Four colors everywhere: P1 Purple, P2 Blue, P3 Orange, Temp Green',
        'Filter by priority and expand Completed at the bottom',
      ],
      hint: 'Tip: start with one 25m task to try the full loop',
      scene: 'planner',
      highlight: 'inbox',
      targetView: 'planner',
    },
    {
      id: 'timeline',
      label: 'Schedule',
      badge: 'Planner · Center',
      title: '3. Schedule: Drag onto the 30-minute timeline',
      sub: 'Place tasks into concrete time slots with the proportional Plan A timeline and automatic lane packing.',
      points: [
        'Drag from Inbox to a slot or tap Plan to choose a time',
        'Overlapping tasks split into side-by-side lanes automatically',
        'Use AM / PM / Eve / Now pills to jump quickly',
        'You can also start focusing directly without scheduling',
      ],
      hint: 'On mobile, switch Inbox / Timeline tabs and use the time sheet',
      scene: 'planner',
      highlight: 'timeline',
      targetView: 'planner',
    },
    {
      id: 'focus',
      label: 'Focus',
      badge: 'Planner · Right',
      title: '4. Focus: Live countdown & display modes',
      sub: 'See a live MM:SS countdown everywhere — closing the modal keeps syncing in the background.',
      points: [
        'Desktop Settings lets you pick Full modal or Side panel mode',
        'Closing the modal keeps counting with live MM:SS sync',
        'Clicking Done mid-session saves measured seconds cleanly',
        'On Android, a live countdown pill stays visible at the top',
      ],
      hint: 'Finishing early (e.g. 24m of 30m) records the actual 24m',
      scene: 'planner',
      highlight: 'focus',
      targetView: 'planner',
    },
    {
      id: 'data',
      label: 'Read data',
      badge: 'Profile · 1–5 Guide',
      title: '5. Read your data: Tap any area (1–5) above',
      sub: 'Switched to the Profile view behind this guide so you can learn every chart at a glance.',
      points: [
        'Separate Measured timer time from Historical estimated entries',
        'Dot matrix: 1 col = 1 day, 1 cell ≈ 30m, gray = unfinished plan',
        'Capsule mix bar shows real focus share across Day / 7d / 30d',
        'Tap a day twice (or Details ›) for task-level records',
      ],
      hint: 'Reopen this chart guide anytime via Profile → Guide',
      scene: 'data',
      targetView: 'profile',
    },
    {
      id: 'safe',
      label: 'Backup & Replay',
      badge: 'Done · Local-first',
      title: '6. Your data stays yours — replay anytime',
      sub: 'We will not pop this up again. Create your first real habit or one-time task below.',
      points: [
        'Offline local storage; migrate via JSON v8 backup export',
        'Guide state lives separately so v1–v8 backups stay intact',
        'Replay either the tour or Data guide from Settings',
        'No sample tasks or sessions are written to your data',
      ],
      hint: 'Choose Get started or jump straight into creating your first task',
      scene: 'safe',
      targetView: 'planner',
    },
  ]), [zh]);

  useEffect(() => {
    if (open) setStep(0);
  }, [open, mode]);

  // Sync the underlying app view and subtle outline highlight while the guide is open.
  useEffect(() => {
    if (!open) return undefined;
    const desiredView: ViewMode = mode === 'data' ? 'profile' : (steps[step]?.targetView || 'planner');
    onNavigateView?.(desiredView);

    const targetKey = mode === 'data' ? 'profile' : steps[step]?.highlight;
    const targets = targetKey
      ? Array.from(document.querySelectorAll<HTMLElement>(`[data-guide-target="${targetKey}"]`))
      : [];
    targets.forEach((el) => el.setAttribute('data-guide-active', 'true'));
    return () => {
      targets.forEach((el) => el.removeAttribute('data-guide-active'));
    };
  }, [open, mode, step, steps, onNavigateView]);

  const current = steps[step];
  const isDataOnly = mode === 'data';

  return (
    <Dialog
      open={open}
      onClose={() => onClose('dismissed')}
      size="xl"
      sheet
      panelClassName="ob-dialog-panel"
      initialFocusSelector=".ob-btn.is-pri"
      title={isDataOnly
        ? (zh ? '如何看懂画像数据' : 'How to read your data')
        : (zh ? 'MyLifeOS 新手指引' : 'MyLifeOS Quick Tour')}
      closeLabel={t('close')}
      bodyPadding="md"
    >
      <div className="ob-wrap" data-slot="onboarding-guide">
        {isDataOnly ? (
          <>
            <DataGuideBoard zh={zh} />
            <div className="ob-foot">
              <span className="ob-hint">
                {zh ? '所有示意数字仅作说明，真实统计可在画像页右上「统计口径」复查。' : 'Sample numbers are illustrative only. Open Basis in Profile for exact formulas.'}
              </span>
              <div className="ob-nav-btns">
                <button
                  type="button"
                  className="ob-btn is-pri"
                  onClick={() => onClose('completed')}
                >
                  {zh ? '知道了' : 'Got it'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="ob-stepper" role="tablist" aria-label={zh ? '新手指引步骤' : 'Tour steps'}>
              {steps.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  className="ob-step-btn"
                  aria-selected={idx === step}
                  onClick={() => setStep(idx)}
                >
                  <span className="ob-step-num">{idx + 1}</span>
                  <span className="ob-step-lbl">{s.label}</span>
                </button>
              ))}
            </div>

            <div className="ob-stage">
              <div className="ob-stage-top">
                <div className="ob-brand">
                  <img src="./assets/icons/app-64.png" width={22} height={22} alt="" draggable={false} />
                  <span>{zh ? 'MyLifeOS · 新手指引' : 'MyLifeOS · Quick Tour'}</span>
                </div>
                <div className="ob-meta">
                  <span className="ob-pill">{current.badge}</span>
                  <span className="ob-pill is-primary">{step + 1} / {steps.length}</span>
                </div>
              </div>

              {current.scene === 'welcome' && (
                <div>
                  <div className="ob-welcome-head">
                    <h3>{zh ? '欢迎使用 MyLifeOS，1 分钟掌握一天闭环' : 'Master your daily focus loop in 1 minute'}</h3>
                    <p>{zh ? '把长期目标拆成每天任务，专注计时的每一秒都会沉淀成你的时间画像。' : 'Turn long-term goals into daily cards and real focus analytics.'}</p>
                  </div>
                  <div className="ob-flow-grid" style={{ marginTop: 10 }}>
                    {(zh ? [
                      ['第 1 步', '添加任务', '长期事建「习惯」，临时事在左侧快添，自动进入待安排。'],
                      ['第 2 步', '拖入时间轴', '放到 30 分钟网格，重叠任务会自动分列不遮挡。'],
                      ['第 3 步', '启动专注', '大弹窗或右侧小面板实时倒计时，提前完成按实测入账。'],
                      ['第 4 步', '回看画像', '用点阵图、四色占比和年度热力图看清时间花在哪。'],
                    ] : [
                      ['Step 1', 'Add tasks', 'Use Habits for routines or quick-add one-time tasks.'],
                      ['Step 2', 'Schedule', 'Drop onto the 30-min grid; overlaps auto-split into lanes.'],
                      ['Step 3', 'Focus', 'Live countdown in modal or side panel; saves measured time.'],
                      ['Step 4', 'Review', 'See focus matrix, mix bar, and annual heatmap in Profile.'],
                    ]).map(([n, heading, desc]) => (
                      <div key={n} className="ob-flow-card">
                        <div className="ob-flow-n">{n}</div>
                        <b>{heading}</b>
                        <p>{desc}</p>
                      </div>
                    ))}
                  </div>
                  <div className="ob-welcome-pills" style={{ marginTop: 10 }}>
                    <span className="ob-pill">{zh ? '离线本地保存 · 无需账号' : 'Offline local storage'}</span>
                    <span className="ob-pill">{zh ? 'Windows / Android 数据独立' : 'Independent per device'}</span>
                    <span className="ob-pill">{zh ? '可随时从「设置」重新打开' : 'Replay anytime in Settings'}</span>
                  </div>
                </div>
              )}

              {current.scene === 'planner' && (
                <div className="ob-shell">
                  <div className="ob-rail" aria-hidden="true">
                    <div className="ob-rail-item is-active">{zh ? '计划' : 'Plan'}</div>
                    <div className="ob-rail-item">{zh ? '画像' : 'Stats'}</div>
                    <div className="ob-rail-item">{zh ? '设置' : 'Set'}</div>
                  </div>
                  <div className="ob-workbench">
                    <div className={`ob-col${current.highlight === 'inbox' ? ' is-spot' : ' is-dim'}`}>
                      <div className="ob-col-head">
                        <span>{zh ? '待安排' : 'Inbox'}</span>
                        <span className="ob-mini-badge">3</span>
                      </div>
                      <div className="ob-chips">
                        <span className="ob-chip is-on">{zh ? '全部' : 'All'}</span>
                        <span className="ob-chip">P1</span>
                        <span className="ob-chip">P2</span>
                        <span className="ob-chip">P3</span>
                        <span className="ob-chip">{zh ? '临时' : 'Temp'}</span>
                      </div>
                      <div className="ob-quick-row">
                        <div className="ob-quick-in">{zh ? '输入临时任务…' : 'Quick add…'}</div>
                        <div className="ob-quick-btn">{zh ? '添加' : 'Add'}</div>
                      </div>
                      <div className="ob-task"><b>{zh ? '读论文 · 方法节' : 'Read paper · Method'}</b><span>{zh ? '30 分钟 · P1 · 习惯' : '30m · P1 · Habit'}</span></div>
                      <div className="ob-task p2"><b>{zh ? '线性代数错题' : 'Linear algebra'}</b><span>{zh ? '45 分钟 · P2 · 习惯' : '45m · P2 · Habit'}</span></div>
                      <div className="ob-task pn"><b>{zh ? '回复导师邮件' : 'Reply email'}</b><span>{zh ? '15 分钟 · 临时' : '15m · Temp'}</span></div>
                    </div>

                    <div className={`ob-col${current.highlight === 'timeline' ? ' is-spot' : ' is-dim'}`}>
                      <div className="ob-col-head">
                        <span>{zh ? '比例时间轴' : 'Timeline'}</span>
                        <span className="ob-mini-badge">{zh ? '上午 · 现在' : 'AM · Now'}</span>
                      </div>
                      <div className="ob-tl-row">
                        <span>09:00</span>
                        <div className="ob-tl-slot">
                          <div className="ob-tl-ev">{zh ? '读论文 · 方法节' : 'Read paper'}<small>09:00 · 30m · P1</small></div>
                        </div>
                      </div>
                      <div className="ob-now-line">{zh ? '现在 09:42' : 'Now 09:42'}</div>
                      <div className="ob-tl-row">
                        <span>10:00</span>
                        <div className="ob-tl-slot two-lanes">
                          <div className="ob-tl-ev p2">{zh ? '高数复习' : 'Math'}<small>10:00 · 45m</small></div>
                          <div className="ob-tl-ev p3">{zh ? '单词打卡' : 'Vocab'}<small>10:15 · 25m</small></div>
                        </div>
                      </div>
                      <div className="ob-tl-row">
                        <span>11:00</span>
                        <div className="ob-tl-slot" style={{ fontSize: 10 }}>
                          {zh ? '拖任务到这里排入 30m 网格' : 'Drop here for 30m grid'}
                        </div>
                      </div>
                    </div>

                    <div className={`ob-col${current.highlight === 'focus' ? ' is-spot' : ' is-dim'}`}>
                      <div className="ob-col-head">
                        <span>{zh ? '专注面板' : 'Focus panel'}</span>
                        <span className="ob-mini-badge">{zh ? '弹窗/小面板' : 'Modal/Side'}</span>
                      </div>
                      <div className="ob-focus-hero">
                        <div className="ob-focus-eye"><i className="ob-focus-dot" aria-hidden="true" />{zh ? '专注进行中' : 'Focus running'}</div>
                        <div style={{ fontSize: 11.5, fontWeight: 700 }}>{zh ? '读论文 · 方法节' : 'Read paper'}</div>
                        <div className="ob-focus-time">18:42</div>
                        <div className="ob-focus-prog"><i /></div>
                        <div className="ob-focus-acts">
                          <div className="ob-fbtn is-pri">{zh ? '暂停' : 'Pause'}</div>
                          <div className="ob-fbtn">{zh ? '完成' : 'Done'}</div>
                        </div>
                      </div>
                      <div className="ob-mobile-pill">
                        <span>{zh ? 'Android 顶部条' : 'Android top pill'}</span>
                        <code>18:42</code>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {current.scene === 'data' && <DataGuideBoard zh={zh} />}

              {current.scene === 'safe' && (
                <div className="ob-safe-grid">
                  <div className="ob-safe-card">
                    <b>{zh ? '数据都在你自己设备上' : 'Local-first & private'}</b>
                    <p>{zh ? '规划、计时、复盘全部离线运行。Windows 与 Android 互不自动同步，换设备请在「设置 → 数据管理」导出 JSON 备份（v8）。' : 'All planning and timers run offline. Transfer between devices via Settings → Data management (JSON v8).'}</p>
                  </div>
                  <div className="ob-safe-card">
                    <b>{zh ? '随时可以重看本指引' : 'Replay anytime'}</b>
                    <p>{zh ? '完成后不再主动打扰。需要复习时打开「设置 → 新手指引」或「画像 → 看图指引」即可。' : 'We will not prompt you again. Reopen anytime from Settings → Quick Tour or Profile → Guide.'}</p>
                  </div>
                  <div className="ob-safe-card">
                    <b>{zh ? 'Windows 常用快捷键' : 'Desktop shortcuts'}</b>
                    <p>
                      <span className="ob-kbd">Ctrl+1</span>{zh ? '计划' : 'Plan'}{' '}
                      <span className="ob-kbd">Ctrl+2</span>{zh ? '画像' : 'Profile'}<br />
                      <span className="ob-kbd">Ctrl+K</span>{zh ? '搜索' : 'Search'}{' '}
                      <span className="ob-kbd">Ctrl+J</span>{zh ? '当前专注' : 'Focus'}<br />
                      <span className="ob-kbd">Ctrl+Z</span>{zh ? '撤销' : 'Undo'}{' '}
                      <span className="ob-kbd">N</span>{zh ? '新建任务' : 'New task'}
                    </p>
                  </div>
                  <div className="ob-safe-card">
                    <b>{zh ? '现在开始你的第一步（可选）' : 'Start with one real item'}</b>
                    <p>{zh ? '直接创建一个真实的习惯或临时任务，不会写入任何假数据：' : 'Create a real habit or one-time task with zero sample clutter:'}</p>
                    <div className="ob-quick-actions">
                      {onCreateHabit && (
                        <button type="button" className="ob-btn" onClick={onCreateHabit}>
                          {zh ? '创建第一条习惯' : 'Add first habit'}
                        </button>
                      )}
                      {onCreateTask && (
                        <button type="button" className="ob-btn" onClick={onCreateTask}>
                          {zh ? '建一个临时任务' : 'New one-time task'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="ob-coach" aria-live="polite">
                <div>
                  <h3>{current.title}</h3>
                  <p className="ob-coach-sub">{current.sub}</p>
                </div>
                <ul className="ob-coach-points">
                  {current.points.map((pt) => <li key={pt}>{pt}</li>)}
                </ul>
                <div className="ob-foot">
                  <span className="ob-hint">{current.hint}</span>
                  <div className="ob-nav-btns">
                    {step < steps.length - 1 && (
                      <button
                        type="button"
                        className="ob-btn is-ghost"
                        onClick={() => onClose('skipped')}
                      >
                        {zh ? '跳过指引' : 'Skip tour'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="ob-btn"
                      disabled={step === 0}
                      onClick={() => setStep((v) => Math.max(0, v - 1))}
                    >
                      {zh ? '上一步' : 'Back'}
                    </button>
                    <button
                      type="button"
                      className="ob-btn is-pri"
                      onClick={() => {
                        if (step < steps.length - 1) setStep((v) => v + 1);
                        else onClose('completed');
                      }}
                    >
                      {step < steps.length - 1
                        ? (zh ? '下一步' : 'Next')
                        : (zh ? '开始使用' : 'Get started')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
};

export default OnboardingGuide;
