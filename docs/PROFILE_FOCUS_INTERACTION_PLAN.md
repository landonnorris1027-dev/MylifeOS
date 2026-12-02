# 画像页专注投入明细与配色精修计划

> 状态：待执行（已纳入规划）
> 关联范围：`专注画像（Profile）` 视图交互增强、`src/styles/tokens.css` 优先级/临时任务配色精修

## 一、现状与需求差距

1. **投入结构占比胶囊条**：当前应用画像页展示「专注投入」20 日/周柱状图（[FocusCharts.tsx](file:///d:/考研/69b2/MylifeOS-main/src/components/FocusCharts.tsx)）与两张环形图（[CompletedFocusDistribution.tsx](file:///d:/考研/69b2/MylifeOS-main/src/components/CompletedFocusDistribution.tsx)），尚未引入横向「胶囊分段占比条」卡片。
2. **柱图悬停缺少单任务执行时间**：当前在 `FocusCharts.tsx` 悬停某一日方块时，悬浮框（`.focus-history-tooltip`）仅显示当天按优先级聚合的分钟数（`P1 / P2 / P3 / 临时任务 / 少于计划`），不会直接列出当天每条具体任务的执行时间段与时长；而底层 [FocusSession](file:///d:/考研/69b2/MylifeOS-main/src/main/focus-session.ts#L1-L17) 已完整保存 `startedAt`、`endedAt`、`actualFocusSeconds`、`taskName`、`priority` 与 `result` 字段。
3. **四色配色区隔与久视舒适度**：当前 `tokens.css` 中 `P2`（`#5b8def`）与 `P3`（`#9ab8db`）同处蓝色区间，图表与图例区隔度偏弱；参考图的高饱和四色虽然区隔鲜明，但在任务完成态整卡铺色场景下略偏刺眼，适合在「紫 / 蓝 / 橙 / 绿」四相分离的基础上微调降低饱和度。

---

## 二、功能与交互改造计划

### 1. 柱图悬停/聚焦显示当天具体任务执行时间

- **数据源聚合（`src/components/focusChartData.ts`）**：
  - 复用 `FocusReport.sessions`（仅取 `measurement === 'measured'` 的真实计时会话），按 `taskDate` 归属到对应日期桶（日粒度展示当天所有会话；周粒度展示按天/任务汇总或前几项高频会话）。
  - 按 `startedAt` 升序排列，格式化本地执行时段（如 `09:00–09:45`）及实际专注分钟数（不足 1 分钟显示 `<1 分钟`）。
  - 若同一任务在一天内有多次专注会话，默认按时间先后逐条列出执行时段（超出 5 条时在悬浮框底部汇总显示 `其余 N 条共 X 分钟`，避免悬浮框撑出视口）。
- **Tooltip 交互与边界适配（`src/components/FocusCharts.tsx` & `focus-history.css`）**：
  - 保留鼠标悬停（`onMouseEnter` / `onPointerMove`）、点击、以及键盘 `ArrowLeft` / `ArrowRight` / `Home` / `End` 选中任意方块触发悬浮框的交互。
  - Tooltip 顶部保留日期与当日实计总分钟数，主体区域增加**当天任务执行明细列表**（`优先级色点 + 执行时段 HH:MM–HH:MM + 任务名称 + 时长`），底部保留 `少于计划` 提示（仅当 `shortfallSeconds > 0` 时展示）。
  - 拓展 Tooltip 宽度与动态左右钳位逻辑，确保首尾柱与移动端窄屏不裁切、不溢出，同时同步更新 `.sr-only` `aria-live` 无障碍摘要。
- **周期粒度支持（近 14 日 / 近 20 日可评估或默认保持 20 日结构）**：
  - 根据最终选定的视图形态，评估「近 14 日」或维持「近 20 日 / 20 周」切换，保证与既有测试和窄屏布局兼容。

### 2. 「投入结构占比」胶囊分段条卡片

- 在画像统计区域评估新增（或替代/补充）**胶囊分段占比条**组件：
  - 基于同一统计口径（`P1 / P2 / P3 / 临时任务` 的实际专注占比），将每个分类用固定数量圆角胶囊格（实心色表示占比进度，同色系浅底表示余量）直观呈现，与上方关键指标和下方历史柱图形成统一视觉节奏。
  - 保持零数据态可读性（全浅底胶囊 + 明确空态说明）。

### 3. 轻盈四色（微淡推荐版）Token 落地

- 在确认最终色板后更新 `src/styles/tokens.css` 的 `:root`（浅色）与 `.dark`（深色）两组数据色 Token：
  - 保持 **紫（P1）/ 蓝（P2）/ 珊瑚橙（P3）/ 鼠尾草绿（临时任务）** 四相分离，消除原 P2/P3 同色系混淆；
  - 将高饱和色相向下回调约 15%–25% 彩度，并让实心完成态文字（`--p*-on-solid`）使用深墨色系以维持 `≥ 4.5:1`（实测 `5.03:1`–`11.37:1`）WCAG AA 对比度。

---

## 三、验证与验收标准

1. **单测与契约**：补充 `focusChartData.test.ts` 与 `FocusCharts.test.tsx` 用例，覆盖跨午夜会话按 `taskDate` 归属、多条会话按 `startedAt` 排序、执行时段格式化及不足 1 分钟边界；更新 `docs/dom-contract.md`（如有新增选择器）。
2. **门禁校验**：`npm run verify:quality`（`typecheck`、`lint:a11y`、`contract:dom:check`、`contrast:check`、`vitest run`、`build`、`build:main`）全绿。
3. **浏览器实测**：分别在 `1440×900` 桌面端和 `390×844` 移动端检查浅色/深色模式下柱图悬停 Tooltip（首柱、中柱、尾柱、空数据日、多任务日）以及任务完成态卡片渲染，确认无溢出、无遮挡、无控制台报错。
