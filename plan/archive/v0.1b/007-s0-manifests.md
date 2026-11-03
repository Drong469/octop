# 007-S0 · 三张清单与可行性实测

> 状态：S0 完成（2026-10-27）。判定**通过**，可进 S1。
> 上游：`007-zip-runtime.md`（B2 形态：只加速读取，磁盘不删）
> 测量对象：本机已装绿包 **b18**（`~/.octop/portable`，packages 29,547 文件）

## 0. 结论

| 项 | 结果 |
|---|---|
| 需要改代码的位置 | **1 处**（`desktop/portable/templates/launch.py` 的 `_bootstrap()`），判定线 ≤3 通过 |
| zip 档 vs 磁盘档（冷态，全量候选包） | **3.96s vs 54.57s，13.8×**，远超"≤1/2"的放弃线 |
| 全量启动路径能否从 zip 加载 | 能。`octop.cli.main` / `octop.launch` / `octop.infra.server` / `octop.api.app` 全部成功 |
| 新发现的风险 | 1 条：命名空间包必须在 zip 里补空 `__init__.pyc`（R11），已实测可行 |

## 1. 测量环境（必须写明，缺一项数字就不可比）

| 项 | 值 |
|---|---|
| 机器 | 开发机（本机），Windows，已装 b18 绿包 |
| 火绒 | 运行中：`HipsDaemon` 6972、`HipsMain` 4664、`HipsTray` 7652 |
| Defender | `RealTimeProtectionEnabled=True`、`AMRunningMode=Normal` |
| 二进制 | 已存在多日，非首次出现 |
| Python | 绿包自带 `runtime/python.exe` 3.12.12 |

**火绒的缓存粒度按路径**：同一份文件复制到新路径后会被重新扫描（实测副本首轮 26.0s，原路径第二轮 1.2s）。所以所有"冷态"数据都用新路径副本或新建归档，这一点比 b19 之前的测量更可靠。

## 2. 清单 A：可入 zip 的包（60 个）

**口径差异要先说清**：本文的模块集合来自 b18 绿包里 **5,147 个**启动路径 pyc 反推（这批 pyc 由 `compile_boot_path.py` 编译，含 `OctopServer.start()/stop()` 期间加载的模块）。
007 §2 写的是 4,156，与本次差 991，两次统计口径未查清。但可入 zip 的比例一致（67.7% vs 70%），不影响结论。

判定规则（硬规则，不靠体积排名）：包内**无** `.pyd`/`.dll`、**不含**非文档数据文件、代码**无** `__file__` 读数据 / `importlib.resources` / `pkg_resources`。且排除全部 `octop*` 自有包。

| 包 | 启动模块 | .py 文件 | 磁盘体积 |
|---|---|---|---|
| `anthropic` | 1250 | 1267 | 6.6MB |
| `openai` | 1026 | 1252 | 8.6MB |
| `langsmith` | 136 | 302 | 4.6MB |
| `langchain_core` | 121 | 181 | 4.4MB |
| `ldap3` | 101 | 111 | 3.2MB |
| `langgraph` | 90 | 119 | 3.1MB |
| `mcp` | 83 | 110 | 1.5MB |
| `pydantic` | 78 | 105 | 3.4MB |
| `rich` | 55 | 100 | 1.9MB |
| `langgraph_sdk` | 42 | 45 | 1.4MB |
| `fastapi` | 39 | 48 | 1.3MB |
| `langchain` | 32 | 40 | 1.2MB |
| `httpcore` | 31 | 31 | 0.6MB |
| `uvicorn` | 29 | 40 | 0.4MB |
| `starlette` | 24 | 34 | 0.5MB |
| `httpx2` | 24 | 30 | 0.7MB |
| `httpx` | 23 | 23 | 0.6MB |
| `pydantic_settings` | 22 | 22 | 0.5MB |
| `pyasn1` | 22 | 32 | 0.8MB |
| `apscheduler` | 21 | 39 | 0.4MB |
| `requests` | 18 | 19 | 0.5MB |
| `filetype` | 15 | 16 | 0.2MB |
| `requests_toolbelt` | 15 | 34 | 0.2MB |
| `bs4` | 14 | 15 | 0.8MB |
| `attr` | 13 | 13 | 0.4MB |
| `tenacity` | 11 | 12 | 0.2MB |
| `h11` | 11 | 11 | 0.2MB |
| `jwt` | 11 | 12 | 0.2MB |
| `docstring_parser` | 9 | 9 | 0.2MB |
| `josepy` | 9 | 10 | 0.2MB |
| `langchain_mcp_adapters` | 8 | 8 | 0.1MB |
| `jmespath` | 8 | 8 | 0.1MB |
| `wcmatch` | 7 | 10 | 0.3MB |
| `argon2` | 7 | 8 | 0.1MB |
| `soupsieve` | 7 | 7 | 0.3MB |
| `attrs` | 6 | 6 | 0.0MB |
| `OpenSSL` | 5 | 7 | 0.4MB |
| `aiohappyeyeballs` | 5 | 5 | 0.0MB |
| `httpx_sse` | 5 | 5 | 0.0MB |
| `aiosqlite` | 5 | 10 | 0.1MB |
| `idna` | 5 | 10 | 0.4MB |
| `sse_starlette` | 4 | 4 | 0.1MB |
| `tzlocal` | 4 | 5 | 0.1MB |
| `python_multipart` | 4 | 4 | 0.2MB |
| `pyrfc3339` | 4 | 4 | 0.0MB |
| `typing_inspection` | 3 | 3 | 0.1MB |
| `sniffio` | 3 | 5 | 0.0MB |
| `scalar_fastapi` | 2 | 2 | 0.0MB |
| `packaging` | 2 | 20 | 0.4MB |
| `annotated_doc` | 2 | 2 | 0.0MB |
| `langchain_protocol` | 2 | 2 | 0.0MB |
| `distro` | 2 | 3 | 0.1MB |
| `bracex` | 2 | 3 | 0.1MB |
| `annotated_types` | 1 | 2 | 0.0MB |
| `typing_extensions` | 1 | 1 | 0.2MB |
| `aiosignal` | 1 | 1 | 0.0MB |
| `six` | 1 | 1 | 0.0MB |
| `jsonpointer` | 1 | 1 | 0.0MB |
| `jsonpatch` | 1 | 1 | 0.0MB |
| `markdownify` | 1 | 2 | 0.1MB |

合计：**3,484 个启动模块（占 5,147 的 67.7%）**、4,228 个 `.py`。
编译后 4,228 个 pyc + 8 个注入的 `__init__.pyc` = **4,236 个 zip 条目**，raw 29.5MB、**zip 12.9MB**（deflate level 6）。

## 3. 清单 B：必须留盘（1,663 个启动模块）

### 3.1 自有代码（748）

| 包 | 启动模块 |
|---|---|
| `octop` | 513 |
| `octop_harness` | 132 |
| `octop_memory` | 52 |
| `octop_browser` | 35 |
| `octop_gateway` | 16 |

规则：所有 `octop*` 一律留盘，即使某些包当前没有任何 `__file__` 用法（`octop_memory`、`octop_gateway` 就是这种）。理由是自己代码随时可能新增路径计算，不给自己埋雷。

### 3.2 含二进制（339，29 个包）

`numpy` 82、`cryptography` 55、`google` 47、`aiohttp` 36、`websockets` 35、`yaml` 17、`PIL` 9、`yarl` 7、`charset_normalizer` 7、`httptools` 5、`watchfiles` 5、`psutil` 4、`tiktoken` 4、`propcache` 3、`multidict` 3、`win32` 3、其余 13 个包各 1~2。

规则：包内任意 `.pyd`/`.dll` 即整包排除。

### 3.3 非自有、非二进制（576，23 个包）

| 包 | 启动模块 | 留盘原因 |
|---|---|---|
| `docx` | 94 | `templates/*.docx` 等 23 个数据文件，按 `__file__` 拼路径 |
| `botocore` | 73 | `cacert.pem` + `data/*.json(.gz)` |
| `psycopg` | 73 | `pq/_pq_ctypes.py` 用 `__file__ + "i"` 找 `.pyi`（ctypes 路径） |
| `deepagents` | 52 | 仅文档字符串提到 `__file__`，**可释放**，保守起见暂留 |
| `langchain_aws` | 39 | `data/profile_augmentations.toml` |
| `opentelemetry` | 34 | `sdk/_configuration/schema.json` |
| `anyio` | 33 | 读的是 `__main__.__file__`（子进程脚本），**可释放** |
| `urllib3` | 30 | `contrib/emscripten/*.js`，**可释放** |
| `boto3` | 26 | `data/*/resources-*.json` |
| `langchain_openai` | 17 | `data/profile_augmentations.toml` |
| `langchain_anthropic` | 15 | 同上 |
| `pygments` | 14 | `unistring.py` 在 **import 时** `open(__file__)`，必然失败 |
| `langchain_google_genai` | 13 | `data/profile_augmentations.toml` |
| `click` | 13 | 仅 `pkg_resources` 提及，**可释放** |
| `dateutil` | 12 | `zoneinfo/dateutil-zoneinfo.tar.gz` |
| `jsonschema` | 10 | 只有测试/基准数据，**可释放** |
| `acme` | 9 | 只有 `_internal/tests/testdata`，**可释放** |
| `referencing` | 6 | 只有测试数据，**可释放** |
| `dotenv` | 4 | 读 `__main__.__file__`，**可释放** |
| `tzdata` | 3 | 605 个 `zoneinfo/*` 数据，无系统 tzdata 时必需 |
| `certifi` | 2 | `cacert.pem` |
| `jsonschema_specifications` | 2 | `schemas/**/metaschema.json` |
| `langchain_text_splitters` | 2 | `xsl/converting_to_header.xslt` |

标"可释放"的合计 127 个模块（deepagents 52 + anyio 33 + click 13 + jsonschema 10 + acme 9 + referencing 6 + dotenv 4），占 5,147 的 2.5%。本轮**不释放**：多一次验证不值得。

## 4. 清单 C：子进程调用点（8 处，B2 下不阻断）

| 文件 | 用途 | B2 下 |
|---|---|---|
| `api/routers/channels.py:814,961` | 跑 `bot_creators` 脚本建机器人 | 子进程读磁盘源码，正常 |
| `api/routers/update.py:402` | 自更新后 `os.execv` 重启自身 | 继承同一 `sys.path` 构造，正常 |
| `infra/gateway/bot_creators/feishu_runner.py:36` | 飞书机器人创建脚本 | 正常 |
| `infra/desktop/setup.py:811` | 桌面端构建依赖 | 正常 |
| `infra/setup/self_update.py`（6 处） | pip/uv 安装器 | 正常；**注意 `bin/uv.exe` 不可删**（008 §3.1） |
| `infra/setup/service.py` | 装系统服务 | 正常 |
| `infra/utils/runtime_packages.py` | 运行时装包 | 正常 |
| `experts/.../wechat_publish.py:993` | 专家脚本调子脚本 | 正常 |

agent 现场生成的 skill 脚本不在此表（无法枚举），这也正是 B2 保留磁盘源码的核心理由。

## 5. 实测

### 5.1 `UNCHECKED_HASH` pyc + zipimport（R10）

`compile_boot_path.py` 产的是 unchecked hash pyc。放进 zip 后直接可用，`anthropic.__file__` = `...\modules-full.zip\anthropic\__init__.pyc`，版本号读取正常（`anthropic 0.125.0`、`openai 2.44.0`）。**不需要改成 timestamp 模式。**

### 5.2 命名空间包（R11，新发现）

zipimport **不认**没有 `__init__.py` 的目录，直接 `ModuleNotFoundError`。第一次全量打包时死在 `langgraph.store`。

必须给每个"含编译产物的目录"补一个空 `__init__.pyc`。本次注入 8 个：

```
anthropic/_decoders
anthropic/lib/_parse
langgraph                     ← 5 个分布共用（langgraph / checkpoint / prebuilt / postgres / sqlite）
langgraph/cache
langgraph/checkpoint
langgraph/store
langsmith/_internal/otel
langsmith/integrations
```

注意 `langgraph` 顶层本身就没有 `__init__.py`，是跨分布共享的命名空间包。注入后变成 regular package，`__path__` 只指向 zip 内。当前所有子模块都在同一个 zip 里，实测可访问；但如果将来某个 `langgraph-*` 分布单独留在磁盘，会被遮蔽。S1 要在打包脚本里加断言：注入过 `__init__` 的顶层包，不得有任何子目录被排除在 zip 之外。

### 5.3 冷/热对比（火绒运行中）

**单包组**：`anthropic` + `openai`（4,805 文件、2,519 pyc、zip 3.7MB）

| 条件 | 磁盘 | zip |
|---|---|---|
| 冷（新路径副本） | 36.29s / 26.04s（两份副本） | 1.44s（新归档首读） |
| 热 | 1.20s / 1.21s | 1.63~1.71s |

**全量组**：60 个候选包（7,799 文件、4,228 pyc、zip 12.9MB），加载 `octop.cli.main` + `octop.launch` + `octop.infra.server` + `octop.api.app`

| 条件 | 磁盘 | zip |
|---|---|---|
| 冷（新路径副本） | **54.57s** | **3.96s** |
| 热 | 3.80s / 3.92s | 3.86s / 4.13s |

结论：
- 冷态 **13.8×**，与单包组一致，不是个别包的特例
- 热态 zip 慢 0.1~0.3s（解压开销），与 008 的 +0.6s 同向
- **12.9MB 的 zip 首次读取没有被深度扫描**（冷 3.96s ≈ 热 3.86s），R8 在本体量下不成立；完整交付包会更大，S4 复测

### 5.4 对 007 §3 预期的修正

007 里写"火绒后端 74s → 35~40s"，按本次数据可以更准：

`74s = 20.9s 真实启动 + 53s 防护`。候选包 7,799 文件的扫描成本实测 50.6s（54.57 − 3.96），已经占掉 53s 里的大部分。剩下 1,663 个留盘模块仍要扫，按 4.5~12ms/模块估 7~20s。

所以合理预期 **74s → 30~40s**，首启 **125s → 80~90s**。007 表里的 35~40s 落在区间内，不必再改。**主收益仍是"重启后第一次"**。

## 6. 判定

| 判定线 | 结果 |
|---|---|
| 三张清单里"需要改代码"≤ 3 处 | **1 处**（`templates/launch.py` 加 zip 前置 + 不存在则跳过） |
| zip 档 import ≤ 磁盘档 1/2 | **通过，13.8×** |

**进 S1。**

## 7. 复现方法

脚本在 `%TEMP%\s0\`（临时，未入库；S1 会把同样的逻辑写成正式打包脚本）：

| 脚本 | 作用 |
|---|---|
| `collect.py <packages> <out.json>` | 反推启动期模块 → 按包分类（candidate / review / binary） |
| `fullzip.py`（`MODE=build`） | 按清单编译 legacy 布局 pyc、补空 `__init__.pyc`、打包 zip |
| `fullzip.py`（`MODE=run`，`WHERE=zip/disk`、`ZIP_PATH`/`DISK_DIR`） | 加载启动路径并计时 |
| `prep_cold.py` | 把候选包复制到新路径，制造"火绒冷态" |

## 8. S1 要落的事

1. `desktop/portable/zip_modules.py`：读名单 → 编译 legacy pyc → 补命名空间 `__init__.pyc` → 打 `packages/modules.zip` → 输出对账（条目数必须等于包内文件数 + 注入数）
2. 名单不写死：从 `prune_vendor.py` / `compile_boot_path.py` 的启动探针生成，避免升级依赖后名单过期
3. `templates/launch.py`：`zip 存在 → sys.path.insert(0)`，不存在静默跳过
4. 打包脚本里加断言：注入过 `__init__` 的包，其所有子目录都必须在 zip 内
