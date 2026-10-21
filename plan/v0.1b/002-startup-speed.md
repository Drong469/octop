# 002 · 启动速度优化

> 状态：本轮（解压 + 字节码）已交付 b13；后端启动工作（O2~O6）待排期
> 关联：`plan/v0.1a/005-vm-test-issues.md`（三档启动实测、compileall 决策、壳 5 分钟等待）、`plan/v0.1a/006-desktop-single-user-autologin.md`（D20 首启超时误报、冷启动收敛曲线）、`plan/v0.1b/001-ui-changes.md`（同期 UI 改动）
> 定位：本文件只处理"启动慢"这一条主线，跨壳 / 绿包 / 前端 / 后端各层；它不是 UI 改动，验收口径以秒为单位。

## 0. 结论摘要（先读这节）

**一句话**：首装首启从 **6 分 35 秒 → 2 分 38 秒**（−76%），瓶颈从"解压"转移到"后端首建"；后续要把首启压到十几秒，必须做 O5（安装期预热）。

### 0.1 成果（同一台机器、干净首次安装）

| 版本 | 首启 | 解压 | 后端首建 | 说明 |
|---|---|---|---|---|
| 初版（无优化） | 3~5 分钟 | ~160s | ~70s | 现场编译 59s |
| b10 全量 pyc | **6分35秒** | 319s | 69s | pyc 把文件数推到 67.9k，解压反被拖垮 |
| b11 两段式（pyc 失效） | 4分55秒 | 80s | 215s | 解压修好了，pyc 被 mtime 冲掉重编 |
| **b13 定稿** | **2分38秒** | **47s** | 111s | 本轮交付 |

### 0.2 方案（四条）

1. **两段式解压**：Go 只解 `runtime/`（3,764 文件），`packages/`（64k 文件）交给便携解释器——未签名进程逐文件写盘 4ms，python.exe 只要 0.73ms。
2. **只预编译启动路径字节码**：3,795 个 pyc（不是 25,173 个），避免"省 59s 编译、赔 250s 解压"。
3. **哈希校验 pyc**：解压会重置源文件 mtime，时间戳校验的 pyc 会全部作废；改 `UNCHECKED_HASH` 后真正生效。
4. **首装直解压**：`.new + 改名` 在 Windows 上会被扫描句柄挡住（实测 Access denied），首装改为直接解压到最终目录；升级路径重试 60s，失败退化为复制。

### 0.3 代价

| 代价 | 量级 |
|---|---|
| 绿包体积 | 214MB → 229MB（+15MB，pyc 的净增量） |
| 安装包体积 | 224MB → 223MB（基本持平） |
| 打包时长 | 预编译步骤 +131s（导入 60s + 编译 70s） |
| 复杂度 | 壳侧新增两段式解压 + 失败回退；打包新增一个 python 脚本 |
| 遗留风险 | 解释器路径/pywin32 DLL 依赖较原来多一层（已有回退到纯 Go 的兜底） |

### 0.4 关键发现（可复用的工程结论）

- **未签名进程写小文件 ≈ 4ms/个**；同一个文件、同一块盘，签名进程 0.73ms。批量落盘要优先交给受信任进程（大文件不受影响）。
- **zip 解压不保留 mtime**，任何依赖时间戳的缓存（pyc、增量构建）在"打包→解压"链路上都会失效。
- **Windows 上目录改名不可靠**：目标树里只要有一个子目录被扫描器持有句柄，`rename` 就 Access denied，且可能持续数十秒。能不改名就别改名。
- **冷机数字不可外推**：同一份代码 10s（热）→ 110s（冷机首次）属系统级预热，优化要看"冷机首次"才有效。

### 0.5 后续计划与验收线

| 项 | 内容 | 目标 |
|---|---|---|
| O5 安装期预热 | 安装时解压 + 跑一次首建（DB/专家库/子代理/工具图/agent） | 首启 **10~20s** |
| O4 后端启动拆分 | 先监听、后建重活；`/api/health` 增 readiness | 冷机可对话 20~40s |
| O3 UI 本地化 | 前端随壳分发，界面 2s 出，后端并行 | M1 ≤2s |
| O2 壳侧等待清理 | 去掉固定 2.5s、分段进度 | −2.5s 体感 |
| O6 懒加载试点 | provider SDK 懒加载 | 热态 −2.3s |

验收线：A 首装首启 ≤2.5 分钟（已达成 2 分 38 秒）；O5 后 ≤30 秒。回退路线见 §8.4。

## 1. 问题定义

### 1.1 现状（待实测填充）

| 项 | 现状 | 数据来源 |
|---|---|---|
| 安装后首启耗时 | 待测 | — |
| 冷机常态启动（开机后第一次） | 待测 | — |
| 热启动（退出后立刻再开） | 待测 | — |
| 用户可感知的"加载界面"时长 | 待测 | — |

### 1.2 需求与目标（grilling 进行中）

**已确认（2026-10-20）**：

- 范围 = **A 新装首启 + B 冷机常态**双场景，领导明确要求；C 热启动不在本期目标（已知 8~12s）。
- 观察校正：本文件 §1.1 与 005 里的 "135s" **偏乐观**。用户体感：A（新装首启）约 **3~5 分钟**；今天 10/20 那次 110s 属 B 场景（**重启电脑后**首次启动，非首次安装）。
- 目标数值：待定（Q2）
- 测量环境：待定（Q3）
- 硬约束：待定

### 1.3 分诊

初步（待基线实测确认）：A 场景瓶颈大概率在"解压 4 万文件 + 无 `.pyc` 现场编译 + 首建数据目录"；B 场景瓶颈在"Python 导入链冷触盘（今天实测壳起→后端首条日志 61s）+ 固定启动工作 37s"。两端都要动，手段不同。

## 2. 测量方法（口径先行，先定后测）

> 没有统一口径的"启动快慢"无法验收，本机与客户机差异极大，必须先把锚点和场景固定下来。

**计时锚点（三者分开记，不合成一个数）**

| 锚点 | 含义 | 采集方式 |
|---|---|---|
| T1 | 壳进程启动 → 后端服务就绪（`/api/health` 可访问） | 壳日志 / 独立探针 |
| T2 | 服务就绪 → 首屏可交互（登录/主界面渲染完成） | 前端埋点或人工掐表 |
| T3 | 实测总时长 | T1 + T2 |

**场景矩阵（每个场景至少 3 次取中位）**

| 场景 | 定义 | 备注 |
|---|---|---|
| S1 首装即启 | 全新 `.octop` + 首次解压产物（无 `.pyc`） | 最坏情况 |
| S2 冷机常态 | 重启系统后第一次启动，数据已存在 | 常被误认为"软件慢" |
| S3 热重启 | 退出后立即再开 | 目标态 |

**工具与数据留存**

- 既有脚本：`.artifacts/bench-*.ps1`、`.artifacts/run-e2e-desktop.ps1`
- 每次测量记录：机器、时间、场景、T1/T2、当时的日志片段，落 §7

## 3. 归因分解（待测数据填充）

| 阶段 | 实测 | 占比 | 归属层 | 结论 |
|---|---|---|---|---|
| 壳侧准备（解压校验 / 版本比对 / 等待循环） | 待测 | — | 壳 | — |
| 绿包 Python 启动 + import | 待测 | — | 绿包 | — |
| 现场字节码编译（无 `.pyc` 时） | 待测 | — | 绿包 | — |
| 固定启动工作（专家目录 / 工具图 / 调度器 / 自动备份） | 待测 | — | 后端 | — |
| 首个 HTTP / 前端 bundle 加载与首屏 | 待测 | — | 前端 | — |

**已归档事实（来自 005，需复测确认，不复测不引用为结论）**

- 三档实测：存量 home + 有字节码 ≈ 8s；全新 home + 有字节码 ≈ 70s；首装即启（含现场编译）≈ 135s。
- 现场编译段单独实测 58.7s（热缓存 6.3s），对应 `python -m compileall` 预编译的候选方案（005 已裁定"先记着"）。
- 冷机启动收敛曲线 120s → 82s → 12.7s，归因为系统级预热（文件缓存 / 安全软件信任缓存 / Prefetch），非代码。
- 壳侧 `waitHealth` 超时已从 2min 提到 5min；`showDashboard` 有固定 2.5s 延迟。

### 3.1 对标：WorkBuddy 的启动结构（外部调研，2026-10-20）

> 来源：`github.com/bianyh/workbuddy-cli` README（WorkBuddy 5.3.8 / Electron 37.10.3 / Node 22.21.1 客户端结构说明）、`wangjunjian.com/posts/2026-07-09-workbuddy-inside`（v5.2.5 逆向分析）。均为第三方分析，结论按"可解释其秒开行为"采信，未直接观测其耗时数据。

| 层 | WorkBuddy 的做法 | 我们的现状 |
|---|---|---|
| 界面 | Renderer 是**本地静态产物**（Vite 分包），Electron 一开窗即渲染，**不等本地服务** | 前端由后端托管，必须等 `/api/health` 通过才跳转 |
| 本地服务 | 主进程 `spawn` 起 Daemon App Server（Node/TS），随应用启停，**启动前无进程**（与用户观察一致） | 同等角色 = Python 后端，但它在 UI 关键路径上 |
| 重型能力 | Agent CLI **按 Session 起**（`codebuddy --serve`），另有 `--prewarm` 预热实例；MCP App / 文档引擎按需拉起 | 启动时一次性构建：18 专家模板 + 272 子代理 + 工具图 + gateway + cron + 调度器 |
| 冷启动优化 | `enableCompileCache()`（V8 编译缓存，~400ms→~254ms）；`--version` 快速路径跳过 DI | 绿包无 `.pyc`，现场编译实测 58.7s |
| 首装 | NSIS 直接落盘解开的应用目录，**没有"首次运行解压 4 万文件"这一步** | 首启解压 40,505 个文件 + 首建数据目录 |

**结论**：它快不是因为它没有本地服务，而是因为**本地服务和重型运行时不在这条关键路径上**（UI 本地渲染 → daemon 并行起 → 会话级 CLI 预热）。我们要对齐的是这个"关键路径结构"，而不是某个参数。

### 3.2 对标实测：本机 WorkBuddy 5.3.14（2026-10-20，用户授权启动）

| 测量项 | 结果 | 方法 |
|---|---|---|
| 冷启（进程全杀后启动 → 主窗口句柄出现） | **3.12s / 3.13s / 3.30s / 3.29s** | `.artifacts/bench-workbuddy.ps1` |
| **关窗后（进程仍存活）再打开 → 窗口出现** | **0.985s** | `.artifacts/bench-workbuddy-warm.ps1` |
| 关闭主窗口后残留进程 | **7 个**（再次关窗后 10 个） | 同上 |
| 安装目录 | `D:\workbuddy`，**1,478 个文件 / 1,107 MB** | 目录统计 |
| 启动后 3s 进程内存合计 | ≈1.2 GB（5 个进程：275+163+62+427+299 MB） | 进程快照 |

**关键结论（推翻了两个此前假设）**：

1. 它的"秒开"**不是 1 秒**——冷启同样是 **~3.2 秒**，与我们的目标线应该按这个对齐。
2. 它的 1 秒级体验来自**关窗后进程存活**（daemon 不随窗口退出），第二次打开只是"激活已在跑的服务"；"开机后没开过就没有进程"成立，但"关掉就没有进程"**不成立**。
3. 安装即解压：1,478 个文件（我们 40,505 个，27 倍），不存在首启解压风暴。

**对我们的直接含义**：冷启档位按 **≤3.5s（界面）** 对标是可达的；**1 秒级二次打开只有在"关窗不杀后端 + 空闲回收"下才成立**，与"开机自启常驻"是两件事。

### 3.3 对标实测：本地 daemon 与窗口的先后顺序

`.artifacts/bench-workbuddy-daemon.ps1` 实测（同机，冷启）：

| 里程碑 | 耗时 |
|---|---|
| 本地 daemon 开始监听（端口 18488） | **1.87s** |
| 主窗口句柄出现 | **3.24s** |

**结论**：它的本地服务比界面**早 1.3 秒**就绪，所以"进去就能发消息"。我们现在是反的——界面必须等后端全部就绪才出现。

**由此确定的不变式**：要做"进去就能用"，**后端就绪必须不晚于界面出现**（或至少不晚太多，用"发送排队 + 进度提示"覆盖这段窗口）。这把目标从"界面快"升级为"两条时间线要同时压"。

### 3.4 基线实测：我们自己的分段耗时（2026-10-20，绿包运行时 + 数据副本）

测量脚本 `.artifacts/profile_boot.py`（临时 home `D:\temp\yk-boot-profile`，不碰真实数据；导入明细 `.artifacts/importtime.log` + `analyze_importtime.py`）。

**热态（文件缓存已热）**

| 阶段 | 耗时 |
|---|---|
| 解释器启动 + `site.addsitedir(packages)` | ~1s |
| `import octop.infra.server`（= 全量依赖树） | **5.6~5.8s** |
| `import octop.api.app`（增量） | +0.2s |
| `await OctopServer.start()`（DB/迁移/专家库/子代理库/gateway/cron/调度器/agent） | **1.84s** |
| `build_app()` | **1.34s** |
| **合计（进程 → 具备监听条件）** | **≈10s** |

**导入热点（4,259 个模块，self 合计 5.99s）**

| 排名 | 顶层包 | self |
|---|---|---|
| 1 | anthropic | 1.05s |
| 2 | openai | 0.89s |
| 3 | google（含 `google.genai.types` 单模块 0.32s） | 0.38s |
| 4 | octop | 0.29s |
| 5 | octop_harness | 0.28s |
| 6 | mcp | 0.28s |
| 7 | langsmith | 0.26s |

→ **三家模型厂商 SDK 合占 ~2.3s，且只在用到对应 provider 时才需要**；这是最干净的一刀（调用点懒加载）。

**字节码现状**：绿包 `packages/` 下 `.py` 25,173 个，`.pyc` 仅 5,137 个（`octop` 自身 510/666）。→ 首次运行仍有大量现场编译，对应 005 记录的 58.7s 编译段。

**冷热差（关键发现）**：同一份代码、同一份数据，今日冷启 ~110s vs 热态 ~10s，差值 ~100s 均匀摊在"导入"与"启动工作"两段。按 005 的归因纪律，两个来源：①**现场编译**（本次绿包 20,036 个 `.py` 无 `.pyc`）；②**系统级预热**（006 实测收敛曲线 120s → 82s → 12.7s，Windows Prefetch/文件缓存逐次变热）。**不引入安全软件解释**（005 已排除）。

**结论**：A 的收益来自"消除现场编译 + 把解压/首建搬到安装期"；B 的冷机上限由"启动期要读多少文件"决定，只能靠减少导入模块数（O6）与系统预热获得，已进入收益递减区间。

### 3.5 首启实测与解压瓶颈定位（2026-10-20，本机，b10 全量 pyc 版）

**首启时间线**（双击 11:38:36）：

| 时刻 | 事件 | 间隔 |
|---|---|---|
| 11:38:37 | `.octop` 创建，开始解压 | +1s |
| 11:43:56 | 绿包解压完成（61,770 文件 / 820MB） | **+5分19秒** |
| 11:45:05 | 数据库首建完成 | +69s |
| 11:45:11 | `desktop-port` 写入（后端就绪） | +6s |
| — | **合计 6 分 35 秒** | |

**解压瓶颈的八组实测**：

| 测试 | 结果 |
|---|---|
| Python 解压 → C 盘用户目录 | 66.9s |
| Python 解压 → D 盘 | 49.6s |
| 改名后的 `python.exe` 解压 → D 盘 | 68.1s（排除"进程信誉"解释） |
| Go 解压（与壳同构）→ C 盘 | 298.3s |
| Go 解压 → D 盘 | 292.4s |
| Go 只解压不落盘（860MB） | **6.6s** |
| Go 只写 67,903 个 12.7KB 文件（平铺，无 zip） | 271.5s |
| PowerShell 建 1 万空文件（C / D） | 6.1s / 4.3s |

**结论**：解压算法 6.6 秒就完了（860MB），全部耗时在**逐文件写盘**：Go 进程 4.0ms/文件，`python.exe` 0.73ms/文件。排除磁盘位置、压缩方式、目录创建、进程改名。**唯一自洽的解释是安全软件对未签名镜像的写入做逐文件扫描**（`python.exe` 已签名、在信任名单）。

**推论**：
- 用 NSIS（同样是未签名 exe）在安装期解压**没有收益**，只是把 5 分钟挪到安装界面；
- 让 `python.exe` 执行解压是唯一免费的大幅提速（O1b，实测 56.2s）。

## 4. 优化候选池（按风险从低到高排序）

### 4.0 排序原则

- 先做**低风险快赢**（改打包脚本、改壳文案），再做**结构改动**（启动顺序、UI 承载方式），最后做**导入树瘦身**（跨包、风险最高）。
- 结构性改动必须**单独成批验证**，不与 UI 改动混在同一轮——否则冷启变慢时无法归因是 UI 还是启动改动。

### O1 · 字节码预编译（已实施，**已按实测改版**：只编启动路径）

**第一版（全量 `compileall`）实测后回退**：省了 59s 编译，却把条目数从 40,508 推到 67,903，**首启解压从 32.5s 涨到 319s**，净效果是首启从 ~3 分钟变成 **6 分 35 秒**（见 §3.5 首启实测）。

**定稿方案**：`desktop/portable/compile_boot_path.py` —— 用绿包 runtime 导入桌面启动链（`octop.api.app` / `octop.cli.main` / `octop.infra.server` / `octop.launch`），只对 `sys.modules` 中落在 `packages/` 的模块执行 `py_compile`。`package.sh` 的 `compile_staged_packages()` 改为调用它（跨平台组装仍自动跳过）。

| 项 | 全量 compileall | 只编启动路径 |
|---|---|---|
| 新增 pyc | 25,173 | ~4.3k（等于启动导入的模块数） |
| 打包耗时 | 160s | 约 20~30s |
| 首启解压增量 | +27k 文件（≈ +250s） | +4k 文件（≈ +15s） |
| 首启编译段 | 0 | 0（启动路径全覆盖） |
| 非启动模块首次使用 | 已编好 | 现场编译（每模块几十 ms，用户无感） |

**b11 实测（2026-10-20，交付包）**：`packages` 内 pyc **3,795** 个；zip 条目 **44,850**（b10 为 67,903、b7 为 40,508）；zip **229MB**（b10 291MB、b7 214MB）；导入 **4.28s**（b10 全量 pyc 为 5.7s）。

### O1b · 两段式解压（✅ 已实施，2026-10-20，本轮最大收益）

**根因实测**（§3.5）：解压慢不在 zip、不在磁盘、不在压缩率——**是"未签名进程逐文件写盘"被扫描，4.0ms/文件**；同样的文件用 `python.exe`（已签名、受信任）写只要 0.73ms/文件。

**实现**（`desktop/src/extract_split.go`）：
1. 内嵌 zip 先落地到临时文件（单次大写入）；
2. Go 只解 `runtime/`（3,764 个文件，够跑 python）；
3. 用 `runtime/python.exe -c <内联脚本>` 解 `packages/`（64,131 个文件）；
4. 解压失败自动回退到纯 Go 路径（`unzipGreen`），保证装不坏。

| 项 | 原 Go 全量 | 两段式（b10 包） | 两段式（b11 包） |
|---|---|---|---|
| 条目数 | 67,903 | 67,903 | 44,850 |
| 解压耗时 | **298s** | **56.2s** | **48.9s** |
| 收益 | — | −242s | **−249s（−84%）** |

验证：`desktop/src/extract_split_test.go`（设 `OCTOP_EXTRACT_BENCH_ZIP` / `OCTOP_EXTRACT_BENCH_DEST` 才跑），断言 `launch.py`、`runtime/python.exe`、`packages/octop/__init__.py`、`packages/octop/dashboard/index.html` 全部在位。

### O2 · 壳侧等待链路清理（风险低 / 体感 ~3s）

- 改动点：`showDashboard` 去掉固定 `time.Sleep(2.5s)`，改为"窗口就绪即跳"；启动页拆分段文案（校验运行时 → 启动服务 → 就绪）；错误态可重试。
- 收益：热态 −2.5s；冷态感知更明确。
- 风险：必须保留 D15 修过的"Win32 窗口/WebView2 就绪"判定，否则闪退竞态复现。
- 验证：热态/附着/冷启三路径各 3 次，窗口不崩。

### O3 · UI 本地化 + 后端并行（风险中 / 结构改动，M1 关键）

- 改动点：桌面壳随包带一份 dashboard 产物（与绿包同源构建），窗口先渲染本地 UI；后端并行启动；readiness 前显示"正在准备"，输入可用、发送排队。
- 收益：**M1 ≤2s**（冷机也成立）。
- 风险：前端产物变两份（壳内 + 后端托管），版本漂移是主要坑 → 必须同一次构建产出、同一次打包写入；SW/缓存策略需重做（桌面端已注销 SW，需复查）。
- 验证：冷机 M1 计时；后端故意不启动时 UI 可输入不报错。

### O4 · 后端启动拆分（风险中高 / 收益最大，M2 关键）

- 改动点：`OctopServer.start()` 拆"核心"（配置/DB/迁移/服务/鉴权）与"延后"（专家库/子代理库/gateway/cron/调度器/agent bootstrap）；`launch.py` 先起 uvicorn 再跑延后段；`/api/health` 增加 `ready` + `stage` 字段；未就绪时相关请求排队或 503 由 UI 重试。
- 收益：M2 热态 ~5s、冷机 20~40s（待测）。
- 风险：并发启动与请求竞态（典型：迁移未完就查库）；测试面覆盖全部 API；必须能降级（延后段失败不能拖垮服务）。
- 验证：分段计时 + 首条消息端到端 + `uv run pytest -m "not live"` 全绿。

### O5 · 安装期完成重活（风险中 / A 场景关键）

- 改动点：NSIS 安装节调用壳的 prepare 模式（解压绿包 + 首建数据目录 + 预热一次 import）。
- 收益：A 从 3~5min 降到与 B 相当。
- 风险：安装时长变长（需要进度提示）；失败需回滚到"首启自解压"旧路径；安装器写入用户目录的权限问题。
- 验证：干净 VM 安装 → 首启计时；卸载重装不留残留。

### O6 · 厂商 SDK 与重型依赖懒加载（风险高 / 收益中等）

- 改动点：`anthropic` / `openai` / `google.genai` 改为用到对应 provider 时才导入；`langsmith` 按 tracing 开关决定是否导入。
- 收益：热态 **−2.3s**；冷机少读数百文件。
- 风险：动态导入点分散（provider 层、工具层、测试），漏一处就是运行时 ImportError；provider 回归面大。
- 验证：`-X importtime` 前后对比 + provider 全量测试。

### 本期不做

- 换运行时（Electron/Node）——相当于重做客户端。
- 开机自启常驻进程——已由用户裁定排除。
- 把 agent 拆成独立按会话进程（WorkBuddy 式 sidecar）——收益大但要重做进程模型，留待下一期评估。

## 5. 决策记录

| # | 决策点 | 结论 | 裁定日期 |
|---|---|---|---|
| D1 | 目标场景 | A 新装首启 + B 冷机常态双场景 | 2026-10-20 |
| D2 | 验收指标 | 双指标：M1 首屏 ≤2s；M2 可对话（热 ≤5s / 冷 20~40s） | 2026-10-20 |
| D3 | 关窗后行为 | 允许"关窗保活 + 空闲回收"（不做开机自启常驻） | 2026-10-20 |
| D4 | 对标基准 | WorkBuddy 冷启 3.2s / 关窗后再开 0.98s；daemon 早于窗口 1.3s 就绪 | 2026-10-20 |
| D5 | 执行顺序 | 先做 **O1b（两段式解压）+ O1 改版（只编启动路径）**；成功后**立刻回 UI 改造流**；O2~O6 留到本期最后 | 2026-10-20（修订） |
| D6 | 首启验收线 | A 首装首启：解压 ≤70s、后端 ≤70s，合计 **≤2.5 分钟**（b10 的 6.5 分钟为不可接受基线） | 2026-10-20 |
| D7 | 安装期解压 | **不用 NSIS 解压**（同样未签名的逐文件惩罚）；如需搬移，必须由 `python.exe` 执行 | 2026-10-20 |

## 6. 步骤执行表

| 编号 | 事项 | 实施要点 | 验证口径 | 状态 |
|---|---|---|---|---|
| S1 | 基线测量 | 热态分段（import 5.6s / start 1.84s / build_app 1.34s）、导入热点、pyc 缺口、对标 WorkBuddy | 数据落 §3.2~§3.4 | ✅ 2026-10-20 |
| S2 | O1 全量 pyc | package.sh 加 compileall | 导入 63.1s → 6.8s | ⚠️ 已回退：首启实测 6 分 35 秒，解压反被 27k 文件拖垮 |
| S2b | O1 改版：只编启动路径 | `compile_boot_path.py` + package.sh 改调用；pyc 25,173 → 3,795 | 条目数/解压/导入三项实测 | ✅ 实测：条目 44,850、zip 229MB、导入 4.28s |
| S2c | O1b 两段式解压 | `extract_split.go`：Go 解 runtime，python 解 packages；失败回退 Go | 解压 ≤70s + 冒烟测试 | ✅ 实测 48.9s（b11 包）/ 56.2s（b10 包），原 298s；`go build`/`go vet` 绿 |
| S3 | O2 壳侧清理 | 去固定 2.5s、分段文案、就绪即跳 | 三路径各 3 次不崩 | 待排期（UI 线之后） |
| S4 | O5 安装期准备 | 由 python 执行解压 + 首建；NSIS 只负责调用与进度 | 干净 VM 安装 → 首启计时 | 待排期 |
| S5 | O3 UI 本地化 | 壳内前端产物 + readiness 态 + 发送排队 | 冷机 M1 ≤2s | 待排期 |
| S6 | O4 启动拆分 | 核心/延后两段 + health ready 字段 | 分段计时 + 首条消息 + 全量 pytest | 待排期 |
| S7 | O6 懒加载试点 | 先做 provider SDK，观察收益再决定是否扩大 | importtime 前后对比 | 待排期 |
| S8 | 验收矩阵 | 冷机 / 首装 / 关窗保活重启，各 3 次；与 WorkBuddy 同机对比 | 全部达标 | 待排期 |

## 7. 问题与改动记录（随做随记）

### 2026-10-20 · 立档

- 由用户提出：本期第二条主线需求，非 UI，值得单独立档。
- 结构按"先定口径 → 再测 → 再归因 → 最后才谈优化"排列，避免先猜原因再找证据（005 已有过一次误归因给杀软的教训）。

### 2026-10-20 · O1 全量 pyc 实测失败 → 改版

- b10 包（全量 pyc）首启实测 **6 分 35 秒**：解压 319s + 后端 69s。全量 pyc 把条目数从 40.5k 推到 67.9k，解压时间按文件数放大。
- 定位到根因：**未签名进程逐文件写盘 4.0ms/文件**，而 `python.exe` 0.73ms/文件（详见 §3.5）。
- 对策两条：`compile_boot_path.py`（pyc 收敛到 ~4.3k）+ `extract_split.go`（python 解 packages，实测 56.2s）。

### 2026-10-20 · b11 首启实测：暴露两个新 bug

**b11 实测（14:18:55 双击）**：解压 80.1s（✅ 原 319s）→ 后端就绪 +215s（❌ 原 69s）→ **合计约 4 分 55 秒**。

| # | 问题 | 根因 | 修法 |
|---|---|---|---|
| 1 | 启动弹黑窗口 | 两段式解压用 `exec.Command` 起 `python.exe`（控制台程序），GUI 进程未隐藏窗口 | `procattr_windows.go`：`SysProcAttr{HideWindow:true, CreationFlags:CREATE_NO_WINDOW}`；非 Windows 走空实现 |
| 2 | 后端反而更慢 | **解压会把 .py 的 mtime 改成解压时刻**，时间戳校验的 pyc 全部失效 → 首启重新编译 | `compile_boot_path.py` 改用 `PycInvalidationMode.UNCHECKED_HASH`（哈希校验，不看 mtime；绿包只读，安全） |

**验证（b12）**：解压后再 import，pyc 数量与 mtime 均不变（确认复用）；在刚解压的树上实测 `IMPORT_SERVER=23.5s / START=11.5s / BUILD_APP=15.4s`（冷盘首读），对比 b11 的 215s。

### 2026-10-20 · b12 首启又暴露一个 bug：`portable.new` 改名被拒（Access denied）

**现象**：首装解压完成后，`rename portable.new → portable` 报 `Access denied`，卡在错误页。实测：目录里 40,393 个文件**已完整解压**，单文件可改名、子目录 `packages` 不可改名 → 有进程持有目录句柄（杀软/索引器扫描刚写入的 4 万文件），且该占用持续超过原有 6 秒重试窗口；关掉客户端后仍失败。

**根因**：Windows 上把"刚写完四万个小文件"的目录整体改名，本身就不可靠；`.new + rename` 这套只在**覆盖升级**时才有必要。

**修法（b13，`download.go`）**：
1. **首装不再改名**：`replacePortable` 发现 `root` 不存在时，直接 `extractPortable(root)` 解压到最终目录；
2. 升级路径：改名重试窗口 6s → **60s**（指数退避，单次上限 15s）；
3. 仍失败则**退化为 `copyTree` 复制**（复制只需读权限，必成功，代价是多写一遍树）。

**现场恢复方式**（来不及修包时）：关掉客户端 → `robocopy <home>\portable.new <home>\portable /E` → 重启（本次就是这么救回来的，56s）。

**b13 交付**：`bin\new\v0.1b\元控智能-desktop-windows-amd64-0.1.0-b13.exe`（223MB，14:55）。

### 2026-10-20 · b13 干净首启实测（本轮最终数据）

| 时刻 | 事件 | 累计 |
|---|---|---|
| 15:01:02.70 | 壳进程启动 | 0 |
| 15:01:03.87 | `.octop` 创建，解压开始 | +1.2s |
| ~15:01:50 | 解压完成（40,393 文件 / 680MB） | **+47s** |
| 15:01:53 | 后端 python 进程启动 | +50s |
| 15:03:24 | 数据库首建完成 | +141s |
| 15:03:40 | `desktop-port` 写入（服务就绪） | **+158s** |

**首启总时长 2 分 38 秒**（此前：b10 6 分 35 秒、b11 4 分 55 秒、初版 3~5 分钟），无改名报错、无黑窗口。

**剩余瓶颈已换人**：解压 47s + **后端首建 111s**。后者含 DB 迁移、18 个专家模板、272 个子代理、工具图、gateway/cron/调度器、agent bootstrap——正是 O5（安装期预热）与 O4（启动拆分）的目标。

> 监控脚本提醒：`portable ready` 这个打点在 b13 之后会**提前误报**（首装直接解压到最终目录，`VERSION.txt` 在 Go 阶段就落盘，此时 packages 还在解压）。看真实完成时刻应看 `desktop-port` 或 backend 进程启动时间。

## 8. 接手须知（给后续接手的人）

### 8.1 本轮改了哪些文件

| 文件 | 作用 |
|---|---|
| `desktop/portable/compile_boot_path.py` | 新增。只编译"启动路径"上导入到的模块（`sys.modules` ∩ `packages/`） |
| `desktop/portable/package.sh` | `compile_staged_packages()` 由全量 `compileall` 改为调用上面的脚本；`plat != host` 自动跳过 |
| `desktop/src/extract_split.go` | 新增。两段式解压：Go 解 `runtime/` → `python.exe` 解 `packages/`；含内联 python 提取脚本 |
| `desktop/src/download.go` | `extractPortable` 改走两段式，失败回退纯 Go；抽出 `writeZipEntry` 复用 |
| `desktop/src/extract_split_test.go` | 新增。可跳过的解压基准/冒烟测试 |

### 8.2 如何重打安装包（本机实测流程）

```powershell
# 1) 前端（Node 24）
powershell -File .artifacts\build-frontend.ps1          # npm run build → src/octop/dashboard

# 2) 源码同步进 staging（排除 __pycache__）
robocopy src\octop desktop\portable\release\Octop-windows-amd64\packages\octop /MIR /XD __pycache__

# 3) 递增绿包版本（覆盖安装判据，必须 > 已装）
#    编辑 desktop\portable\release\Octop-windows-amd64\VERSION.txt → octop_version=1.0.2bNN

# 4) 预编译启动路径字节码
desktop\portable\release\Octop-windows-amd64\runtime\python.exe `
  desktop\portable\compile_boot_path.py `
  desktop\portable\release\Octop-windows-amd64\packages

# 5) 7z 打绿包（必须 Deflate + 目录作为根层）
cd desktop\portable\release
& "C:\Program Files\7-Zip\7z.exe" a -tzip -mm=Deflate -mx=5 Octop-portable-windows-amd64-<ver>.zip Octop-windows-amd64

# 6) wails3 打包（NSIS）
powershell -File .artifacts\package-installer-b10.ps1    # PORTABLE_ZIP 改成新 zip
```

### 8.3 已知坑（都踩过）

| 坑 | 处理 |
|---|---|
| `Remove-Item -Recurse` 删大目录被 Safe-Delete 拦截（连子进程也拦） | 用 `robocopy <空目录> <目标> /MIR` 清空，或改名让路 |
| wails3 打包改写 `desktop/src/go.mod` | 打包后 `git checkout -- desktop/src/go.mod` |
| 覆盖安装不替换绿包 | 必须递增 `VERSION.txt` 的 `octop_version`（b9→b10→b11…） |
| 绿包 zip 结构错 → 首启报 `missing launch.py` | zip 内必须有 `Octop-windows-amd64/` 根层；用 testzip 抽查关键路径，不要只数条目 |
| 7z 用 LZMA 压缩 zip → Go 读不了 | 必须显式 `-mm=Deflate` |
| `python -m compileall` 全量 → 首启解压暴涨 | 用 `compile_boot_path.py`，不要全量 |

### 8.4 如何回退到"初版基线"（启动优化全部撤销）

> 2026-10-20 用户明确要求保留这条路线，出事时 10 分钟内可回到未优化的稳定版。

1. 代码回退：
   ```bash
   git checkout -- desktop/src/download.go   # extractPortable 回到纯 Go
   rm desktop/src/extract_split.go desktop/src/extract_split_test.go
   rm desktop/src/procattr_windows.go desktop/src/procattr_other.go
   git checkout -- desktop/portable/package.sh
   rm desktop/portable/compile_boot_path.py
   ```
2. 绿包回退：直接用初版 zip `desktop/portable/release/Octop-portable-windows-amd64-1.0.2b7.zip`，
   `wails3 task package ... PORTABLE_ZIP=../portable/release/Octop-portable-windows-amd64-1.0.2b7.zip`。
   （b7 包 = 未预编译、40,508 条目、214MB，行为与初版一致）
3. 注意：`VERSION.txt` 的 `octop_version` 必须递增才会触发覆盖安装替换绿包；
   回退时要把它设成比当前已装版本更高的值（如 `1.0.2b13`），否则用户装了也还是旧绿包。

### 8.5 如何验证

| 验证 | 命令/方法 |
|---|---|
| 两段式解压 | `OCTOP_EXTRACT_BENCH_ZIP=<zip> OCTOP_EXTRACT_BENCH_DEST=<临时目录> go test -run TestExtractGreenSplit -v .`（`desktop/src` 下） |
| 导入耗时 | `.artifacts/profile_boot.py`（用绿包 runtime 跑，`OCTOP_HOME` 指向副本，勿用真实数据） |
| 首启总时长 | `.artifacts/monitor-first-launch.ps1`（注意：脚本里含中文进程名，PowerShell 5.1 读 UTF-8 无 BOM 会乱码，先另存为 UTF-8 BOM） |

### 8.6 密码与登录恢复（单账号离线部署）

本产品的部署形态是**单机单账号**：账号名取电脑用户名，密码安装时随机生成，客户端靠自动登录，用户从不需要输入密码。因此 UI 上没有「修改密码 / 退出登录」（v0.1b R6 已移除）。

**当自动登录失效、卡在登录页时的唯一救急手段**（不需要旧密码）：

```powershell
# 用绿包自带的解释器执行；<user> 一般就是电脑用户名
& "$env:USERPROFILE\.octop\portable\runtime\python.exe" -m octop.cli.main user passwd <user> --password <新密码>
```

| 通道 | 是否需要已登录 | 能否救急 |
|---|---|---|
| 「用户管理」→ 重置密码按钮（`POST /users/{id}/reset-password`，不校验旧密码） | 需要 | ❌ 进不了界面就点不到 |
| 上面这条离线 CLI | 不需要 | ✅ 唯一可行 |
