# 003 · 桌面端启动速度优化计划

> 2026-12-10 · 承接 [001-upstream-port-handoff.md](001-upstream-port-handoff.md)、[startup.md](../architecture/startup.md) 与 [ADR 003](../adr/003-no-ui-skeleton.md)。
>
> **排期优先级**：本期（`v0.1f`）**优先执行本计划（003）**；[002-office-agent-roadmap.md](002-office-agent-roadmap.md) 中的其余事项顺延至本轮启动优化验收之后推进。

## 1. 基线与背景

### 1.1 既有真机与归因基线

参考 [startup.md](../architecture/startup.md) 的既有测量记录：

- **真机端到端（后端就绪）**：热重启 **`9.9s`**、开机 5 分钟冷启 **`33.5s`**、开机 2 分钟冷启 **`49.9s`**。
- **副本冷态分段归因（`41.78s`，共 10,743 次文件打开，仅供内部分段归因）**：
  - `import octop.infra.server`：**`18.44s`**（7,646 次打开，其中 `packages/modules.zip` 已吸收 5,587 次；余下 2,059 次落在 `octop/infra`、`runtime/Lib` 及未入 zip 的第三方包如 `docx` 94、`numpy` 82、`botocore` 73）。
  - `OctopServer.start()`：**`18.87s`**（2,600 次打开）：
    - `subagent_catalog.refresh()`：**`8.84s`**（阻塞扫描读取 492 个 `.md` 模板文件）；
    - `_boot_runtime()`：**`9.55s`**（串行启动运行态、gateway、cron 及 `AgentManager.boot()`）；
    - 专家库 + DB + migrations：**`0.25s`**。
  - `build_app()`（63 组路由）：**`3.96s`**（497 次打开）。

### 1.2 历史已完成 vs 本次切入点

- **已完成并保留**：仅预编译启动路径 `.pyc` + `UNCHECKED_HASH`（`desktop/portable/compile_boot_path.py`）、`tar.exe` 优先的三级解压回退（`desktop/src/extract_tar.go` + `extract_split.go`）、首装直解压不改名（`desktop/src/download.go`）、`packages/modules.zip` 启动加速（[ADR 001](../adr/001-zip-runtime.md)）、`botocore/data` 裁剪（`desktop/portable/prune_vendor.py`）。
- **本次切入点**：针对前期明确未动或新定位到的阻塞点——`SubagentCatalog` 阻塞扫盘（8.84s）、壳侧历史遗留 `sleep 2.5s`（历史 O2）与 Splash 状态丢失、残余顶层冷读（`docx` 与每次启动扫描 343 MB `portable.zip`），以及第二阶段按实测决定的 `AgentManager.boot()` 后置与旁挂拆分实验。

---

## 2. 分阶段计划总览

| 阶段 | 编号 | 事项 | 目标层 | 状态 / 预计收益 |
|---|---|---|---|---|
| **阶段一（已完成）** | **S1** | `SubagentCatalog` 懒加载与后台预热 | 后端 `infra/` + `api/` + `launch.py` | **已完成**（`0.12.1001` 实测首启 `74.54s → 58.0s`，`−16.54s`；热启 `8～9s`） |
| **阶段一（已完成）** | **S2** | 壳侧固定 `2.5s` 等待清理与 Splash 进度修复（历史 O2） | Go 壳 + `assets/index.html` | **已完成**（并入 `0.12.1001` 验收） |
| **阶段一（已完成）** | **S3** | 启动链残余冷读清理（`docx` 懒加载 + 内嵌 `VERSION.txt`） | 后端 `doc_edit.py` + 壳构建/读取 | **已完成**（并入 `0.12.1001` 验收） |
| **阶段二（已完成）** | **S4** | 打包前清空 `staging/packages` 历史残留 `__pycache__` | 绿包构建流水线 / `runbook` | **已完成**（清 `15,216` 旧 `.pyc`，`modules.zip` `29.9 MB → 13.3 MB`，并入 `0.12.1002`） |
| **阶段二（已完成）** | **S5** | NSIS 安装包关闭二次 LZMA 压缩 | `desktop/src/build/windows/nsis/project.nsi` | **已完成**（`0.12.1002` 实测安装 `50.5s → 2～3s`，安装包 `-2.39 MB`） |
| **阶段二（已完成）** | **S6** | `lark_oapi` 单包 zip 归档并删盘上 `10,727` 个散 `.py` | `package.sh` / 打包脚本 + `launch.py` | **已完成**（`lark_oapi.zip` `16.1 MB`，绿包总文件 `51,555 → 30,114`） |
| **阶段二（已完成）** | **S7** | `portable.zip` 改为 NSIS 同目录旁挂，取消 `go:embed` | `windows/Taskfile.yml` + `project.nsi` + `download.go` | **已完成**（`元控智能.exe` `11.29 MB`，首启 `58.0s → 35.0s`） |
| **降级 / 按需项** | — | `AgentManager.boot()` 后置 / 可选开机静默自启 | 后端运行时 / 壳自启参数 | 见 §4.5（默认 Agent 启动实测仅 `1.21s`，且默认策略不开机自启） |

---

## 3. 阶段一详细方案与验收（S1～S3）

### 3.1 S1 · `SubagentCatalog` 懒加载与后台预热

**问题定位**：

- `src/octop/infra/server.py`（L360-L361）在 `OctopServer.start()` 期间同步调用 `self.subagent_catalog.refresh()`，阻塞扫描读取 `src/octop/infra/agents/subagents/library/` 下全部 **492 个 `.md`** 文件；
- 经全库引用核查，仅 `src/octop/api/routers/subagents.py` 的 `/api/subagent-catalog*` 三个目录接口读取 `server.subagent_catalog`，首屏渲染与常规对话启动不依赖它。

**改动设计**：

1. **按需加载入口**（`src/octop/infra/agents/subagents/catalog.py` + `src/octop/api/routers/subagents.py`）：
   - `OctopServer.start()` 仅构造 `SubagentCatalog(default_package_root())`，不再同步执行 `refresh()`；
   - 为 `SubagentCatalog` 增加线程安全的惰性加载保护（如 `threading.Lock` + `_loaded` 标志 + `ensure_loaded()`），保证首次访问 `/api/subagent-catalog*`（以及 `list_divisions` / `list_summaries` / `get`）时自动完成一次加载；显式调用 `refresh()` 仍强制重扫并刷新时间戳/状态。
2. **监听后后台预热**（`src/octop/launch.py`）：
   - uvicorn 开始接收请求前不阻塞；应用就绪后通过后台 `asyncio.create_task(asyncio.to_thread(...))` 预热 `subagent_catalog.ensure_loaded()`，使日常打开子代理目录时大概率已命中内存缓存，同时关闭阶段安全取消未完成的预热任务。

**验收标准**：

- `uv run pytest tests/unit/agents/test_subagent_catalog.py tests/integration/test_subagents_api.py -q` 全部通过（补充并发/首次请求懒加载单测）。
- 启动探针确认 `OctopServer.start()` 阶段不再阻塞读取 `subagents/library/` 磁盘文件，`/api/subagent-catalog` 首调与后续调用返回一致。

---

### 3.2 S2 · 壳侧固定 `2.5s` 等待清理与 Splash 进度修复（历史 O2）

**问题定位**：

- `desktop/src/main.go`（L258）在 `showDashboard()` 中无条件执行 `time.Sleep(2500 * time.Millisecond)`；注释说明该等待仅用于规避 Win32 窗口 + WebView2 初始化尚未完成时调用 `SetURL` 引发的 nil-panic 闪退。
- `desktop/src/main.go`（L427-L433）在 `ApplicationStarted` 立即触发 `go api.boot()` 发送 `desktop:status`，常早于 `desktop/src/assets/index.html`（L752）中 `Events.On("desktop:status", ...)` 的注册时机，导致早期状态事件丢失，页面长期停在默认的“正在启动，请稍候…”。
- `desktop/src/assets/index.html`（L494-L496）静态副标题固定文案为“正在检查运行环境，可能需要几分钟。”，即使常规启动耗时明显更短也会给演示与日常使用带来强烈“卡顿/慢”感知。

**改动设计**：

1. **状态缓存与主动拉取**：
   - 在 Go `App` 上记录最近一次启动状态文本与阶段标记（例如 `checking` / `extracting` / `updating` / `starting` / `ready` / `error`），暴露 `GetBootStatus()` 给前端 `assets/index.html` 在初始化脚本完成 `Events.On("desktop:status", ...)` 注册后立即拉取同步，彻底消除事件竞态丢帧。
2. **分级 Splash 提示文案**（`desktop/src/desktop_copy.go` + `desktop/src/assets/index.html`）：
   - 仅当进入首次解压（`copyStatusFirstExtract`）或覆盖升级替换运行环境（`copyStatusBackupDatabase` / `copyStatusUpdatingRuntime`）时显示“可能需要几分钟”类提示；
   - 常规启动与连接已有实例改为简洁明确的真实阶段提示（如“正在检查运行环境 → 正在启动元控智能服务 → 已就绪”），不夸大等待预期。
3. **WebView2 就绪握手替代固定 `2.5s` 睡眠**（`desktop/src/main.go`）：
   - 以“主窗 `WebViewNavigationCompleted` 触发（或前端 `SplashReady()` 握手）且已启动事件循环”的 `chan struct{}`（`sync.Once` close）取代无条件 `2500ms` 阻塞；
   - 保留最大兜底超时（例如仅在尚未就绪时等待至多 `2500ms`，一旦 WebView 已就绪则 `0ms` 直接 `SetURL`），兼顾消除固定延迟与防止极早附着时的 `SetURL` 闪退。

**验收标准**：

- `desktop/src` 下 `go test ./...` 全部通过（补充状态快照与握手就绪通道单测）。
- 真机验证热重启、冷启、附着已有后端三条路径各 3 次：无闪退、无 `SetURL` panic，Splash 首帧即可展示真实阶段且不再出现“可能需要几分钟”（首次解压/升级场景除外），热/冷启各自稳定减少约 `2～2.5s`。

---

### 3.3 S3 · 启动链残余冷读清理（`docx` 懒加载 + 内嵌 `VERSION.txt`）

**问题定位**：

- `src/octop/api/routers/workspace.py`（L34）顶层导入 `octop.infra.utils.doc_edit`，而 `src/octop/infra/utils/doc_edit.py`（L24-L27）在模块顶层直接 `from docx import Document` 等导入，将 **94 个未进入 `modules.zip` 的 `python-docx` 磁盘文件**拖入启动必经路径（[ADR 003](../adr/003-no-ui-skeleton.md) 已记录其为可摘低垂果实）。
- Windows 生产版每次运行 `ensurePortable()`（`desktop/src/download.go` L300-L333）均调用 `bundledPortableMeta()`，对 `go:embed` 的 `~343 MB` `portable.zip` 构造 `zip.NewReader` 并遍历全部 `55,673` 个文件条目查找 `VERSION.txt`。

**改动设计**：

1. **`docx` 按需导入**（`src/octop/infra/utils/doc_edit.py`）：
   - 将 `from docx import Document`、`from docx.oxml.ns import qn`、`from docx.table import Table`、`from docx.text.paragraph import Paragraph` 从模块顶层移入实际转换方法（`DocxDocConverter.to_markdown`、`DocxDocConverter.from_markdown` 及需要的辅助函数内），启动期只注册扩展名映射与正则常量。
2. **构建期同步嵌入 `VERSION.txt`**（`desktop/src/embed_portable_embedded.go` + `desktop/src/embed_portable.go` + `desktop/src/download.go` + `desktop/src/build/windows/Taskfile.yml`）：
   - `desktop/src/build/check_portable_zip.py` 校验 `portable.zip` 后（或 `stage:portable` 阶段）顺便把 zip 内那两行 `VERSION.txt`（`octop_version=` 与 `build_id=`）写入 `desktop/src/bundled/VERSION.txt`（并在收尾清理时一并清除，不入 Git）；
   - `embed_portable_embedded.go` 通过 `//go:embed bundled/portable.zip bundled/VERSION.txt` 嵌入 `embeddedPortableMetaText`；`bundledPortableMeta()` 优先直接解析该极小字符串，仅在为空（如 dev 构建、macOS/Linux 旁挂路径或显式 `OCTOP_DESKTOP_PORTABLE_ZIP` 覆盖）时回退扫描 zip；同时检查跨平台构建（`darwin`/`linux` Taskfile 或 `embed_portable.go`）保证非生产/其他平台变量定义一致、编译无误。

**验收标准**：

- `uv run pytest tests/unit/utils/test_doc_edit.py -q` 全绿，且运行 `compile_boot_path.py` / 启动探针时 `docx` 不在初始 `sys.modules` 集合中。
- `desktop/src` 下 `go test ./...` 全部通过（覆写单元测试验证 `embeddedPortableMetaText` 解析与回退读 zip 两条路径）；Windows 生产打包脚本 `check_portable_zip.py` + `stage:portable` 校验通过。

### 3.4 阶段一实测结果（`0.12.1001`，2026-12-10）

1. **端到端对比（无火绒 / 仅 Defender，本机安装包）**：

| 版本 | 安装耗时 | 首次启动（含首次解压） | 热重启 | 说明 |
|---|---|---|---|---|
| `0.12.0801` | `48.29s` | `74.54s` | — | 阶段一优化前基线 |
| `0.12.1001` | `50.50s` | **`58.00s`** | **`8～9s`** | 首启 **`−16.54s`（−22.2%）**；安装耗时属正常误差波动 |

2. **阶段一落地后的热态分段归因（绿包解释器探针 + `~/.metactl/logs/metactl.log`）**：
   - `import octop.infra.server`：**`7.49s`**（启动最大单块，发生在监听之前）；
   - `build_app()`（63 组路由）：**`2.17s`**；
   - `OctopServer.start()`（含 1 个默认 `main` Agent）：**`1.33s`**（其中启动 `main` Agent 占 `1.21s`，其余专家库/Gateway/Cron 合计仅 `0.12s`）；
   - `subagent_catalog` 后台预热在监听就绪后完成（日志时间戳落后服务端就绪约 3s），完全退出首屏阻塞路径。

---

## 4. 阶段二详细方案（聚焦“安装 → 首次启动”演示主链路，S4～S7）

> 针对 `0.12.1001` 绿包与 NSIS 打包产物的进一步拆包核查显示，当前**安装（`50.5s`）+ 首次启动（`58.0s`）= `108.5s`** 的耗时主要落在以下 4 处：
>
> 1. **NSIS 二次 LZMA 压缩**：`project.nsi` 对本身已压缩的 343 MB 绿包执行 `SetCompressor /SOLID lzma`，压缩率仅 `93.6%`（`372.9 MB → 349.1 MB`，只省 ~23 MB），却导致安装期必须单线程解压 372 MB LZMA，耗费约 **35～40s**；
> 2. **历史残留旧 `.pyc` 污染**：`Octop-portable-windows-amd64-0.12.1001.zip` 共 `51,555` 个文件，其中 `.pyc` 高达 `15,216` 个，而本次 `compile_boot_path.py` 实际仅预编译 **`4,360` 个**——多出 **`10,856` 个历史增量复用残留 `.pyc`**（仅 `lark_oapi` 就占 `10,623` 个，`docx` 也残余 `94` 个），同时将 `packages/modules.zip` 从 ~13 MB 撑大到 **29.9 MB / 15,099 entries**；
> 3. **`lark_oapi` 散文件占比过高**：去掉旧 `.pyc` 后，余下 ~40.7k 文件中 `lark_oapi` 独占 **`10,727` 个 `.py`**（超过四分之一），是纯 Python 包且不含 `.pyd`/`.dll` 或包内数据文件，仅飞书通道使用；
> 4. **内嵌 zip 双倍写盘**：`extract_split.go::portableZipOnDisk()` 在首次启动时先将内嵌于 exe 内的 `359 MB` `portable.zip` 整份写入 `%TEMP%` 临时文件再交由 `tar.exe` 解压，多付一次 359 MB 写盘与防护扫描成本。

### 4.1 S4 · 打包前清空 `staging/packages` 历史 `__pycache__`（优先 · 零风险）

- **改动设计**：
  - 在 `compile_boot_path.py` 执行前（或纳入 `compile_boot_path.py --clean` / 打包流水线前置步骤）递归清理 `staging/packages/**/__pycache__`；同步将此强制清理步骤固化到 [build-windows-amd64.md](../runbooks/build-windows-amd64.md) 与 `desktop/portable/package.sh`。
  - 确保 `zip_modules.py` 仅收录当期启动路径真实导出的 ~4.3k 模块，不再受历次构建残余 `.pyc` 污染。
- **预期收益**：首启少解压 ~10,850 个文件（预计 **`−6 ～ 10s`**），`modules.zip` 体积回落 **`~17 MB`**（`29.9 MB → ~13 MB`），且 `zip_modules.py` 构建耗时大幅缩短。
- **验收标准**：绿包 `packages/` 总 `.pyc` 数与 `compile_boot_path.py` 输出数量基本一致（差值仅 `modules.zip`），`testzip == ok`、`lark == True`、`embedding_onnx == 1`。

### 4.2 S5 · NSIS 安装包关闭二次 LZMA 压缩（优先 · 极低风险）

- **改动设计**：
  - 修改 [project.nsi](../../desktop/src/build/windows/nsis/project.nsi) 第 50 行：将 `SetCompressor /SOLID lzma` 替换为 `SetCompress off`（或先对比 `SetCompressor zlib` 与 `off` 的包体与耗时）；核心负载 `portable.zip` 已是 7z Deflate 压缩产物，无需 NSIS 二次全局 LZMA 解压。
- **预期收益**：安装耗时预计从 **`50.5s` 降至 `~6 ～ 12s`**（**`−38 ～ 44s`**），`makensis` 编译时间从 ~2 分钟压到数秒；安装包仅增 ~15～20 MB（可被 S4 `modules.zip` 瘦身基本抵消）。
- **验收标准**：安装器覆盖安装、全新安装（当前用户/所有用户）、卸载均正常，同机实测安装总耗时稳定在十余秒内。

### 4.3 S6 · `lark_oapi` 单包 zip 归档并删磁盘散 `.py`（高收益 · 低风险）

- **设计边界说明**：[ADR 001](../adr/001-zip-runtime.md) 否决的是 B1（把全部第三方包从磁盘删掉）。`lark_oapi` 为飞书通道专用纯 Python SDK（含 `10,727` 个 `.py`，占全包 1/4 文件数），不含 `.pyd`/`.dll` 或通过 `__file__` 读取的包内数据文件，且 Agent 现场生成的日常办公脚本不依赖直接读取 `lark_oapi` 磁盘源码。因此对其做**单包定向豁免**，其余包（含 `octop*`、带 `.pyd` 或数据文件的库）全部保持磁盘源码不动。
- **改动设计**：
  - 打包侧（`desktop/portable/` 新增单步或并入裁剪打包脚本）：将 `staging/packages/lark_oapi` 编译或打包为 `packages/lark_oapi.zip`（legacy `.pyc` 或 `.py` 布局经 `zipimport` 测试后择优，并补充空包 `__init__.pyc`），校验 zip 完整性后删除磁盘上的 `staging/packages/lark_oapi/` 目录（同时确保飞书通道按需加载或通过 `modules.zip` 隔离，不影响未开启飞书的常规启动）；
  - 运行时侧（`desktop/portable/templates/launch.py`）：`_bootstrap()` 中在插入 `packages/modules.zip` 同优先级（位于 `packages/` 之前、runtime 自带 `site-packages` 之后）按存在性追加 `packages/lark_oapi.zip`。
- **预期收益**：绿包文件总数从含旧 pyc 清理后的 ~40.7k 再砍 **`10,727` 个文件**（对比 `0.12.1001` 的 `51,555` 文件下降约 **41%**），首次启动 `tar.exe` 解压预计再降 **`7 ～ 12s`**。
- **验收标准**：绿包下执行 `import lark_oapi` 及飞书长连接/Bot 配置接口全部通过；启动探针与安装包首启均无 `ImportError`；飞书消息收发手工回归通过。

### 4.4 S7 · `portable.zip` 改为 NSIS 同目录旁挂，取消 `go:embed`

- **背景依据**：[download.go](../../desktop/src/download.go) 的 `bundledPortableZip()` 原本就支持直接从可执行文件同目录查找 `Octop-portable-<plat>-*.zip`，仅 Windows/Linux 生产宏通过 `embed_portable_embedded.go` 将其强制 `go:embed` 进主程序，导致 `元控智能.exe` 膨胀至 ~372 MB 并在首启时多写一次 `%TEMP%` 临时文件。
- **改动设计**：
  - **构建与安装清单**：Windows 生产打包不将 `portable.zip` 编入 `元控智能.exe`（改由新增或调整构建 tag 使主程序保持 `~15 MB` 纯 Go 壳），NSIS `project.nsi` 在安装/覆盖升级时一并释放 `Octop-portable-windows-<arch>-<version>.zip` 至 `$INSTDIR`，卸载时同步清理该旁挂 zip（升级覆盖时清理旧版旁挂 zip）；
  - **升级与在线更新协同**：与 [002-office-agent-roadmap.md](002-office-agent-roadmap.md) §2.1 在线更新铺路对齐，安装前仍保留原 `VERSION.txt` + `build_id` 强校验语义。
- **预期收益**：省去首启向 `%TEMP%` 写入与扫描 359 MB 临时 zip 的双倍 I/O，同时缩小未签名主程序 exe 体积（~372 MB → ~15 MB），预计首启再降 **`3 ～ 6s`**。
- **验收标准**：全新安装、覆盖升级、卸载后安装目录与 `%TEMP%` 无残留文件；断网环境下首次启动 `ensurePortable` 自动从同目录读取旁挂 zip 并成功解压启动。

### 阶段二预期总收益（以 `0.12.1001` 无火绒实测为基线）

| 组合 | 安装耗时 | 首次启动 | 安装 + 首启演示总时长 |
|---|---|---|---|
| **阶段一当前（`0.12.1001` 实测）** | `50.5s` | `58.0s` | **`108.5s`** |
| **仅做 S4 + S5** | **`~6 ～ 12s`** | **`~48 ～ 52s`** | **`~54 ～ 64s`**（降幅 ~40%～50%） |
| **S4 ～ S7 全做（预估）** | **`~6 ～ 12s`** | **`~35 ～ 42s`** | **`~41 ～ 54s`**（全程进 1 分钟） |

### 4.5 降级 / 按需项（原 S4 / S6）

- **`AgentManager.boot()` 后置（原 S4，降级暂缓）**：实测显示单默认 `main` Agent 启动仅占 `1.21s`（相比监听前 `import 7.49s + build_app 2.17s` 性价比偏低，仅可省 ~1s）。仅在客户普遍配置多 Agent 或重型 MCP 服务时再启动实施。
- **可选开机静默自启到托盘（原 S6，归回 `002`）**：遵循“除非用户主动勾选，否则不开机自启”的产品策略，与安装后立即演示的主链路无交集；按排期留在 [002-office-agent-roadmap.md](002-office-agent-roadmap.md) §2.3 处理。

### 4.6 阶段二实测结果（`0.12.1002`，2026-12-10）

1. **端到端对比（同机无火绒 / 仅 Defender，本机安装包）**：

| 版本 | 阶段 | 安装耗时 | 首次启动（含首次解压） | 安装 + 首启演示总时长 | 热重启 | 安装包体积 |
|---|---|---|---|---|---|---|
| `0.12.0801` | 优化前基线 | `48.29s` | `74.54s` | **`122.83s`** | — | `349.16 MB` |
| `0.12.1001` | 阶段一（S1～S3） | `50.50s` | `58.00s` | **`108.50s`** | `8s` | `349.14 MB` |
| **`0.12.1002`** | **阶段二（S4～S7）** | **`2～3s`** | **`35.00s`** | **`37～38s`**（**`−69%`**） | **`8s`** | **`346.75 MB`** |

2. **构建与产物结构实测变化（`0.12.1001` → `0.12.1002`）**：
   - 绿包文件总数：**`51,555 → 30,114`**（`−41.6%`）；总条目 `55,674 → 33,613`，zip 体积 `342.4 MiB → 317.4 MiB`；
   - `packages/modules.zip`：**`29.9 MB / 15,099 entries → 13.3 MB / 4,256 entries`**（清除了 `15,216` 个历史残留 `.pyc`）；
   - `packages/lark_oapi.zip`：`16.1 MB / 10,727 entries`（含 `.pth` 保留 `.dist-info`，删除 10,727 个散 `.py`）；
   - 主程序 `元控智能.exe`：~`372 MB → 11.29 MB`（`11,833,856` B），安装包由 NSIS 同目录旁挂 `Octop-windows-amd64.zip`；
   - `wails3 task package` 打包耗时：~`125～150s → 6.6s`。
3. **功能与回归验收**：全新安装、断网首启、热启动、飞书通道加载、覆盖升级与卸载清理均验证通过。至此 **003 计划阶段一与阶段二全部结项**。

---

## 5. 测量与验收纪律

1. 所有前后对比严格执行 [measure-startup.md](../runbooks/measure-startup.md)：必须在**安装包产物**（非开发构建）下测试，完整记录 `VERSION.txt`（`octop_version` + `build_id`）、火绒进程状态、Defender 实时防护状态、开机时长与冷/热缓存条件。
2. 每一档指标坚持**同条件 3 次取中位**，禁止用热态数字代替冷态分析，也禁止跨机器/跨条件直接对比秒数。
3. 每个阶段落地并出包复测后，同步把新的分段数字与状态说明回填至 [startup.md](../architecture/startup.md)。

---

## 6. 明确不做清单（避免重踩历史坑）

- **不重开「壳内嵌前端 + Go 反代」**（[ADR 003](../adr/003-no-ui-skeleton.md)）：Wails v3 `AssetServer` 不支持 WebSocket（直接回 501），且维护双份前端产物与 11 处 WS 入口收益远小于复杂度。
- **不重做已实测失败/撤销的历史方案**：
  - 全量 `compileall`（[002-startup-speed.md](../archive/v0.1b/002-startup-speed.md) b10 证明 67.9k 文件压垮解压，首启反退化至 6 分 35 秒）；
  - O5 安装期预热（[008-o5-install-prewarm.md](../archive/v0.1b/008-o5-install-prewarm.md) 证明只是把等待搬家到安装阶段，对重启冷启零收益）；
  - 方案 A 只发 `.pyc` 与全量删磁盘源码的 B1 方案（[ADR 001](../adr/001-zip-runtime.md) 已证明全量删磁盘会破坏 skill 子进程与包数据文件读取；仅 `lark_oapi` 作为纯飞书 SDK 在 S6 做定向单包 zip 豁免，其余第三方包完整保留磁盘源码）；
  - 删 `uv.exe` 或 `googleapiclient/discovery_cache`（[007-zip-runtime.md](../archive/v0.1b/007-zip-runtime.md) §3.1 已查证为功能必需文件）。
- **不做 O6 三大模型 SDK（`anthropic`/`openai`/`google`）跨包懒加载**：目前三者均已收纳进 `packages/modules.zip`，继续大面积拆分极易产生上游合并冲突，收益已大幅收窄。
- **Windows 代码签名**：属于外部批量分发前置投入（见 [002-office-agent-roadmap.md](002-office-agent-roadmap.md) §2.6），虽可根本消除未签名进程与子进程逐文件扫描惩罚，但本计划聚焦零证书依赖的代码/构建层加速，不阻塞阶段一落地。
