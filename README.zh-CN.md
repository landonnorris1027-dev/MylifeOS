# MyLifeOS

[English](README.md) · **简体中文**

**从今天要做什么，到时间实际花在哪里。**

MyLifeOS 是一款面向备考、科研和长期个人项目的离线效率工具。把一件事设成习惯，它就会按规则进入当天待办。你可以为它留出时间、直接启动专注，最后在画像里回看计划时间和实际投入。Windows 与 Android 都有原生应用，也可以先在浏览器里体验。

[快速开始](#快速开始) · [专注画像](#看懂专注画像) · [同类工具对比](#和同类工具怎么选) · [完整使用指南](USER_GUIDE.md)

![MyLifeOS 规划页，左侧是待办池，右侧是有颜色区分的任务时间线](docs/profile-ui/planner-desktop.png)

*桌面规划页示例数据（截图拍摄于 `83235af` 历史基线；最新 W5C 工作台与 Plan A 比例时间轴见下方说明）。*

## 一项任务怎么走完一天

以「读论文」为例。在「习惯」里设为工作日每天 2 次、每次 30 分钟、P1 重点。到工作日打开计划页，待办池就会出现两项读论文任务。

| 你想做什么 | 在 MyLifeOS 里怎么做 |
| --- | --- |
| **给任务留时间** | 在统一的 **30 分钟网格**上把其中一项拖到 09:00，或点击卡片选时间。桌面 W5C 工作台采用 **Plan A 比例时间轴**（`60 px/h`），重叠任务自动分列排布，紧凑块仍保留开始时间与时长（如 `· 09:07 · 25m`）。旧的非整刻排期保持原时刻不移动。 |
| **有空就开始** | 直接在待办池或时间线点击「开始专注」。当天未完成的任务都可以启动计时，已有排期会保留。桌面端可在「设置 → 专注默认模式」选择**大弹窗**或**仅右侧小面板**。 |
| **实时同步倒计时** | 专注大弹窗与右侧小面板均显示实时 **`MM:SS` 倒计时**；关闭弹窗后后台继续运行并保持同步。Android 端关闭弹窗后，顶部会出现**实时倒计时胶囊条**，显示剩余 `MM:SS` 并可一键回到计时。计时或暂停中直接点击「完成」会立即结算当前会话，不留残留计时器。 |
| **记录实际投入** | 假如原定 30 分钟、实际专注 24 分钟后提前完成，画像会按实际计时记录。保存成功后，可开始休息或返回计划。 |
| **调整明天的计划** | 到「画像」查看当天的专注时段和任务笔记。遇到临时任务，可以从「新增任务」单独添加。 |

Windows 上可用 `Ctrl+1` 切到计划、`Ctrl+2` 切到画像、`Ctrl+K` 搜索任务、`Ctrl+J` 返回当前专注、`Ctrl+Z` 撤销任务操作、`N` 新增临时任务、`Escape` 关闭当前弹窗或覆盖层。还可批量改期未完成的临时任务。

## 看懂专注画像

![专注画像浅色界面，显示近 30 日的彩色方块、单日任务明细和四类投入占比](docs/profile-ui/profile-dot-matrix-desktop.png)

*图中的示例日计划 300 分钟，实际专注 210 分钟，相差 90 分钟。右侧明细列出了这 210 分钟分别花在哪些任务上。*

- **看趋势。** 每列对应一天，彩色方块按约 30 分钟一格展示实际投入，灰色方块表示计划差额。可切换近 30 日和近 60 日，也可以按年、月跳到历史时段。
- **看细节。** 指向或选中某天，就能查看任务名称、开始与结束时间、专注分钟数。时段复盘还可以查看关联会话和笔记。
- **看时间花在哪。** 规划和画像共用四种颜色。紫色是 P1 重点，蓝色是 P2 重要，橙色是 P3 常规，绿色是临时任务。投入占比按实测专注时长计算（未关联与已删任务会话同样对账计入），年度热力图用于回看更长时间的节奏。

方块是取整后的视觉摘要，明细先累加底层实测秒数再做显示取整。实际投入包含已完成和主动停止的专注，暂停与休息时间从中扣除，历史估算单独列出。

<details>
<summary>查看深色模式和年度热力图</summary>

![深色模式下的专注画像与投入占比](docs/profile-ui/profile-dot-matrix-dark-desktop.png)

![以日期为单位展示长期专注节奏的年度热力图](docs/profile-ui/compact-heatmap-desktop.png)

</details>

## 和同类工具怎么选

MyLifeOS 最适合需要**把重复任务、每天的排期和实测专注记录关联起来**的人。比如备考时，可以回看这两个月有多少时间真正花在重点科目上，也能查到某天具体是哪几段时间在读书。

| 你的需求 | 同类工具提供的做法 | MyLifeOS 的区别 |
| --- | --- | --- |
| 让长期习惯落实到每天 | Todoist 支持用自然语言设置重复日期，并在日历查看任务。[Todoist 重复日期](https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV) | 一条规则可按日期范围、星期、每日次数和单次时长生成多张任务卡，每张都可单独排期和计时。 |
| 在一个应用里计划和专注 | 滴答清单（TickTick）提供日历、习惯、任务专注和专注统计。[TickTick 官方帮助](https://help.ticktick.com/articles/7055792921664028672) | MyLifeOS 的画像把任务分类、计划差额和实测时间放进同一幅图，选中一天就能追溯到具体任务和时段。 |
| 追踪时间实际花在哪里 | Toggl Track 的日历支持查看、补录和编辑工时。[Toggl Track 日历计时](https://support.toggl.com/en-us/article/tracking-time-in-the-calendar-view-1fftm9r/) | MyLifeOS 从个人习惯和当天的任务卡出发，计时结束后把实测投入带回任务复盘，并保留计划供比较。 |

**数据由自己保管。** 日常规划、计时和查看历史可离线进行，无需先注册账号。数据保存在当前设备，通过「设置 → 数据管理」可导出包含专注会话的完整 JSON 备份（**schema v8**）。各端数据完全独立：在一端修改计划、画像、复盘、目标关联或语言设置，另一端不会自动变化。设备间通过 JSON 备份经预览与明确确认后手动迁移。Windows 与 Android 使用原生计时，支持暂停、继续和会话恢复。保存失败时，可从恢复入口重试或导出待保存修改（带 `exportKind: "fault-pending"` 标识，非普通完整备份）。

<details>
<summary>与旧版本交换备份</summary>

当前源码可导入 **v1–v8**（旧版 5／15 分钟排期偏好自动归一为 30 分钟，且不移动 `09:07` 等既有非整刻任务）。可选字段 `focusDisplayMode`（`modal`／`panel`）仅在显式设置时落盘并在 v8 保留。导出兼容备份时会**先保存完整 v8 备份**，再导出用于 Android 0.1.4 的 **v7** 或用于 Windows 0.1.3 的 **v6**。兼容备份会省略实测专注会话、排期精度、撤销保留的历史时长与 `focusDisplayMode`，并将手动任务无优先级映射为 `P3`；v6 还不携带振动偏好。导入或恢复前先结束或明确放弃未处理的会话。见[备份实现](src/services/storage/backupService.ts)与[数据与兼容性规范](docs/数据与兼容性规范.md)。

</details>

## 快速开始

| 使用方式 | 怎么启动 |
| --- | --- |
| **网页预览** | 安装 Node.js 22.12 或更新版本，在项目目录运行下面两条命令。预览使用浏览器独立存储，后台计时能力以原生端为准。 |
| **Windows x64** | 运行打包后的 NSIS 安装器 `MyLifeOS Setup <version>.exe`（当前 `codex/windows-m09`／`m11` 基线仍为 `0.1.10`，`0.2.0` 候选将在 M12 生成）。也可在安装依赖后运行 `npm run electron:build` 自行构建，输出至 `out/windows/<version>/`。 |
| **Android 7 及以上** | 按[安卓构建说明](docs/android/IMPLEMENTATION.md)准备 JDK 21、Android SDK 36 与签名环境。使用 `npm run android:verify` 及既有个人升级签名构建（切勿通过卸载旧包绕过签名不匹配）。 |

```sh
npm ci
npm start
```

保持终端运行，打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。进应用后可以在「习惯」里建第一条规则，或从「新增任务」建一项临时任务。

## 当前状态与验证

- **跨端图标与界面更新。** Windows（`assets/icon.ico`）、Web（`public/assets/icons/*`）和 Android legacy／round mipmap 均已改为圆角透明底图标，保留全出血自适应前景 `ic_launcher_foreground.png` 和 `app-maskable-512.png`。桌面采用 W5C 工作台、Plan A 比例时间轴、实时 `MM:SS` 倒计时同步与可选右侧小面板模式。
- **Windows（`0.1.10` 基线，待 M12 升至 `0.2.0`）。** 本机四项人工点验（托盘右键、可见系统通知、锁屏与休眠唤醒跨截止点）及 GitHub Actions 云端 CI（`verify`、`baseline`、`install-upgrade`）已在 `codex/windows-m09` 通过。签名策略与 `0.2.0` 候选验证归 M12 收口。见 [M09 验收单](docs/验收/M09.md)与[发布检查表](RELEASE_CHECKS.md)。
- **Android（`0.1.10` 基线，`versionCode 11`）。** API 33 模拟器已完成原签名 Release APK、`0.1.10`／`0.1.2` 覆盖升级、F5 摘要核对、锁屏／重启／拒通知与界面检查；真机升级待单独授权。M11 已重打包并快测双端共用 `MM:SS` 倒计时、顶部实时胶囊条、计时完成防僵尸计时器与新圆角图标。见 [M10 验收单](docs/验收/M10.md)与[安卓验证记录](docs/android/VALIDATION.md)。

## 开发与文档

项目使用 React、TypeScript 和 Vite。Windows 由 Electron 提供原生运行环境，Android 使用 Capacitor。

- `npm run electron:dev` 启动 Windows 开发模式。
- `npm run verify:release` 运行类型、无障碍、DOM 契约、对比度、测试、前端／主进程构建与 Electron 检查。
- `npm run android:sync` 构建前端产物并同步 Capacitor Android 资源。
- `npm run android:verify:compile` 执行安卓仅编译验证。
- `npm run android:verify` 构建并校验原签名 Release APK 与仪器测试 APK（不安装到已连接手机）。

### 现行规范与验收记录

- [执行计划（唯一进度索引）](docs/执行计划.md) · [产品规格](docs/产品规格.md) · [数据与兼容性规范](docs/数据与兼容性规范.md) · [UI 设计规范](docs/UI设计规范.md)
- [测试与验收规范](docs/测试与验收规范.md) · [发布规范](docs/发布规范.md) · [发布记录](docs/发布记录.md) · [架构](docs/ARCHITECTURE.md)
- [使用指南（中文）](USER_GUIDE.md) · [User guide (EN)](USER_GUIDE.en.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

### 历史文档（适用范围限旧版本）

- [画像设计（W5C 之前基线）](docs/PROFILE_FOCUS_INTERACTION_PLAN.md) · [发布检查表（0.1.2–0.1.10 历史记录）](RELEASE_CHECKS.md)
- [安卓 0.1.4 实现说明](docs/android/IMPLEMENTATION.md) · [安卓验证记录](docs/android/VALIDATION.md)
- `docs/profile-ui/` 下的截图拍自 `83235af`（早于 W5C Plan A 时间轴与圆角图标更新）。本机 `experiments/` 记录原样保留。
