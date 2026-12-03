# MyLifeOS

[English](README.md) | [简体中文](README.zh-CN.md)

MyLifeOS 是面向 Windows 与 Android 的离线效率应用，使用 React、TypeScript、桌面端 Electron 和安卓端 Capacitor。它整合习惯规则、每日任务、时间线排期、专注计时和画像统计。另有浏览器预览，使用独立的浏览器本地数据。

当前共享源码与最新 Windows x64 Electron 桌面构建（`out/windows/0.1.10/`）版本号均为 **0.1.10**，已集成四色任务配色体系、10 小时 / 30 分钟彩色方形点阵图及交互优化，并已通过 Windows 实包回归验证。此前的安卓个人 APK（2026-10-26）早于这批界面更新且尚未重新构建，已安装客户端不会自动更新。

## 功能

- 设置习惯的优先级、数量、时长、日期范围，以及每天、工作日或自选星期，按规则生成每日任务
- 新建临时任务不设优先级；已有及导入的临时任务统一使用翠绿色类别
- 点击或拖拽任务到时间线排期，检查时间冲突；Windows 和 Android 均使用 **30 分钟**排期网格
- 当天未完成的待办或已排期任务可直接“开始专注”，保留原排期
- 搜索任务；Windows 支持批量跨日改期未完成临时任务，本次运行内最多撤销 20 步任务操作
- 窄窗口和手机支持待办池／时间线切换
- Windows 与 Android 使用原生计时，支持暂停、继续、停止与恢复；专注／休息倒计时和累计时长以**分钟**显示，内部保留实际计时精度
- 完成记录保存成功后，再显示“开始休息／返回计划”；保存失败时保留修改供重试或导出
- 完成任务块经过 **800ms** 过渡变为高饱和类别色并使用符合 WCAG AA（`>= 4.5:1`）对比度的前景文字；完成后不能再次启动专注
- 查看实际投入、历史估算、**30 分钟彩色方形点阵图**（支持 `近 30 日` / `近 60 日` 切换与年月跳转）、悬停任务执行时段明细（`HH:MM–HH:MM`）、统一投入结构占比、任务笔记和全年专注记录
- 导出完整 **v8** 备份，导入 v1–v8；与较早的 Android 0.1.4 APK 或 Windows 0.1.3 交换时，明确选择 v7 或 v6

## 最新 Windows 界面

规划页保留桌面固定待办池与时间线布局，完整支持浅色与深色模式、圆角面板与统一字体。类别颜色采用高区分度四色方案：**P1 紫色**（`#8b46ff` / `#a97fff`）、**P2 蓝色**（`#236ef2` / `#60a0ff`）、**P3 橙色**（`#ff772e` / `#ff985e`）与 **临时任务翠绿色**（`#1fbf72` / `#45d48a`）。时长输入框可清空后重填；排期提示收拢至待办池副标题；设置弹窗左侧配备固定分区导航（默认首项为“外观”）。

Windows 和 Android 均使用 30 分钟排期网格。旧的 5／15 分钟偏好在读取或备份导入时转换为 30 分钟，不移动已有任务的排期。Ctrl+K 搜索任务，Ctrl+J 打开当前会话，非输入框且无弹窗时 Ctrl+Z 撤销任务操作。删除提示也支持十秒内撤销。

完成卡片本体不再响应点击、Enter／空格键或拖拽，不能再次专注或重新排期；笔记／复盘与删除保留独立按钮（删除按钮采用独立的圆圈减号图标）。800ms 颜色过渡支持减少动态效果设置。倒计时向上取整至分钟，直至计时器确认结束；累计时长显示已投入的整分钟。内部时间戳与实际会话记录仍保留原精度。

当前 Windows／浏览器 **专注画像**页整合为紧凑摘要栏、**年月跳转导航**、**30 分钟彩色方形点阵图**、单一**投入结构占比**卡片、**时段复盘**与**年度热力图**：

- **紧凑摘要与年月导航**：顶部 4 项精简统计行（`实际计时总投入`、`完成任务数`、`历史时长（含估算）`、`时段计划 / 实计`）配合右侧 **年份下拉 + `1月`–`12月` 月份导航条**，点击任意月份可直接跳转该月点阵、占比与复盘（当月锚定今天，往月锚定月末）。
- **专注投入方块矩阵（`30日 / 60日`，每块 30 分钟，10 小时上限）**：替代原近 20 日／周柱图与重复双环形图。支持 **近 30 日** 与 **近 60 日** 切换；每格代表 **30 分钟**，采用 **1:1 流体正方形**网格（16:10 桌面下为 `18px` 正方形，较窄窗口等比缩放不裁切），默认 **10 小时（20 行）**上限并在单日超时时自动扩展至最多 12 小时。彩色方块自底向上堆叠各类实际计时，上方灰色方块表示未完成计划；悬停、点击或使用键盘方向键可呼出浮层，按时间顺序列出当日具体任务执行时段（`HH:MM–HH:MM`）、分钟数与未完成计划差额，底部保留可展开每日明细表。
- **统一投入结构占比卡片**：合并为唯一一张 4 栏胶囊进度卡片（`P1 重点`、`P2 重要`、`P3 常规`、`临时任务`），在 `720px` 以上桌面与内置浏览器窗格中均保持单行 4 列，并支持独立的 `当日 | 近 7 日 | 近 30 日 / 近 60 日` 统计范围切换。
- 实际汇总包含完成与主动停止的专注，排除暂停和休息；历史估算单独显示。跨午夜会话归属原任务日期。偏好设置中仍保留每周目标设置。
- **时段复盘**跟随当前 `30日 / 60日` 窗口，显示任务笔记、复盘笔记和关联会话，每页 25 项任务。
- **年度热力图**采用不同层次的蓝色，桌面网格紧凑居中，方块约 16px、间距 2px；窄窗口可在图表内部横向滚动。安卓共用同一套实际计时数据与画像组件，并适配手机布局。

这些展示层调整保留原生计时接口与备份 schema；如需更新本机独立桌面端，运行 `npm run electron:build` 后启动新构建产物或覆盖安装即可。

## 界面预览

以下截图均采集自当前最新生产构建（`1440px` 桌面视口配合示例规划与专注数据）。2026-10 早期设计审计档案与[2026-10-08 规划页旧版截图](docs/manual-task-priority/planner.png)仍保留在 `docs/` 中作为历史参考。

### 规划页：固定待办池与四色优先级卡片

![新版桌面规划页：固定待办池与四色高区分度任务卡片](docs/profile-ui/planner-desktop.png)

### 专注画像（浅色）：10 小时方形点阵、年月跳转与统一投入结构占比

![新版桌面画像浅色模式：年月跳转导航、10h/18px 方形 30 分钟彩色点阵、时段明细浮层与单行投入结构占比](docs/profile-ui/profile-dot-matrix-desktop.png)

### 专注画像（深色）：点阵图与投入结构占比

![新版桌面画像深色模式：高对比四色点阵与单行投入结构占比](docs/profile-ui/profile-dot-matrix-dark-desktop.png)

### 年度专注记录

![紧凑居中的蓝色年度专注热力图](docs/profile-ui/compact-heatmap-desktop.png)

## 技术栈

- React 18
- TypeScript
- Vite 与 Vitest
- Electron
- Android 使用 Capacitor 8
- Electron `userData` 中的本地文件存储
- Android 应用私有原子 JSON 快照及独立的上一份有效副本
- 非 Electron 浏览器运行时的本地存储

## 日常流程

1. 在习惯配置中创建或修改规则。
2. 打开某天，应用按当前规则核对任务。
3. 将待办池任务安排到时间线。
4. 在当天未完成的待办或时间线任务上选择“开始专注”。
5. 等待完成记录保存，再选择“开始休息”或“返回计划”；保存失败时保留任务与恢复入口。
6. 查看统计，在“设置 → 数据管理”备份数据。

完整操作见[中文使用指南](USER_GUIDE.md)或 [English user guide](USER_GUIDE.en.md)。

## 主要目录

- [src/App.tsx](src/App.tsx)：顶层布局与页面组合
- [src/hooks/useAppController.ts](src/hooks/useAppController.ts)：统一应用状态与操作
- [src/components](src/components)：界面组件
- [src/services/storage.ts](src/services/storage.ts)：存储入口与统计辅助
- [src/services/storage](src/services/storage)：数据仓库、任务生成、备份导入导出
- [src/services/electronIPC.ts](src/services/electronIPC.ts)：渲染进程 Electron 接口
- [src/services/platform.ts](src/services/platform.ts)：平台选择
- [src/services/nativeRuntime.ts](src/services/nativeRuntime.ts)：安卓快照队列、保存状态、恢复与计时操作
- [android/app/src/main/java/com/mylifeos/app](android/app/src/main/java/com/mylifeos/app)：安卓存储、提醒与后台完成
- [src/services/scheduling.ts](src/services/scheduling.ts)：时间槽与冲突判断
- [src/main/electron.ts](src/main/electron.ts)：主进程、IPC、计时、存储、托盘与窗口生命周期
- [src/main/preload.ts](src/main/preload.ts)：渲染进程白名单接口

## 开发与启动

使用 Node.js 22.12.0 或更新版本。Windows x64 发布构建使用 Electron 44.4.2 和 electron-builder 26.16.1。

安装依赖：

```bash
npm ci
```

启动网页预览：

```bash
npm start
```

保持进程运行，打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。不要双击 `index.html`：Vite 通过开发服务器解析源码入口。网页数据与 Windows、安卓数据分开；网页计时不具备原生后台保障。

启动网页与 Electron 开发模式：

```bash
npm run electron:dev
```

从生产网页构建启动桌面应用：

```bash
npm run build
npm run prod
```

Windows 启动脚本与快捷方式见使用指南。启动器同时核对前端和主进程构建的源码指纹与提交；构建缺失或过期时，会同时重新构建两者。

运行质量检查：

```bash
npm run verify:release
```

构建 Windows 桌面安装包：

```bash
npm run electron:build
```

Windows 候选包输出到 `out/windows/<版本>/`，不会更新现有程序和快捷方式。打包会执行安装包启动与功能回归；覆盖范围及网络镜像配置见发布检查表。

## 发布检查

见 [RELEASE_CHECKS.md](RELEASE_CHECKS.md)。如需验证共享代码与 Android 编译，而不签名个人发布包或安装到设备，准备 JDK 21 和 Android SDK 后执行：

```bash
npm run android:verify:compile
```

最新共享源码与 Windows 验证（2026-12-03，代码提交 `0b11810`）：`npm run verify:release` 与 `npm run electron:build` 全部通过，包含 **54 个文件／353 项测试**、前端与 Electron 类型检查、a11y lint、DOM 契约校验（`96` 条选择器 / `22` 个测试文件）、主题对比度校验、生产构建以及 Windows 实包启动冒烟和回归验证（`smoke-packaged.js` 与 `regression-packaged.js`，覆盖 `30日 / 60日` 点阵切换与画像复盘）；对应安卓 APK 重打包仍待后续构建。

较早共享源码验证（2026-10-27，应用源码提交 `037ace2`）：`npm run verify:release` 通过 **45 个文件／304 项测试**。

较早的安卓发布验证（2026-10-26，0.1.10）：**45 个文件／299 项共享测试**、前端与 Electron 类型检查、生产构建、Capacitor 同步、**25 项原生 JVM 测试**、Release Lint（**0 错误、32 警告**）、签名发布 APK 和仪器测试 APK 编译均通过。证书与 0.1.9 APK 一致。浏览器使用模拟安卓桥，在 360、412、480 CSS 像素宽度下完成交互与布局检查。本版尚未在手机或模拟器执行仪器测试及实际覆盖升级验证。

较早源码验证（2026-10-11）：

- Windows UI 改进通过 [PR #5](https://github.com/landonnorris1027-dev/MylifeOS/pull/5) 合并至 main，合并提交为 `3dee7d3`；对应的 [main Windows candidate 检查](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/38121511322)已通过。
- 集成提交 `43948b3`（与 `3dee7d3` 的应用源码树相同）通过 Android 仅编译验证：**40 个文件／273 项共享测试**、前端与 Electron 类型检查、生产构建、Capacitor 同步、**13 项原生 JVM 测试**、Debug Lint，以及调试 APK 和仪器测试 APK 编译。
- 仪器测试仅编译、未执行。手机验收与新版个人 APK 发布仍待完成；源码验证不会更新已安装的 Windows 或 Android 应用。

以上结果对应这些提交；后续检出应查看其对应的 Actions 与验证元数据。较早个人 APK 的验证记录在下节单独列出。

## 安卓个人 APK

安卓要求 **Android 7 或以上**（最低 SDK 24，目标 SDK 36）。本机的 `out/android/MyLifeOS-0.1.10-personal.apk` 是 2026-10-26 的构建，早于上述最新源码改动；如需在手机使用这些改动，应先重新构建 APK。覆盖升级前请备份旧应用，并使用相同签名身份；实际安装升级的数据保留仍待设备验证。

Windows 源码、安卓与网页通过平台适配层共用业务代码。当前源码默认导出 v8，包含专注会话与排期精度。较早的个人 Android 0.1.4 APK 使用 v7，与该构建交换时应明确导出 v7。在安卓“设置 → 数据管理”选择**导出桌面 0.1.3 兼容备份（v6）**，与桌面 0.1.3 交换文件；v6 不携带振动。兼容导出不包含实际专注会话记录和排期精度，临时任务会以 P3 表示以供旧客户端读取；请同时保留完整 v8 备份。**分享完整备份**不代表备份文件已保存。导入或恢复前，必须结束或明确放弃活动、暂停或待处理的专注会话；导入／恢复也会创建操作前备份。

准备 Node.js 22.12+、JDK 21、SDK/Build Tools 36 和保留的个人签名密钥后构建：

```bash
npm run android:verify
```

按[安卓实现说明](docs/android/IMPLEMENTATION.md)设置 `JAVA_HOME`、`ANDROID_HOME`，必要时设置 `MYLIFEOS_KEYSTORE`。入口检查类型、共享测试、生产构建、原生 JVM 测试、Lint、APK 签名和清单，并编译仪器测试；不会安装到手机。

产物为 `out/android/MyLifeOS-0.1.10-personal.apk` 和 `out/android/verification.json`。APK 沿用旧证书身份，关闭调试；元数据记录源码提交、版本、证书、SHA-256 和检查结果。生成的 APK 与私有密钥不提交到 Git。

`b2164cb` 构建通过 **143 项共享测试、10 项原生 JVM 测试**；Release Lint 为 **0 错误、19 警告**。仪器测试已编译、未执行。Android 7/13/16、实际覆盖升级、锁屏/重启/省电行为和完整手机操作仍待验收，见[验证与设备验收](docs/android/VALIDATION.md)。这些结果对应该构建，不代表后续检出均已验证。

## 更多文档

时长选择器和删除按钮改编自 Swami Malode 的 [Rare UI](https://rareui.com)，许可及源码出处见[第三方声明](THIRD_PARTY_NOTICES.md)。

- [English user guide](USER_GUIDE.en.md)
- [中文使用指南](USER_GUIDE.md)
- [架构](docs/ARCHITECTURE.md)
- [数据流](docs/DATA_FLOW.md)
- [依赖升级研究](docs/DEPENDENCY_UPGRADE_RESEARCH.md)
- [Windows 实施与验收](docs/WINDOWS_IMPROVEMENTS.md)
- [分钟显示与旧排期兼容](docs/MINUTE_DISPLAY.md)
- [临时任务优先级兼容](docs/MANUAL_TASK_PRIORITY.md)
- [任务完成动效与交互证据](docs/TASK_COMPLETION_MOTION.md)
- [画像图表设计与验证证据](docs/PROFILE_UI.md)
- [画像专注点阵与交互规划](docs/PROFILE_FOCUS_INTERACTION_PLAN.md)

实施记录包含历史阶段的结果；当前行为与源码验证以上文为准。
