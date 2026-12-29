# MyLifeOS

[English](README.md) · **简体中文**

**从今天要做什么，到时间实际花在哪里。**

MyLifeOS 是一款面向备考、科研和长期个人项目的**离线优先**效率工具。把一件事设成习惯，它就会按规则自动生成每日任务卡；你可以在比例时间轴上为它留出时间、直接启动实时专注，最后在画像里回看计划时间和实测投入。提供 **Windows**、**Android** 原生应用与**网页预览**——当前最新发布版本为 **`v0.2.2`**。

[下载与快速开始（`v0.2.2`）](#快速开始与下载) · [v0.2 更新亮点](#v02-核心更新) · [内置新手指引](#内置新手指引与数据解读) · [专注画像](#看懂专注画像) · [完整使用指南](USER_GUIDE.md)

![MyLifeOS v0.2.2 桌面规划页：待安排、Plan A 比例时间轴、自动分列与昼景专注卡](docs/profile-ui/planner-desktop.png)

*`v0.2.2` 桌面规划页实拍（合成示例数据）—— 30 分钟比例时间轴、重叠任务自动分列（`14:00` + `14:30`）、紧凑非整刻块（`13:07 · 25m`）、昼景专注卡与圆角启动图标。*

<details>
<summary>查看深色规划页（tonal 深色任务块）与新版「新增习惯」表单</summary>

![MyLifeOS v0.2.2 深色模式桌面规划页与夜景专注卡](docs/profile-ui/planner-dark-desktop.png)

![MyLifeOS v0.2.2 拆分后的「新增习惯」完整表单与底部固定操作栏](docs/profile-ui/habit-form-desktop.png)

</details>

## v0.2 核心更新

`MyLifeOS v0.2.2` 汇总了 `0.2.x` 系列在桌面端、手机端和平板端的全部主要升级：

- **拆分「新增习惯」与「管理习惯」（`0.2.2`）**：抽出共享完整版 `HabitForm`（名称、目标、保留语义色紫/蓝/橙的优先级、每日次数步进器、`DurationPicker`、生效日期范围与重复星期），在手机端 `QuickNewSheet`、桌面右下角 `+` 菜单、`Ctrl+K` 命令面板和新手指引中统一复用；「管理习惯」精简为纯净列表 + 删除 + 独立编辑弹窗，新增弹窗底部固定 `footer` 区域，修复悬浮按钮遮挡表单问题。
- **全端统一主题化日期选择器 `DatePicker`（`0.2.2`）**：替换 `HabitForm`、`CommandPalette`、`RescheduleModal`、`BatchRescheduleModal` 及 `App.tsx` 中的全部原生 `<input type="date">`，实时跟随浅色 / 深色 / 跟随系统主题，彻底解决安卓浅色模式下弹出黑色原生日期框的问题。同时将 Android 原生兜底主题色更新为 `#0B57D0` / `#7EA7F0`（含 `values-night/styles.xml`）。
- **桌面端入口与文案对齐（`0.2.2`）**：`Ctrl+K` 命令面板补齐「新增习惯」并将原「习惯配置」统一为「管理习惯」；桌面设置页「当前启用」习惯行支持点击直达管理界面。
- **6 步互动新手指引与 ①–⑤ 看图指引（`0.2.1`）**：首次空库启动自动弹出（老用户升级不打扰），零假数据污染，状态独立保存且兼容 `v1–v8` 备份结构；随时可在「设置 → 使用指引」或「画像 → 看图指引」重新打开。
- **深色 tonal 任务块与平板竖屏双列布局（`0.2.1`）**：深色模式采用更柔和的 tonal 任务块配色；平板端（`smallestScreenWidthDp >= 600`）同一 APK 自适应横屏 3 栏 / 竖屏 2 栏并解除竖屏锁定。
- **W5C 桌面工作台、比例时间轴与实时专注同步（`0.2.0`）**：`60 px/h` Plan A 比例时间轴支持重叠任务自动分列；大弹窗 / 桌面右侧小面板 / Android 顶部实时倒计时胶囊条全端同步 `MM:SS`；全平台圆角透明底启动图标；修复 Windows 通知横幅及通知中心点击无法返回窗口的问题。

## 一项任务怎么走完一天

以「读论文」为例：在「新增习惯」里设为工作日每天 2 次、每次 30 分钟、优先级 **P1**。到工作日打开计划页，待安排池就会出现两张「读论文」任务卡。

| 你想做什么 | 在 MyLifeOS 里怎么做 |
| --- | --- |
| **建习惯或临时任务** | 长期重复的事通过「新增习惯」（设置、桌面 `+` 菜单或 `Ctrl+K`）创建完整规则；临时事项在左侧「待安排」直接快添（`15m / 25m / 45m / 60m`）。已有规则统一在「管理习惯」里修改或删除。 |
| **给任务留时间** | 在统一的 **30 分钟网格**上把任务拖入时间轴，或点击卡片用主题化日期/时段选择器排期。桌面 W5C 工作台采用 **Plan A 比例时间轴**（`60 px/h`），重叠任务自动并排分列，紧凑块保留开始时间与时长（如 `· 09:07 · 25m`）。旧的非整刻排期保持原时刻不移动。 |
| **有空就开始专注** | 直接在待安排或时间轴点击「开始专注」。当天未完成任务均可启动计时，已有排期会保留。桌面端可在「设置 → 专注默认模式」选择**大弹窗**或**仅右侧小面板**。 |
| **实时同步倒计时** | 大弹窗与右侧小面板均显示实时 **`MM:SS` 倒计时**；关闭弹窗后后台继续运行并保持同步。Android 关闭弹窗后，顶部会出现**实时倒计时胶囊条**，显示剩余 `MM:SS` 并可一键回到计时。计时或暂停中直接点击「完成」会立即结算，不留残留计时器。 |
| **记录实测投入** | 原定 30 分钟、实际专注 24 分钟后提前完成，画像只按实测 24 分钟记录。保存成功后，可开始休息或返回计划。 |
| **复盘与调整** | 到「画像」查看当日专注时段、计划差额与任务笔记；计划变化时可对未完成临时任务单条或批量改期。 |

### 桌面端快捷键

`Ctrl+1` 计划 · `Ctrl+2` 画像 · `Ctrl+K` 搜索任务与快捷操作（**新增任务**、**新增习惯**、**管理习惯**、**设置**）· `Ctrl+J` 返回当前专注 · `Ctrl+Z` 撤销本次运行内最近任务操作 · `N` 新增临时任务 · `Escape` 关闭当前弹窗或覆盖层。

## 内置新手指引与数据解读

- **6 步互动导览**：欢迎总览 → 建任务 → 排时间轴 → 开始专注 → 看懂数据 → 备份与重开。第 5 步会自动将背景页面切到「画像」，方便对照真实图表理解含义。
- **①–⑤ 数据解读图**：点击任意区域即可看懂顶部 4 个 KPI（区分**实际专注**与**历史估算**）、专注投入矩阵、四色投入结构占比、年度热力图/月柱及单日完成明细。
- **零数据污染**：导览中的示意数值不会写入你的业务库；指引完成/跳过状态保存在独立偏好键 `mylifeos_onboarding_v1`，完全不改动 `schema v1–v8` 备份结构。
- **随时重开**：需要复习时，在「设置 → 使用指引」重新进入，或在「画像 → 看图指引」单独打开图表讲解。

![MyLifeOS v0.2.2 内置 ①–⑤ 画像数据解读弹窗](docs/profile-ui/data-guide-desktop.png)

## 看懂专注画像

![专注画像浅色界面：4 个 KPI 瓦片、近 30 日点阵矩阵、四色占比与年度热力图](docs/profile-ui/profile-dot-matrix-desktop.png)

*`v0.2.2` 专注画像实拍（合成示例数据）—— 顶部 4 项核心指标、近 30 日实测点阵与灰色计划差额、完成圆环与趋势条、四色胶囊占比及 2026 年度热力图。*

- **顶部 4 个核心指标**：区分**实际专注**（仅统计计时器真实保存的秒数）与**历史估算**（手动勾完但未计时的任务及保留的历史时长），同时展示**完成任务**数与**计划达成**（封顶 100%）。
- **专注投入矩阵（`近 30 日 / 近 60 日`）**：每列代表一天，彩色方块按约 30 分钟一格展示实测投入，灰色方块表示未完成的计划差额。悬停或轻点某列可更新底部汇总条；再点同一列（或点「详情 ›」）即可查看每项任务的起止时间与完成状态。
- **任务完成与投入结构（`当日 / 7日 / 30日`）**：规划与画像共用四种语义色——**紫色 P1 重点**、**蓝色 P2 重要**、**橙色 P3 常规**、**绿色 临时任务**。占比仅按实测专注时长计算，未关联与已删任务会话同样对账计入。
- **年度专注**：支持在 5 级**热力图**与 12 个月**月柱**视图间切换，随时点击右上角「统计口径」核对全部公式。

方块是视觉取整摘要，明细与汇总先累加底层实测秒数再做显示取整。已完成和主动停止的专注均计入实测，暂停与休息时间从中扣除。

<details>
<summary>查看深色模式画像与年度月柱视图</summary>

![深色模式下的专注画像与投入占比](docs/profile-ui/profile-dot-matrix-dark-desktop.png)

![切换为「月柱」视图的 12 个月年度专注统计](docs/profile-ui/compact-heatmap-desktop.png)

</details>

## 和同类工具怎么选

MyLifeOS 最适合需要**把重复习惯、每天的排期和实测专注记录关联起来**，且希望数据完全留在自己手里的人。

| 你的需求 | 同类工具的做法 | MyLifeOS 的区别 |
| --- | --- | --- |
| 让长期习惯落实到每天 | Todoist 支持用自然语言设置重复日期并在日历查看。[Todoist 重复日期](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | 一条规则可按日期范围、星期、每日次数和单次时长生成多张任务卡，每张都可单独排期和计时。 |
| 在一个应用里计划和专注 | 滴答清单（TickTick）提供日历、习惯、任务专注和专注统计。[TickTick 官方帮助](https://help.ticktick.com/articles/7055792921664028672) | 画像把任务分类、计划差额和实测时间放进同一幅矩阵，选中一天即可追溯到具体任务和时段。 |
| 追踪时间实际花在哪里 | Toggl Track 的日历支持查看、补录和编辑工时。[Toggl Track 日历计时](https://support.toggl.com/en-us/article/tracking-time-in-the-calendar-view-1fftm9r/) | 从个人习惯和当天任务卡出发，计时结束后把实测投入直接带回任务复盘，并保留原计划供对比。 |

## 本地优先与备份安全

- **无账号、无自动同步**：日常规划、计时与历史查看完全离线。Windows、Android 与网页预览数据完全独立，修改一端不会自动同步到另一端。
- **完整 `schema v8` 备份**：通过「设置 → 数据管理」导出 JSON，包含目标、习惯、每日任务、实测专注会话（`focusSessions`）及五组偏好（含显式设置的 `focusDisplayMode`）。
- **安全恢复与故障导出**：导入前须先结束或放弃活动会话，校验时给出双语过滤明细，确认后先保存外部操作前备份并创建内部恢复点（最多保留 7 份）。保存失败时可重试或导出待保存修改（带 `exportKind: "fault-pending"` 标识，非普通完整备份）。

<details>
<summary>与旧版本交换备份</summary>

当前版本可导入 **v1–v8**（旧版 5/15 分钟排期偏好自动归一为 30 分钟，且不移动 `09:07` 等既有非整刻任务）。导出兼容备份时会**先强制保存完整 v8 备份**，再导出用于 Android 0.1.4 的 **v7** 或用于 Windows 0.1.3 的 **v6**。兼容备份会省略实测专注会话、排期精度、撤销保留的历史时长与 `focusDisplayMode`，并将手动任务无优先级映射为 `P3`；v6 还不携带振动偏好。见[备份实现](src/services/storage/backupService.ts)与[数据与兼容性规范](docs/数据与兼容性规范.md)。

</details>

## 快速开始与下载

当前最新发布版：**[MyLifeOS v0.2.2](https://github.com/landonnorris1027-dev/MylifeOS/releases/tag/v0.2.2)**（发布于 `2026-12-29`）。

| 平台 | 下载 / 启动方式 | 说明 |
| --- | --- | --- |
| **Windows x64** | [MyLifeOS-Setup-0.2.2.exe](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/MyLifeOS-Setup-0.2.2.exe)（`121,674,027` 字节） | 未签名 NSIS 安装器，可能出现 SmartScreen 提示。SHA-256：`8556449e50df7d4a22d085336c2b9c0ec2ac0dfa4e9892bfe2c250eb3780937a`。自行构建运行 `npm run electron:build`。 |
| **Android 7+（手机 / 平板）** | [MyLifeOS-0.2.2.apk](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/MyLifeOS-0.2.2.apk)（`4,208,044` 字节） | `versionCode 14`，个人 Android Debug 证书（`281b2584…88`）。SHA-256：`7da5e93390ecea464e8a0334957b60f8b6523d9ca32610c32d14421428a9bc7c`。同一安装包自适应手机与平板。 |
| **校验清单与声明** | [SHA256SUMS.txt](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/SHA256SUMS.txt) · [THIRD_PARTY_NOTICES.md](https://github.com/landonnorris1027-dev/MylifeOS/releases/download/v0.2.2/THIRD_PARTY_NOTICES.md) | 覆盖升级前请先结束计时、导出 JSON 备份并核对 SHA-256。 |
| **网页预览** | 运行 `npm ci && npm start`（需 Node.js 22.12+） | 打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。使用浏览器独立存储，后台计时请使用原生应用。 |

## 验证状态与已知限制

- **Windows `0.2.2`**：已通过 [Windows CI #52508267876](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/52508267876)（含 `verify:release`、覆盖新手指引 / 习惯拆分 / 主题化 `DatePicker` 的实包烟雾与回归检查及 `verify:p0-native`）。此前 `0.2.0` 本机点验确认托盘、锁屏、休眠唤醒及通知横幅/通知中心点击返回均通过。安装包保持未签名。
- **Android `0.2.2`（`versionCode 14`）**：本机已通过 31/31 JVM 单测、`lintRelease` 及固定证书核验（`281b25848eaa36031a406022f3f76fa998ef57761d0832c0fe5d62afa8e69b88`）。此前 `0.2.0 → 0.2.1` 已在 API 33 模拟器通过覆盖升级；真实手机（震动马达、厂商省电、通知送达）仍待实测。若系统提示签名不匹配，**请停止安装，切勿卸载清数据**。
- **其他已知限制**：部分浅色专注卡片文字对比度偏低；未实测物理断电和磁盘耗尽；尚未接入应用内自动更新。

## 开发与文档

项目基于 **React 18**、**TypeScript**、**Vite**、**Electron** 与 **Capacitor**。

- `npm start` — 启动网页预览（`http://127.0.0.1:3000`）。
- `npm run electron:dev` — 启动 Windows 桌面开发模式。
- `npm run verify:release` — 运行类型检查、无障碍 lint、DOM 契约校验、对比度校验、Vitest 测试、前端/主进程构建与 Electron 类型检查。
- `npm run electron:build` — 执行 `verify:release`、清理构建并打包 Windows x64 NSIS 安装器。
- `npm run android:sync` — 构建前端并同步 Capacitor Android 资源。
- `npm run android:verify:compile` — 安卓仅编译验证。
- `npm run android:verify` — 构建并校验原签名 Release APK 与仪器测试 APK（不会安装到已连接手机）。

### 使用指南与现行规范

- [完整使用指南（中文）](USER_GUIDE.md) · [User guide (EN)](USER_GUIDE.en.md) · [English README](README.md) · [第三方声明](THIRD_PARTY_NOTICES.md)
- [执行计划（唯一进度索引）](docs/执行计划.md) · [产品规格](docs/产品规格.md) · [数据与兼容性规范](docs/数据与兼容性规范.md) · [UI 设计规范](docs/UI设计规范.md)
- [测试与验收规范](docs/测试与验收规范.md) · [发布规范](docs/发布规范.md) · [发布记录](docs/发布记录.md) · [架构](docs/ARCHITECTURE.md) · [DOM 契约](docs/dom-contract.md)

### 历史文档（适用范围限旧版本）

- [画像设计（W5C 之前基线）](docs/PROFILE_FOCUS_INTERACTION_PLAN.md) · [发布检查表（0.1.2–0.1.10 历史记录）](RELEASE_CHECKS.md)
- [安卓 0.1.4 实现说明](docs/android/IMPLEMENTATION.md) · [安卓验证记录](docs/android/VALIDATION.md)
- `docs/profile-ui/` 下的 7 张桌面截图（`planner-desktop.png`、`planner-dark-desktop.png`、`profile-dot-matrix-desktop.png`、`profile-dot-matrix-dark-desktop.png`、`compact-heatmap-desktop.png`、`data-guide-desktop.png`、`habit-form-desktop.png`）均为 **`v0.2.2`** 实拍（合成示例数据）。本机 `experiments/` 历史记录原样保留。
