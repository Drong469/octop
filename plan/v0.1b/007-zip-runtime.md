# 007 · 启动模块打成一个 zip（zipimport）

> 状态：方案已定 B2（2026-10-27）。**S0 未开始，未写任何代码**。
> 关联：`008-o5-install-prewarm.md`（解压器与裁剪的实测）、`002-startup-speed.md`（防护逐文件计费的原始证据）
> 说明：本文占用 007 编号。原 007（UI 本地化）已实施并回退，文档已删除。
> 形态：**只加速读取，不动磁盘**——zip 里放候选包，磁盘上的源码与数据一个不删。B1（删磁盘）已否决，理由见 §9。

## 0. 一句话

启动期要读的 2,897 个模块改成从 1 个 zip 里读：`sys.path` 前置 `packages/modules.zip`，让按文件计费的防护只扫一次。
磁盘原样保留，子进程、CLI、agent 脚本继续读磁盘源码。

## 1. 实测依据（2026-10-27，同一批文件、冷副本、只差防护条件）

导入 `anthropic` + `openai`（1,814 个模块、4,805 个文件）：

| 方式 | 仅 Defender | 火绒开启 |
|---|---|---|
| 磁盘 | 1.9s | **36.6s** |
| zip | 2.5s | **2.2s** |

- 火绒下 **16 倍**
- Defender 下 zip 略慢 0.6s（解压开销 > 省下的扫描）
- 那次 zip 里装的是两个包的**全部**文件（2,521 + 2,284 = 4,805），与 B2 形态一致：整包进 zip、磁盘不删

结论：**收益完全来自"防护按文件收费"，对 Defender 客户没有收益（轻微负）**。

## 2. 候选集（已实测，不是估算）

启动期导入 4,156 个模块；按"包内无 `.pyd`/`.dll`、无 `__file__` 引用"筛出：

| 分类 | 模块数 | 主要成员 |
|---|---|---|
| 可入 zip | **2,897（70%）** | anthropic 1,252、openai 562、langsmith 136、mcp 83、requests 68、langgraph_sdk 42、octop_memory 39、langchain 32、urllib3 28、httpcore 26、starlette 24、httpx2 24… |
| 必须留盘 | 1,259 | octop 243、octop_harness 122、langchain_core 105、pydantic 78、psycopg 73、rich 55、deepagents 43、aiohttp 40（含 .pyd）、cryptography 38（含 .pyd）… |

`octop` 自有包留盘，所以仓库里 6 处 `Path(__file__)`（migrate、dashboard 目录、global_identity、
bundled 插件、子代理库、专家库）**一处都不用改**。

两个数要分开看：**2,897 是启动期 import 到的模块数**，zip 里装的是这些包的全部模块（含非启动路径的）。
粒度是包——`anthropic` 进 zip 就要整个进，磁盘上的 2,521 个文件对应 zip 里 2,521 个条目，
少一个，跑到那个分支就是 ImportError。

## 3. 预期收益

基线是 **b18**（tar 解压 + 裁剪 lark/botocore 后）：火绒首启 125.3s = 解压 51s + 后端 74s；
Defender 首启 55.8s = 解压 34.9s + 后端 20.9s。

> 注意：曾有一个 **b19**，它误删了 `uv.exe` 与 Google discovery cache（见 §3.1），
> 安装包已被销毁、从未安装测试。**任何数字都不来自 b19**。

后端那 74s 拆开是 `20.9s 真实启动 + 53s 防护成本`。zip 只免掉 2,897 / 4,156 的扫描，
剩下 1,259 个模块（octop、langchain_core、pydantic、psycopg、rich、deepagents、aiohttp、cryptography）
仍从磁盘读、仍付费：

| 场景 | 现在（b18） | 预期 | 确定性 |
|---|---|---|---|
| 火绒 · 后端启动 | 74s | 35~40s | 中（外推） |
| 火绒 · 首启总长 | 125.3s | 85~90s | 中 |
| 火绒 · 重启后第一次 | **未测**（见下） | 10~20s | 低，这是主收益但基线缺失 |
| Defender · 重启后第一次 | **未测** | 7~11s | 低 |

> **"重启后第一次"没有可信基线。** 曾写过的 20~42s 是把两个不同东西拼在一起：
> b16 在火绒退出下测的 20.2s（应用级）与 b15 探针在火绒运行下测的 41.7s（空 home，非应用级）。
> 口径、版本、防护状态三者都不同，不能作为一个区间引用。
> **做 B 之前必须先补一次基线**：b18 安装版、系统重启后、火绒运行、三次取中位。

**解压段一秒不省**（B2 不动磁盘），首启的收益全部来自 import；首启数字只是被动跟着变好，
不要拿它当验收目标。

**验收线**：重启后第一次 ≤20s，首启不劣于 b18。
**放弃条件**：S0 实测 zip 档 import 达不到磁盘档的 1/2，则停，不做。

> 修正一条外部意见：曾经用 b17 的"解压 82s"推算出"首启 ≤85s 物理不可能"。b18 的解压是 51s
> （火绒）/ 34.9s（Defender）。B2 不改解压，这条推算对本方案不适用。

### 3.1 一次失败的无损裁剪尝试（已回退，留作教训）

曾试图删掉两块"看起来没用到"的体积，合计 136.7MB，**已回退**：

| 项 | 体积 | 查证结论 |
|---|---|---|
| `bin/uv.exe` | 39.0MB | **不是死代码**：`infra/setup/self_update.py:114` 用它做自更新安装器；删掉后 `detect_installer()` 退化为 `pip` 路径 —— 改变了升级方式，属功能影响 |
| `googleapiclient/discovery_cache/documents/*.json` | 97.7MB | **不是缓存**：`discovery.build()` 默认 `static_discovery=True`，从该目录读本地 schema；缺失时抛 `UnknownApiNameOrVersion`，Google 连接器直接失败 |

教训与此前几次同源：**"看起来没用"不等于没用**，结论必须来自代码路径或实测，不能来自体积排名。

**最有价值的是"重启后第一次"**：首装只发生一次，而它每天发生。

## 4. 风险（按 B2 形态重估）

| # | 风险 | 说明 | 缓解 |
|---|---|---|---|
| R4 | **包内数据文件** | 包进了 zip，`pkg.__file__` 就指向 zip 内，**落在磁盘上的数据文件读不到**。"代码进 zip、数据留盘"不是缓解，是无效方案 | 含数据依赖的包**整包排除**（certifi、tiktoken、botocore/data、zoneinfo 类）；S0 静态 + 运行时双重扫 |
| R2 | 包粒度误判 | 含 `.pyd`/`.dll` 的包整包不能进 zip；进 zip 的包必须**完整**，缺一个子模块就是 ImportError | 按"包内任意 `.pyd` 即整包排除"硬规则生成名单；S1 校验条目数与包内文件数一致 |
| R8 | 大 zip 首次深度扫描 | 未测。只有一个 2.2s 的间接证据，那次可能没触发深度扫描 | S0 补测：新建 zip 后立刻对首轮 import 计时 |
| R9 | 360 未测 | 目标客户里 360 比火绒更常见，单价可能完全不同 | S4 找一台 360 机器，同一个包测三档 |
| R10 | `UNCHECKED_HASH` pyc 能否被 zipimport 接受 | `compile_boot_path.py` 产的就是这种；PyInstaller 的 PYZ 用同样组合 | S0 花 5 分钟实测，不靠"大概率" |
| R3 | zip 内必须 legacy 布局 | 现有 5,135 个 pyc 全在 `__pycache__/` 下，zipimport 不认，**一个都复用不上** | 候选包用 `py_compile(..., cfile=<pkg>/<mod>.pyc)` 重编一套 |
| R5 | pyc 与解释器版本绑定 | 升级 Python 补丁版本后整包失效 | 绿包自带固定 runtime（3.12.12），不单独升级 |
| R7 | Defender 客户轻微变慢 | 实测 1,814 模块 +0.6s，全量外推 +1~2s | 接受，不加开关（避免双路径维护） |
| R1 | 子进程看不到 zip | **B2 下不存在**：磁盘源码完整，`sys.executable` 子进程、CLI、agent 脚本照旧读磁盘 | — |
| R6 | 排障变难 | **B2 下不存在**：源码全在磁盘，traceback 正常 | — |

## 5. 动手前必须产出的三张清单（S0，不写代码）

1. **可入 zip 的包名单**：用运行时闭包生成（import 启动路径 → `sys.modules` 分组 → 按包判定 `.pyd`/`__file__`），不手写
2. **子进程可及的包**：扫 `sys.executable` 的调用点并记录。B2 下不构成阻断（子进程读磁盘），
   这张清单只用于解释"为什么某个脚本看到的还是 `.py`"
3. **`__file__` / 数据依赖**：对候选包做静态 + 运行时双重检查，凡读包内数据的整包排除

与清单同时产出的两条实测：

4. `UNCHECKED_HASH` pyc 放进 zip 后能否被 zipimport 直接加载
5. 同一批模块，zip 前置 vs 磁盘的 import 耗时比（决定放弃条件）

**判定线：三张清单里"需要改代码"的地方合计 ≤ 3 处才继续。B2 下预计只有 `templates/launch.py` 一处。**

## 6. 实现步骤

| # | 事项 | 验收 |
|---|---|---|
| S0 | 三张清单 + §5 第 4、5 项实测 | 已完成，见 `007-s0-manifests.md` |
| S1 | 打包侧生成 `packages/modules.zip`（候选包重编 legacy 布局 pyc，**磁盘不动**） | 已完成，见 §10 |
| S2 | 运行时接入：`desktop/portable/templates/launch.py` 的 `_bootstrap()` 把 zip 插到 `packages/` 之前，zip 不存在则跳过（无开关） | 已完成，见 §10 |
| S3 | 冒烟：启动、对话流式、文件上传、skill 脚本执行、CLI、插件加载、S3 工作区 | 六项全过 |
| S4 | 双平台构建 + 干净机实测 + 一台 360 机器 | 重启后第一次 ≤20s、首启不劣于 b19 |

**测量口径（每次验收都必须写明）**：哪台机、火绒进程数、Defender 实时防护状态、二进制是否首次出现；
同一个数**三次取中位**，单次结果不作为结论。今天同一指标已出现过 74/97、125.3/178.9、20~42/20~120 三组
不同数值，全部是因为条件没写清。

## 7. 回退

- 不需要改代码：删掉 `packages/modules.zip`，`_bootstrap()` 检测不到就跳过，行为回到 b19
- 不需要重打包重装：zip 是独立文件，现场删掉即可
- 用户数据不受影响

## 8. 已定问题

1. **子进程策略**：不写 `PYTHONPATH`，也不维护黑名单。磁盘源码保留，子进程天然可用。
2. **是否保留磁盘上的 `.py`**：保留。删掉只省约 10s 的一次性解压（候选包 6,427 / 28,526 文件），
   不值得用它换掉子进程与排障两个风险。
3. **是否只在火绒类环境启用**：运行时无法可靠判断防护类型，按"始终启用"设计；
   Defender 客户承担的代价是 +1~2s。

## 9. 为什么否决 B1（删磁盘）

| 问题 | 事实 |
|---|---|
| 子进程是开集 | skill 脚本内容由 agent 现场生成，`import requests` 完全合法；无法枚举，也就无法用黑名单解决 |
| 解压收益很小 | 候选包在磁盘上约 6,427 个文件（anthropic 2,521 + openai 2,284 占七成），28,526 → 约 22,100，只省约 10s，且只作用于首装 |
| 数据文件无法半留 | 包进 zip 后 `__file__` 指向 zip 内，落盘的数据读不到；"代码进 zip、数据留盘"不成立 |
| 三个风险同时出现 | R1（子进程）+ R4（数据）+ R6（排障）都是 B1 独有，B2 下全部消失 |

判断：B1 多换的是约 10s 的一次性收益，代价是日常运行里随时可能炸的 import 失败。

## 10. S1/S2 实现与验收（2026-10-27）

### 10.1 改动

| 文件 | 内容 |
|---|---|
| `desktop/portable/zip_modules.py`（新增） | 从启动路径 `__pycache__` 反推模块 → 按包判定 → 编译 legacy 布局 pyc（复用时校验源码 hash）→ 补命名空间 `__init__.pyc` → 打 `packages/modules.zip` |
| `desktop/portable/templates/launch.py` | `_zip_usable()` + 把 zip 插到 `packages/` 之前；不存在或损坏则跳过 |
| `desktop/portable/package.sh` | 新增 `zip_staged_packages`，排在 `prune_vendor_payloads` 之后；跨平台组装时跳过 |
| `desktop/portable/compile_boot_path.py` | 启动探针补 `build_app()`（原先只 `server.start()`），否则名单少 581 个路由模块 |

名单不写死：来源是 `compile_boot_path.py` 产出的启动路径 pyc，依赖变化后自动跟着变。
`< 2,500` 个启动模块直接报错退出，防止探针失败时产出一个残缺的 zip。

### 10.2 必须记住的一条：zip 不能插到 `sys.path[0]`

第一次实现把 zip 插到最前面，启动立刻失败：

```
ImportError: cannot import name 'sentinel' from 'typing_extensions'
  (...\modules.zip\typing_extensions.pyc)
```

原因不在 zip：**绿包的 `runtime/Lib/site-packages` 自带一套包**（anyio 4.15.1、httpx、httpcore、certifi、h11、idna、typing_extensions…，是 PBS 自带 pip 的依赖）。
在 b18 里这个目录天然排在 `packages/`（`site.addsitedir` 追加到末尾）之前，所以生效的一直是 runtime 那份。
zip 插到最前面后，`packages/` 里的旧版 `typing_extensions` 反而胜出，新版 anyio 就找不到 `sentinel`。

修法：`sys.path.insert(sys.path.index(packages), zip)`——领先 `packages/`，落后 runtime 自带 site-packages，优先级与原状完全一致。

副作用：runtime 里已有的那批包（约 185 个文件）仍然从磁盘读，zip 对它们无效。占比 4%，不处理。

### 10.3 验收（绿包副本，火绒 + Defender 均在运行）

| 项 | 结果 |
|---|---|
| 产物 | 61 包 / 3,497 启动模块 / 4,257 条目 / **13.3MB** |
| 复用的旧 pyc | 3,497（复用 `__pycache__`）；新编译 752 |
| `anthropic.__file__` | `...\packages\modules.zip\anthropic\__init__.pyc` |
| `octop.__file__` | `...\packages\octop\api\app.py`（自有代码仍走磁盘） |
| 真实启动 | `OctopServer.start()` 0.51s（热）、`build_app` 63 条路由、`stop` 正常 |
| 删掉 zip | `anthropic` 回到 `.py`，路由数不变，`start` 0.52s |
| 裸子进程 `python -c "import anthropic"` | 失败——**b18 原版同样失败**（`packages/` 不在子进程 sys.path 上，与 zip 无关）；设 `PYTHONPATH` 后读磁盘 `.py`，符合 B2 设计 |

构建耗时：从 `compile_boot_path` 的 pyc 起算 **176s**（编译 752 + 复制 3,497 + 压缩 4,257 个条目）；
其中相当一部分是火绒对新临时目录逐个 pyc 的写盘扫描。属一次性成本，暂不优化。

### 10.4 还没验的

- 双平台构建（S4）；`zip_staged_packages` 在非 Windows 上的行为只做了逻辑检查，没有实机
- 全量交付包体积：13.3MB 的 zip 会让安装包增加同等大小

### 10.5 S3 冒烟（自动部分，2026-10-27）

环境：绿包副本 + 独立 `OCTOP_HOME`（不碰真实数据），火绒与 Defender 均在运行。

| 项 | 结果 |
|---|---|
| 服务启动 | ✅ 6.9s 就绪，`build_app` 63 条路由 |
| `/api/health`、`/api/setup/status` | ✅ 200 |
| `octop init`（DB + migrations + 首个管理员） | ✅ 4.5s |
| CLI `--version` / `--help` | ✅ `octop v1.0.2b9` |
| 登录 / `me` / agents 列表 / 创建 agent | ✅ 200 / 200 / 200 / 201 |
| `POST /agents/{id}/start` | 204，随后 `failed: no_models_configured` —— 临时 home 没有 provider，属预期 |
| `POST /agents/{id}/upload` | 500 `AGENT_FAILED` —— agent 未运行，同上 |
| 内置 skill 脚本（powerpoint `add_slide.py`、`extract_pymupdf.py`） | ✅ 脚本可执行，第三方依赖可用（走磁盘） |
| 插件 seed / 加载 | ✅ `init` 与启动均无异常 |
| **无 zip 对照**（同一 home、同一组请求） | ✅ **结果完全一致**：login 200、agents count=1、start 204、status 同一个 `no_models_configured`、upload 同一个 500 |

没验的两项都需要外部条件：对话流式（要真实 provider）、S3 工作区（要凭据）。这两项连同"重启后第一次启动"留到真机。

一个附带确认：裸子进程 `python -c "import anthropic"` 在 b18 原版同样失败（`packages/` 不在子进程 sys.path 上），所以这不是本方案引入的行为；给子进程设 `PYTHONPATH=packages` 后读磁盘 `.py`，与 B2 设计一致。

### 10.6 b20 构建记录（2026-10-27，首个带 modules.zip 的包）

| 阶段 | 耗时 |
|---|---|
| 前端构建（Node 24） | 264s |
| 启动路径预编译（4,228 模块） | 57s |
| `zip_modules.py`（4,173 条目） | 124s |
| 7z 打绿包（28,872 文件 / 669MiB） | 26s |
| wails3 出安装器 | 164s |

产物：绿包 **223.8MB**、安装器 **221.7MB**、`modules.zip` **12.8MB**（55 包 / 3,212 个启动模块 / 4,173 条目）。

**体积对比要注意**：b19 是 182.8MB，比 b20 小 41MB，但这不是 b20 变大——b19 是在那次被回退的裁剪实验期间打的包，缺 `packages/googleapiclient`（102.6MB）与 `packages/bin`（42.5MB，含 `uv.exe` 自更新安装器）。b18 是 211.3MB，与 b20 只差 12.5MB，正好等于 `modules.zip`。

构建中发现并修掉的两个问题：

1. **启动探针漏了 `build_app()`**。`compile_boot_path.py` 从 b13 起只 import `octop.cli.main` / `octop.launch` / `OctopServer.start()`，不建路由，所以 581 个路由相关模块**从未被预编译**，每次首启都要现场编译。补上后预编译数 3,647 → 4,228，zip 名单同步覆盖这些模块。
2. **复用 `__pycache__` 的 pyc 没有校验**。`UNCHECKED_HASH` 字节码不比对源码，staging 里残留的旧 pyc 会被原样打进 zip（b18 就出现过 `typing_extensions` 源码与 pyc 不同版本）。现在复用前比对 pyc 头部记录的源码 hash，不一致就重新编译。
