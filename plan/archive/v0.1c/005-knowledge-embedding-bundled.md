# 005 · 知识库嵌入模型内置（免下载）

**状态：** 已实现并出包，amd64 已验证；arm64 **暂缓**（无实机，2026-11-23 结项决定）
**关联：** ADR 008（`plan/adr/008-embedding-model-bundled.md`）；台账 R29

## 1. 背景

反馈：启用知识库要用户自己下载嵌入模型，对普通用户太重。

核对代码后，问题比反馈更重：启用本地 ONNX 嵌入要同时满足两件事，**两层都依赖外网**——

1. 运行依赖 `fastembed` / `onnxruntime` 不在绿包里，首次启用走运行时 `pip install`；
2. 模型权重（92MB–1.2GB）从 COS / huggingface.co / hf-mirror 三源下载。

因此脱网或只能上内网的客户机上，本地 ONNX 知识库现在**不可用**，不是「多点一次下载」。

## 2. 已核对的事实

| 事实 | 位置 |
|---|---|
| 绿包依赖由 `uv export --frozen`（不带 extra）生成，`local-embedding` 不在其中 | `desktop/portable/package.sh::assemble_one`、`desktop/portable/vendor-wheels.sh::vendor_one` |
| 本机绿包内不存在 `fastembed` / `onnxruntime`，`~/.octop/embedding_models` 也不存在 | 实测 `~/.octop/portable/packages/` |
| 首次启用会尝试运行时 pip 装依赖 | `infra/agents/providers/onnx_service.py::ensure_local_embedding_deps` |
| 模型下载走 COS / HF / hf-mirror 三源竞速 | `infra/agents/providers/onnx_download.py::build_download_candidates` |
| 缓存是 HF 快照布局 `models--<repo>/snapshots/cos-mirror/`，`refs/main` 写裸 revision（不能带换行） | 同上 `::hf_cache_snapshot_dir`、`::heal_hf_cache_refs` |
| 「已下载」判定只看目录里有没有可读 `*.onnx` | `onnx_service.py::_cache_has_onnx_weights`、`::is_model_downloaded` |
| 未下载时前端直接拦住保存 | `dashboard/src/pages/KnowledgeBases/index.tsx::saveFeature` |
| 后端未就绪报 `KNOWLEDGE_PREREQUISITES_FAILED` | `api/routers/knowledge_bases.py::_map_knowledge_error` |
| 运行期前置条件不满足时检索静默返回空串，用户只感知「没检索到」 | `infra/knowledge/retrieve.py::retrieve_context` |
| 换嵌入模型或其后端会自动把 `embedding_dim` 置 0 并重建全部索引 | `api/routers/knowledge_bases.py::put_feature` → `infra/knowledge/jobs.py::reindex_all_documents` |
| 桌面壳启动时传 `OCTOP_GREEN_PACKAGES`，Python 侧可据此定位绿包根目录 | `desktop/src/process.go::start` |
| 启动只在「首次」或「内置版本更高」时解压；其余启动只做两次 `os.Stat` + 版本比较 | `desktop/src/download.go::ensurePortable` |
| `uv.lock` 已锁 `fastembed==0.8.0` / `onnxruntime==1.28.0`，加 extra 不需要动 lock | `uv.lock` |
| `onnxruntime` 有 `win_arm64` cp312 wheel；`py-rust-stemmers`（fastembed 的硬依赖）**只有 win_amd64** | `uv.lock` 对应 wheel 列表 |

### 2.1 启动开销实测（2026-11-06，本机）

用仓库自带基准 `desktop/src/extract_split_test.go` 跑真实 b23 绿包：

| 项 | 实测 |
|---|---|
| 绿包 | 225.6MB zip → 29,904 文件 / 782.9MB |
| 首次启动解压 | **37.13s**（瓶颈是文件数，约 1.2ms/个） |
| 追加 107.9MB + 410 个文件 | **+0.51s** |
| 磁盘落盘对照 | 100MB 写入 + fsync = 0.28s |

结论：首次启动 37.1s → 约 37.6s（+1.4%）；日常启动 0；每次升级同样 +0.5s。

## 3. 已定决策

### D1 · 范围：内置为主 + 自动下载兜底，按最差环境设计

内置模型覆盖「无外网也能用」；内置缺失或损坏时回退到既有下载链路。

**被否：** 只做自动下载（不改包体）。客户网络条件不确定，且依赖安装同样需要外网，脱网机器上等于功能不存在。

### D2 · 落点：绿包内 `portable/embedding_models/`，用户不可删

- 随版本走；`replacePortable` 升级时整体重建 → 丢失自愈。
- 查找顺序：用户目录 `~/.octop/embedding_models` → 内置目录。用户自己下过同名模型就用自己的。
- 用户目录仍是唯一的写入位置（下载、标记、删除），内置目录只读参与判定与加载。

**被否：**
- 安装/首启复制到 `~/.octop/embedding_models`：双份磁盘 + 首启一次 130MB 拷贝，与「不增加首启负担」冲突，且用户清理磁盘时会删掉。
- 放 NSIS 安装目录 `$INSTDIR`：机器级安装时全用户共享，但与 `portable` 数据模型不一致，卸载/多账号语义要单独处理。

### D3 · 权重：`bge-small-zh-v1.5` 官方 fp32，不量化

| 项 | 数值 |
|---|---|
| 权重 | ~95MB |
| 依赖（fastembed + onnxruntime 及连带） | ~35MB |
| 安装包 | 223MB → 约 350MB |
| 解压后磁盘 | 805MB → 约 935MB |

**被否：**
- int8 量化（增量可降到 ~60MB）：`Qdrant/bge-small-zh-v1.5` 仓里没有 int8 权重，需另找来源并让 fastembed 加载非标准文件名，还要另做一次中文检索质量验证。
- 换更小的模型：中文可用的小模型里 bge-small 已是最小档，再降质量不可接受。

### D4 · 依赖：进绿包固定依赖，不走运行时 pip

`uv export` 增加 `--extra local-embedding`，`vendor-wheels.sh` 同步（离线 wheels 也要带上）。`uv.lock` 不动。

**被否：** 保留首启 pip。客户机大概率装不上（无外网、无编译工具链、pip 源不可达），失败面不可控。

### D5 · 离线加载：命中内置目录时临时置 `HF_HUB_OFFLINE=1`

`fastembed` 内部走 `huggingface_hub` 快照解析，文件齐全时仍可能先做网络探测。仅在「模型来自内置目录」时于加载前后设置并恢复该变量，用户自己下载的模型不设，保留联网能力。

**实现约束：** 该变量是进程级全局，设置/恢复必须 `try/finally` 包住，并在加载期间加锁（`TextEmbedding` 构造是同步阻塞调用）。

**被否：** 全局常开（会让「下载模型」功能失效）；什么都不做（内网每次进程首次加载多等网络超时，偶发失败）。

### D6 · arm64 与 amd64 同源内置，依赖在 CI 上从源码编译

`py-rust-stemmers` 没有 `win_arm64` wheel（PyPI 全版本都没有，只有 macOS arm64），而它是 fastembed 的**导入期硬依赖**：`fastembed/__init__.py` 直接 `from fastembed.sparse import …`，链路到 `fastembed/sparse/bm25.py`。因此不能用平台 override 排除。

做法：CI 的 `windows-11-arm` runner 上从 sdist 编译（`package.sh` 在 `plat == host` 时不加 `--only-binary :all:`，允许走源码构建），客户机拿到的是编译好的扩展，不需要工具链。构建机若无 rustup 需在 workflow 里补一步。

**被否：** arm64 不内置（同一产品两个平台能力不一致）；自研 ONNX 加载器替代 fastembed（要自己做分词、pooling、归一化，且以后换模型要自己维护）。

**验收环境约束：** 唯一验收机是领导的 Windows arm64，开发机是 amd64，本机无法自测 arm64。因此 arm64 的正确性只能靠 CI 上的冒烟步骤兜住（见 D8）。

### D7 · 失败态显式暴露，不做静默自动下载

模型列表每行按「内置就绪 / 已下载 / 未下载」三态渲染：就绪的行不出现下载按钮；未就绪的行保留下载按钮（即现有交互）。抽屉底部常显一行嵌入模型状态，失败时给出四类原因之一，并提供「重新下载」「改用在线 Embedding」两个出口。

四类原因：内置模型文件缺失（打包遗漏）、依赖缺失（fastembed 未装）、模型加载失败（权重损坏或 ABI 不匹配）、内置模型目录不可读（权限）。

**开箱即用的两个附加条件：**

1. 「就绪」判定沿用文件存在 + 权重可读（`onnx_service.py::_cache_has_onnx_weights` 口径），不做哈希校验。
2. 进入抽屉时若后端为 `onnx` 且尚无选中模型，默认选中内置模型（现状是 `setFeatureModel(undefined)`，用户必须手点一下才能保存）。

**被否：** 静默自动下载兜底（无外网时卡在下载，比报错更难排查）；启动时自检加载模型（与不加启动开销冲突）。

### D8 · 验收门槛

| 项 | 门槛 |
|---|---|
| CI 冒烟 | amd64 与 arm64 都跑：`import fastembed` + 加载内置模型 + `embed("测试")` 返回 512 维非零向量（`desktop/portable/verify_embedding.py`） |
| 首启耗时 | 同机对比 b23，增量 ≤ 2s（实测预估 +0.5s） |
| 安装包体积 | amd64、arm64 均 ≤ 400MB（预估约 350MB） |
| 脱网用例 | 断网 → 全新安装 → 启用知识库 → 建库 → 上传 md → 提问能召回；日志无 huggingface / COS 请求、无 pip 动作 |
| 回归 | 已有用户目录模型仍优先；在线 Embedding 分支不受影响 |

arm64 的人工验收由领导在自己的机器上完成，不作为本项目的验收项（开发机是 amd64，本机无法验证 arm64）。

## 4. 实现记录

### 4.1 落地位置

| 层 | 改动 |
|---|---|
| 查找 | `onnx_service.py::bundled_embedding_models_dir`（读 `OCTOP_GREEN_ROOT`，回退 `OCTOP_GREEN_PACKAGES` 的父目录）、`::model_location`（用户目录 → 内置目录，返回 `source`）；`_cache_has_onnx_weights` 改为按 root 判定；`delete_downloaded_model` 仍只动用户目录 |
| 离线加载 | `onnx_service.py::_build_text_embedding` 按来源选 `cache_dir`，内置模型传 `local_files_only=True`；失败时 `record_load_error` 供能力上报 |
| 能力上报 | `gate.py::get_capability` 的 `checks` 增加 `embedding_source` 与 `failure_reason`；`api/routers/knowledge_bases.py::_onnx_options_for_knowledge` 每个模型带 `source` |
| 启动 | `templates/launch.py::_bootstrap` 导出 `OCTOP_GREEN_ROOT`（裸绿包 `start.bat` 也能定位） |
| 打包 | `_common.sh::green_local_embedding_enabled`（默认只对 `windows-*` 打开，可用 `GREEN_LOCAL_EMBEDDING` 覆盖）；`package.sh` 按开关带 `--extra local-embedding` 并调用 `stage_embedding_model.py`；`vendor-wheels.sh` 同步 |
| CI | 矩阵加 `embedding` 字段；`windows-arm64` 增加 Rust 工具链步骤；`Smoke bundled embedding model` 步骤跑 `verify_embedding.py`；缓存 `desktop/portable/.cache/embedding` |
| 前端 | `pages/KnowledgeBases/embeddingModelState.ts`（三态、默认选中、失败归因三个纯函数）+ 抽屉接线 + 11 条文案 |

### 4.2 与方案不同的两处

1. **离线加载不用 `HF_HUB_OFFLINE`**：计划写的是「加载期间临时置环境变量 + 加锁」，实际改为给 `TextEmbedding` 传 `local_files_only=True`。原因：`huggingface_hub` 在 import 时就把该环境变量读进常量，之后设置不生效；且它是进程级全局状态，有污染风险。参数形式语义等价、无全局副作用。
2. **依赖进包用环境变量按平台控制**，而不是「所有平台一律内置」：`GREEN_LOCAL_EMBEDDING` 未设时只对 `windows-*` 生效，未交付平台保持原状。

### 4.3 实测与验证

| 项 | 结果 |
|---|---|
| COS 拉取（`stage_embedding_model.py`，真实网络） | 6 个文件 / 90.9MB，主体 `model_optimized.onnx` 90.4MB |
| 布局 | `models--Qdrant--bge-small-zh-v1.5/snapshots/cos-mirror/` + `refs/main` 内容为 `cos-mirror`（无换行） |
| 用真实暂存目录跑查找 | `model_location` → `source='bundled'`；`describe_embedding` → `source=bundled, reason=None` |
| `requirements-windows-{amd64,arm64}.txt` | 各 804 行，含 `fastembed==0.8.0`、`onnxruntime==1.28.0`、`tokenizers==0.23.1`、`py-rust-stemmers==0.1.8`，末尾保留 `uv==0.12.22` |
| `uv.lock` | 未改动（`uv export --extra` 不写 lock） |
| 后端测试 | `tests/unit/agents` + `tests/unit/knowledge` + `tests/integration/test_onnx_models_api.py` 共 894 passed / 6 skipped |
| 前端 | `tsc -b` 通过；`embeddingModelState.test.ts` 13 passed；eslint 0 error |
| 依赖安装 | 在 b23 staging 上 `uv pip install -r requirements-windows-amd64.txt`：**只新增 12 个包 / 1.4s**（fastembed、onnxruntime、tokenizers、py-rust-stemmers、huggingface-hub、hf-xet、flatbuffers、mmh3、loguru、filelock、fsspec、win32-setctime），没有重装既有依赖 |
| 包内冒烟（b24 绿包） | `verify_embedding: ok (BAAI/bge-small-zh-v1.5, 512 dims)`，用包内 `runtime\python.exe` |
| 出包（amd64，b24） | 绿包 zip **297.9MB / 34,129 条目 / 约 28s**；安装器 **295.3MB / 125–140s**（两次实测）；`packages` 26,674 文件；`modules.zip` 13.17MB / 4,373 条目 |
| 自校验 | `missing []`、`lark False`、`embedding_onnx 1`、`fastembed/onnxruntime True`、`octop_version=1.0.2b24` |
| 装机验收（amd64，2026-11-06） | 通过：内置模型行显示就绪、无下载按钮，启用与保存一次成功，检索正常。按反馈把状态行文案从「内置，开箱即用」改为「内置模型」，重打 b24 覆盖同名 |
| 脱网用例（amd64，2026-11-06） | 通过：断网状态下建库 → 上传 md → 提问能召回，说明实际走的是内置目录而不是网络下载 |
| arm64 CI 出包（2026-11-06 / 2026-11-11） | 绿包约 263MB / 安装器 261MB（均 ≤400MB）；`py-rust-stemmers` 在 `windows-11-arm` 上从 sdist 编译成功；`Smoke bundled embedding model` 输出 `verify_embedding: ok (BAAI/bge-small-zh-v1.5, 512 dims)`（2s） |
| arm64 人工验收 | 已发现旧 `portable/` 未替换：CI 的 `1.0.2b9` 与旧包同版本，启动器按版本比较直接跳过。新规则改为递增版本 + `build_id`，并要求首次迁移先删除旧 `portable` |

### 4.4 两轴评审后的修复（2026-11-06）

评审发现 4 处行为与规格冲突、2 处质量问题，均已修复：

| 问题 | 修复 |
|---|---|
| 状态行放在「启用」开关的 `featureEnabledDraft` 条件内，关掉开关就整行消失，与 D7「常显」冲突 | 状态行移到开关之前，只看后端是否为 `onnx` |
| 状态行把 `capability.checks`（已保存模型）与草稿 `featureModel` 混用，切换模型后失败原因会错配 | 仅当 `capability.backend` 与 `selected_model` 都与草稿一致时才使用 `failure_reason`，否则只按目录状态渲染 |
| 内置目录也被 `heal_hf_cache_refs` 写入，违反「内置只读」 | 只对用户目录做 heal |
| 「重新下载」在内置模型损坏时无效：`start_download` 见 `is_model_downloaded` 为真就返回 DONE | 改用新判定 `has_user_cache_copy()`：只有用户目录有副本才跳过；下载成功后 `clear_load_error` |
| `status_payload.local_models` 把内置模型计入「已下载」，管理页当成可删条目（删了没反应） | 只列用户目录里的副本 |
| `_green_root` 解析与 `describe_embedding` 的等价分支重复；前端 `statusKey` 未被使用、`catalog.find` 重复、`messageKey` 未收类型、`EmbeddingChecks.embedding_source` 从未读取 | 抽 `_green_root()`、收敛分支；前端直接用 `statusKey` 取文案、`catalog.find` 只查一次、`messageKey` 收窄为联合类型、删掉未读字段 |

回归：后端 903 passed / 6 skipped（新增 5 条用例：不改写内置 refs、`has_user_cache_copy`、`local_models` 过滤、父目录不可读、内置模型不 heal）；前端 `tsc -b` 通过、`embeddingModelState.test.ts` 13 passed、eslint 0 error。

评审没有覆盖到的三处（对照本方案 §3 补查）：

| 方案稿要求 | 实际 | 处置 |
|---|---|---|
| 日志：命中内置/用户目录各打一条 `info`，失败打 `warning` 带归因 | 实现时漏做，只有既有的下载成功日志 | 已补 `_log_once()`（按「模型 + 来源/原因」去重，因为能力查询与每次嵌入都会调查找，直接打日志会刷屏）；加载失败打 `warning`；补 caplog 用例 |
| 新建页面级 `pages/KnowledgeBases/index.test.tsx`（三态渲染、默认选中、失败原因） | 改为纯函数测试 `embeddingModelState.test.ts`（13 条） | 接受：页面 3000+ 行、依赖多个接口，挂载成本高于收益；三态与归因逻辑已被纯函数覆盖 |
| 接口名 `model_cache_root()` | 实现为 `model_location()`，返回 `ModelLocation(root, source)` | 接受：返回结构比「根 + 字符串来源」更清楚，命名不变更 |

### 4.5 依赖可用性（arm64 的关键约束）

`onnxruntime`、`tokenizers`、`numpy`、`pillow`、`mmh3`、`flatbuffers` 都有 `win_arm64` wheel；**`py-rust-stemmers` 全版本没有**（PyPI 实测，只有 macOS arm64），而它是 fastembed 的导入期硬依赖（`fastembed/__init__.py` → `fastembed.sparse` → `bm25`），不能用平台 override 排除。因此 arm64 只能在 CI 的 `windows-11-arm` runner 上从 sdist 编译。

## 5. 遗留风险

- 内置模型随绿包解压，**卸载即删**；重装会重新解压。符合预期，但要在文档里说明。
- 打包时间会增加：NSIS `SetCompressor /SOLID lzma` 压约 350MB exe，预计多几分钟（一次性）。
- `stage_embedding_model.py` 依赖 COS 桶里 `models/embedding/BAAI/bge-small-zh-v1.5/files.json` 的存在；换模型或换桶时要同步改 `--model` / `--cos-base`。
- 内置权重是第三方模型（BAAI，MIT），随包分发需要在安装目录保留许可证声明，本轮未做。
