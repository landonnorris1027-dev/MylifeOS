# Phase C · 0.2.0 个人未签名候选集成验收

当前状态见文末第二轮记录。真机挂起，未进入 D、E。

## 首轮记录（历史）

2026-12-25 · phase-c-020 · 主代理 GPT-6.3 Astra · **REQUEST_CHANGES，双端真机 BLOCKED**。停在候选阶段。[计划](执行计划.md) · [规范](发布规范.md) · [M12](验收/M12.md)

本次只验证冻结包，不合并、不发布、不升级个人设备。以下路径相对本机 `out/phase-c-020/`。原候选的完整摘要与签名见本页和 [M12 发布记录](发布记录.md)。执行前加载 `. .\out\tools\env.ps1 -MountM -CheckAndroid`。运行时间约 20:58 起（上海），模拟器为 UTC。保存的 .exit、原始日志和脚本见同名文件，snapshot.json 汇总输入、证据摘要和退出码。未保存每次临时脚本调试的完整计时。

## C1 · 冻结

- 两端产品源码 `5ec08f9c3160ab80437652c61cf91ff3283e1092`，本地分支 codex/windows-m12，验收文档 HEAD `568611fd3b9160a6aff583db666722de670d0c8c`。原工作区计划、M09 和 experiments 不参与构建。唯一新增测试输入为 VerifyUpgradeTest.java，修正目标断言，未编入正式包。冻结指纹输入中无未跟踪文件。
- M01–07 沿用对应模块批准记录，C2/C5 补回归。M08 因新界面颜色问题重开。M09 旧版人工记录、M10 旧模拟器记录不能替代本轮真机。M11 往返复验见 C5。M12 只批准候选工程。当前不能进入 D。
- Windows x64 10.0.26300，i9-12900HX，16 GB，Node 22.12.0、npm 10.9.0、Electron 44.4.2，JDK 21、Gradle 8.14.3、SDK 36、schema 8。两端标识 com.mylifeos.app。锁文件 SHA-256 `7b5afffdf6b34f02ecf640780f0f595fde08e6c6b69d3fe3e71abf1ed91846f7`。
- 本机 MyLifeOS Setup 0.2.0.exe 为 121289291 B，SHA-256 `70895cdfa40da2afe817138b0a25d8a8fd314f3a3c581f557a2fef4b05eabf99`，按用户决定未签名，可能触发 SmartScreen。MyLifeOS-0.2.0-personal.apk 为 4191648 B，SHA-256 `56afd6454ea9f696de92fac52c51cb19d6f628367b8ad82a9ad5f01520680eaf`。未替换两份候选。

## C2 · 共享层与依赖

- npm ls --all 退出 0，CI 已用 npm ci。verify:release 退出 0，Vitest 65.55 秒，67 文件 530 项通过，含类型、静态无障碍、DOM、静态颜色和构建。F0 首启及 F2 备份恢复、F3 计时与写入失败见 release.log、两份 visible 日志和 p0.log，F1/F4 见下。复跑生成的临时 build 来自文档 HEAD，不作为交付包。既有 Vite 大块提示保留。
- npm audit --omit=dev 为 0，完整 audit 退出 1，38 个受影响依赖条目（19 中、16 高、3 严重）。严重项为 cross-spawn、shell-quote、Vite。Electron 虽在 devDependencies 中，运行时随桌面程序交付，44.4.2 命中[证书处置公告](https://github.com/advisories/GHSA-jr5w-w6x2-84p9)等，不能由生产依赖审计排除。见 prod.json、audit.json。发布工程负责人需评估公告适用性，单独验证定向升级，重建后重新冻结。未自动升级依赖。
- 锁文件 86 个非开发依赖条目均声明许可证。检查 Electron、Chromium 声明和 Rare UI 仓库声明，分发时仍要核验随包声明、署名。主进程检查发送窗口和来源、通道与参数，诊断文件限固定字段和长度。备份 JSON 含明文业务数据，按敏感文件保存；导入错误使用 console.error，异常内容仍需避免随调试日志外发。仅用合成数据，不构成全面安全审计。

## C3 · Windows

[CI 51776608456](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/51776608456) 三作业全绿，两个归档均已下载，比对 GitHub ZIP 摘要及包内 verification.json 的 EXE 大小和 SHA-256，见 artifacts.json、identity.json 和 ../m12-run/ci-install.txt。云端 NSIS 干净安装、0.1.10 覆盖、退出重启、回退卸载通过。云端 EXE 为 121289258 B，摘要 `1ea93db48101af34bf826fcd1ecdd6635d41db994e713878e2ca867d79d2f9ee`。

对比两个安装器内的程序载荷，app.asar 解包仅两份 build-info.json 不同。将文本输入按 CRLF 计算可复现 CI 指纹。MyLifeOS.exe 差异仅为内嵌的各自 ASAR 头摘要。安装器自身仍有差异，不能据此认定本机 EXE 已通过安装链路。未在日常电脑安装。

Windows F5 仅引用 M12 同一 8dc4c569… 载荷的隔离配置四份导出与旧快照恢复（out/m12-run/exchange155644），Phase C 未在本机重做 NSIS 安装升级。CI 使用独立安装器及 4 键、暂停计时器样本。

直接测试两份 NSIS 提取的程序。verify:p0-native 退出 0。两次 verify:packaged 冒烟通过，隐藏窗口均在 regression-packaged.js:197 等待窄屏切换超时，退出 1。保留全部功能断言，改用可见隔离窗口并关闭后台节流后两份各 20 条 PASS，退出 0，见 local-regression.log、ci-regression.log、local-visible.log 和 ci-visible.log。未确定超时根因。Windows 负责人仍须对最终选定 EXE 核验安装链路、托盘、可见通知、锁屏及休眠恢复。

## C4 · Android

为避免 android:verify 覆盖冻结 APK，分步检查既有同步资源、执行 Gradle testDebugUnitTest、lintRelease、assembleRelease、assembleDebugAndroidTest、apksigner 与 aapt，退出 0。Gradle 复建 APK 与原包字节摘要相同。JVM 31/31（Gradle 缓存命中），Lint 0 错误 17 警告，SDK 工具与 Gradle 弃用提示见 gradle.log。versionCode 12，原证书 SHA-256 `281b25848eaa36031a406022f3f76fa998ef57761d0832c0fe5d62afa8e69b88`。

- API 33 x86_64 模板副本 emulator-5584。旧基线从本地归档只读加载。0.1.2 → 0.2.0 初次因测试硬编码 0.1.10 失败（upgrade.log）。更新测试 APK（SHA-256 6f7b261832f1bbf5a8579827bbce085cc33198f76385c8145e67e5ec404ac62b），检查 0.2.0 与 12，重新从原版升级，历史任务及暂停计时器通过。随后独立从 0.1.10 UI 导入 F1 再原地覆盖。前后 UID、首次安装时间不变，10 键摘要均为 `6f2b5cd1d20ec80d04e3baed3012c0cf67998e2564e58b203cec313a0160eefb`，含二次冷启动。测试包名、原生存储、专注共 17/17，另有历史迁移 2、导入导出 2，见 upgrade2.log，退出 0。启动提示中的 5582 来自复用工具固定文字，实际 adb -s 参数为 5584。
- 第一次锁屏进程仍在，复跑 PID 4775 退后台后消失，keyguard 显示锁定，20 秒一次完成。拒绝通知时无活动通知，20 秒一次完成。首次立即重启后权限为关闭，75 秒仅写入一次，无通知。复跑等待权限持久化 15 秒，重启前后均 granted=true，75 秒只记录一次，通知 1212544933 对应 silent-no-vibrate。复跑锁屏 20 秒同样只有一次记录和 silent-vibrate 通知。见 repeat/、lock2.log、reboot2.log。未证明准点送达。已关闭并删除本轮模拟器副本。模拟器无法确认物理振动、厂商省电或真机恢复行为，需设备负责人另行安排测试机。

## C5 · 联合检查

- APK 与本机 ASAR 共享的 15 个前端文件逐字节一致，另有构建时间不同的元数据。Windows 用所提取的 app.asar 和隔离配置，文件对话框由测试替代。Android 使用原签名候选。A 为 Windows → Android → Windows（panel），B 为 Android → Windows → Android（未设字段）。两组三跳归一化摘要各自一致，计划、实测、历史分别 5400、1200、1800 秒。见 seed.log、cross.log、roundtrip.json。归一化排除运行日自动生成任务。重复导入更新恢复点，B 起点因旧样本没有当日任务而重新生成 3 个 ID；未声称原文件字节相同。
- F4 种子 20261223、1827 天、10000 项，bench.json 实包预热 3 次、采样 30 次，切日、画像、搜索 P95 为 78.2、46.9、96.8 ms，50 次切换首尾监听器、节点和堆计数差为 0。ops-first.json 初测 500 项改期仅 5 次，已按预热 3 次、正式 30 次补跑，ops.json 的 500 项持久化 P95 为 115.53 ms。旧版测试定位日期输入失败、隐藏窗口双帧超时后改用日期箭头、当前画像选择器与可见窗口，环境不同，不做跨版本提速断言。
- 从本机 ASAR 提取前端，旧 M08 设置选择器失效后适配当前导航。ui2/report.json 覆盖 320、390、768、1440 宽度，中英、明暗、规划/画像/设置/专注共 64 组，未发现横向溢出、裁切或无名称控件。16 组有文字告警。规划页主要为默认透明的悬浮时间槽，另有 10:00 与 PM 告警待复核。浅色专注页以同位置有字/隐藏字形两帧估算插图背景，390 宽“专注进行中”最低约 3.09∶1，“提前完成”约 3.06∶1，未达普通字 4.5∶1。见 pixels、contrast.py。DeepSeek V4.1 Flash Max 在隔离页面注入 proposal.css，四宽中文抽测改善，仅为提案。详见 [M08 复验项](验收/M08.md)。M08 负责人需复核交互态和双语，产品修复后重建两端重验。

## C6 · 独立结论

2026-12-25 GPT-6.3 Astra 独立复核结果为 **REQUEST_CHANGES，发布 BLOCKED**。复核 320 项输入、安装包和 CI 归档，复算双向摘要与浅色对比度。保留 M08、依赖处置、Windows 安装器与隐藏窗口验证、两端真机四组待办。独立复核发现初版 snapshot.json 误含自己的旧摘要，且文档在复核中更新。21:19 后完成文档同步，重新生成清单，按规范化路径排除自身，另存 snapshot.sha256，主代理逐项重算。上述记录修正未改变产品验收结论。未模拟物理断电或系统磁盘耗尽。真机缺失与候选缺陷分开记录，两者都未解除前不得进入发布。

## 第二轮 · phase-c-r2

本轮记录以本机 `out/phase-c-r2/` 为相对路径。首轮为历史，原安装包保存在 frozen/。用户指定保留浅色专注页设计，已知对比度偏差见 [M08](验收/M08.md)，不宣称达标。双端真机暂挂。Windows 继续未签名，仅供个人测试，系统可能显示 SmartScreen 提示。未在个人系统执行安装、升级或回退。

### C1–C2 · 重建与共享层

- 源码 `648a7d8f04c9b3e3cb502816e4e9e66bc4afab54`，版本 0.2.0。前一提交 e6f701e 更新依赖和升级测试，后一提交补充恢复后的界面等待和快速输入校验。测试和构建前加载仓库环境脚本并检查 Android。文档及 experiments 未计入 Windows 指纹，identity.json 核对构建输入均已跟踪。
- Electron 44.4.2 → 44.13.3，Vite 8.3.2 → 8.4.6，jsdom 26.1.0 → 28.1.0，Capacitor CLI 8.5.1 → 8.7.2。同步定向更新锁文件及部分构建链传递依赖约束。完整 npm audit 从 38 项降至 0，生产依赖审计 0，npm ls 通过，CI 全新 npm ci 通过。见 before.json、final-audit.json、prod.json、ls2.json。保留 Node 22.12.0，eslint-visitor-keys 的引擎版本警告仍需跟踪。审计仅覆盖当次已知公告。
- win.log 包含 verify:release，67 文件、530 项通过，DOM 契约 166 条无漂移。p0.log 的原生关闭和持久化检查通过。首次 M 盘根路径运行 Android 验证时 Vitest 将路径解析为 M:/M:，android.log 失败，此次随后产生的 sign.log、badging.log 仅涉及旧包，均不作验收依据。

### C3 · Windows

- [Actions 51794167608](https://github.com/landonnorris1027-dev/MylifeOS/actions/runs/51794167608) 三作业通过。选用云端实际安装过的 NSIS。已复算两个 ZIP 的 GitHub 摘要、EXE 大小和 SHA-256，以及解包后的 ASAR。安装日志和候选的 ASAR 均为 `a3216e8b606bbaf9cd89766f04fd6e2334344ee133556083afe9344a2c5241d4`。干净安装、0.1.10 覆盖升级、重启、回退、卸载与快捷方式移除通过，保留四键及暂停计时器样本。见 ci.json、install-proof.txt、artifacts.json、identity.json。本机自建安装器仅供对照，ASAR 解包仅两处 build-info.json 不同，按 CRLF 复算可重现 CI 指纹。
- 另以隔离数据目录加载候选 ASAR，升级、重启及旧版回退的 F5 摘要均为 `f85b8cdc69f6cc8b69558dbbe25c4aae82a50ae813c7074fea3973592d685dee`（f5.log）。此项使用本机 Electron 和测试文件对话框，与 CI 安装链分开计。
- DeepSeek V4.1 Flash Max 实施和自测，主代理收口。仅回归进程关闭后台节流，保持 windowsHide，检查媒体查询、实际面板、恢复后的工作区和输入值；不重试提交操作。调试期间旧版曾出现沙箱启动错误，过渡版也曾在等待恢复界面时超时，保留日志。未过滤渲染错误，未修改产品 UI 或存储逻辑。windowsHide 本身不能证明窗口全程不可见。

### C4 · Android

- 原项目路径重跑 android:verify，见 android2.log、sign2.log、badging2.log 和 out/android/verification.json。Gradle 单测、lintRelease、正式 APK 和仪器测试 APK 构建通过。锁文件 SHA-256 为 `86634a4866d342005e306437549b57164f82713f94c1fba2db9c9c51eea35028`。构建时 sourceDirty 为 true，保留了本地文档等改动；同步产生的两个 Gradle 文件仅换行变化，已还原。
- com.mylifeos.app 0.2.0，versionCode 12，minSdk 24，targetSdk 36，debuggable=false。apksigner v2 通过，仍用个人 Android Debug 证书，SHA-256 为 `281b25848eaa36031a406022f3f76fa998ef57761d0832c0fe5d62afa8e69b88`，与 0.1.10 一致。非商店发布密钥。
- API 33 模板副本 emulator-5584。upgrade.log 中 0.1.2 旧数据迁移通过；0.1.10 → 0.2.0 覆盖保留 UID 和首次安装时间。升级前、升级后、重启后 10 项 entries 归一化摘要均为 `7ee7bbf321be0858502b72f2b4d85e890ab131093210658e788b6d29c3b3c882`，外层 revision 从 8 递增到 10。原生快照、计时存储等仪器测试通过。
- 模拟器进程退出后锁屏与拒绝通知均各完成一次 20 秒计时；锁屏显示系统通知记录，拒绝权限无活动通知。重启前后权限均为 granted，75 秒完成一次，使用 silent-no-vibrate 通道。见 lock.log、reboot.log、repeat/、check.py。未证明物理振动或准点送达。已关闭并删除本轮副本，保留模板。

### C5 · 跨端与性能

- freeze.py 核对云端安装器内程序与 APK 的 15 个共享前端文件逐字节相同（构建元数据除外）。候选摘要、大小、路径和版本见 [发布记录](发布记录.md) 第二轮及 candidate.json。new-ci-regression.log 为从云端安装器提取后在本机运行的 verify:packaged，冒烟及所有功能断言通过。
- 双向各三份导出，seed.log、cross.log、roundtrip.json 六份均为计划 5400 秒、实测 1200 秒、历史 1800 秒，A 路保留 panel，B 路未新增 focusDisplayMode。沿用首轮排除当日自动生成任务的归一化规则；重复导入更新恢复点，B 起点当日任务重建。64 组界面结果（ui/report.json 的 matrix）与首轮 ui2 完全一致，保留首轮文本告警与人工判断，未注入提案样式。
- F4 同一万项样本，500 项改期含持久化 30 次采样。首轮 115.53 ms，本轮与其他回归并行时 P95 为 182.70 ms，减少并行负载后复测 115.92 ms（ops.json、ops2.json），均低于 2 秒预算。不将差异归因为产品优化。
- 普通切日（12 月 19、20 日，每日 5 项）P95 28.7 ms。极端 100 ↔ 500 项切日三轮 P95 分别 156.5、155.5、163.2 ms，高于首轮 78.2 ms。同机同脚本复跑首轮云端包为 163.5 ms。画像三轮为 55.8、53.4、54.4 ms，搜索 82.4、81.3、95.8 ms。50 次切页监听器、节点与回收后堆计数首尾差值为 0。三次预热、30 次正式采样，详见 normal.json、bench*.json 和 old.json。100 ms 预算用于普通交互；极端切换保留为性能跟踪项，不宣称提速。

### C6 · 第二轮独立复核

2026-12-25 22:01（上海）记录 GPT-6.3 Astra 独立复核结论。源码 648a7d8 本轮可执行范围 **APPROVE**，整体发布 **BLOCKED**。复核覆盖双端候选身份、依赖审计、安装和回退、模拟器升级与计时恢复、六份跨端导出和性能对照。958 项证据复算无差异，清单排除自身。回写结论后重新生成并复核 snapshot.json 和 snapshot.sha256。清单中的执行计划按本机工作区计算，含未纳入提交的原有 M08 哈希改动。

Windows 托盘、可见系统通知、锁屏、休眠唤醒和 Android 实机升级、省电、重启、通知与振动均挂起，模拟器与 CI 数据不替代真机。未模拟物理断电、系统磁盘耗尽。未合并、未打标签、未发布。
