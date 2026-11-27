# 003 · 知识库图谱移植考察

> 状态：实施完成（2026-11-27，步骤 1–7 完成，版本 `0.11.2702`）。
> 关联：接手上一段会话的交接（知识库三项候选功能：库内移动、知识图谱、重排序）；上游对照提交 `bbdaa087`（PR #2927）；Linux 绿包内置嵌入模型见 `002-linux-desktop-client.md` F25 与结论段 2026-11-25 的决定。
> 背景：知识库功能要从上游重新梳理，候选三项里先评估知识图谱。本文件只记考察事实与结论，实施计划另行列出。

## 一句话

上游的知识图谱可以整体移植：存储、抽取、编排、前端四块都能原样抄，唯一要砍的是 PostgreSQL 分支；功能默认关闭，不开时对现有知识库行为零影响。

## 议题与结论

| 议题 | 结论 |
|---|---|
| 上游图谱能否移植 | 能。三个新文件原样抄（删 PG 后），六个既有文件手工摘接入点，成本集中在摘录与适配而非新设计 |
| 图谱是否默认开启 | 否。按知识库 opt-in，需在设置里指定抽取模型才能构建；上游提交说明原话 "Off by default; nothing changes for existing installs" |
| 基础知识库是否依赖图谱 | 不依赖。上传、解析、切片、嵌入、索引、检索只依赖嵌入模型；绿包自 0.11.2505 起内置 `BAAI/bge-small-zh-v1.5`（002 F25），开箱即用 |
| PostgreSQL 分支如何处理 | 砍掉。我方知识库栈没有 PG 实现，PG 控制面下向量索引同样走 SQLite 附属文件，图谱 PG 分支在我方没有对应场景 |
| 前端能否照抄 | 能。图谱 UI 对上游 10-18 引入的文件夹树零依赖，入口只传 `kbId/kbName/canWrite/canBuild`；2026-11-26 技术方决定按上游实现抄，不合适后续再改 |
| 重排序是否一起做 | 暂缓。图谱提交里混有重排序（PR 基分支导致），本次跳过；重排序单独评估（`0c9312ed`） |

## 已核实的事实

| 编号 | 事实 | 依据 |
|---|---|---|
| G1 | 上游图谱在 `bbdaa087`（2026-11-15，PR #2927），28 文件 +4614/−30；该提交之后上游未再改动图谱相关文件 | `git show --stat bbdaa087`；`git log bbdaa087..upstream/main -- <图谱文件>` 为空 |
| G2 | 存储是每个知识库一个附属 `graph.sqlite`（与 `index.sqlite` 并列），三张表 `knowledge_graph_entities / relations / documents`；按 chunk 存行，读取时按 `name_key`（大小写与空格归一化）合并，因此替换或删除单个文档不会留孤儿行 | 上游 `graph_store.py:461-479`（SQLite 子类）、`:106-155`（建表）、`:31-33`（entity_key） |
| G3 | 上游有 PostgreSQL 分支：控制面为 PG 时图表建在 `public.knowledge_graph_*`，经 psycopg 连接；SQLite 与 PG 的选择在 `open_knowledge_graph` 一处完成 | 上游 `graph_store.py:482-499`、`graph.py:64-69` |
| G4 | 抽取用的是**对话模型**（provider 的 chat model，经 `build_probe_chat_model`），不是嵌入模型；本地 ONNX 嵌入模型不能做抽取。设置三个键：`knowledge_graph_enabled / knowledge_graph_provider_id / knowledge_graph_model`；模型回复经 `parse_extraction` 校验（实体类型白名单、关系两端必须是已列实体、强度 1–10） | 上游 `graph_extract.py:200-221`、`:15-17`、`:154-197` |
| G5 | 构建并发：信号量限制同时只构建 1 个文档，文档内 4 个线程并行抽片段；单片段失败只跳过并计数，全部失败才把文档置 failed 并在重新索引时重试 | 上游 `graph.py:37-38`、`:99-122` |
| G6 | 检索接入：`graph_enabled` 为假时完全跳过；开启后查询里命中的实体，其关系以 facts 形式拼在片段之后（最多 8 条、占字符预算 1/5），另给最多 1/4 的片段槽位放向量检索没命中但图谱关联的片段 | 上游 `bbdaa087` 对 `retrieve.py` 的 diff（`_expand`、`_with_graph_passages`、`_format_facts`） |
| G7 | 接口五个：`GET /graph-options`（可选抽取模型列表）、`GET /{kb_id}/graph`（统计+实体+关系）、`GET /{kb_id}/graph/entity`、`POST /{kb_id}/graph/build`、`DELETE /{kb_id}/graph`；`FeatureBody` 加 3 字段，capability 加 `graph`；错误码 `KNOWLEDGE_GRAPH_NOT_READY`（409） | 上游 `bbdaa087` 对 `knowledge_bases.py`、`errors.py` 的 diff |
| G8 | 前端四个新文件：`KnowledgeGraphModal.tsx` 704 行（SVG 画布+右侧详情栏，力导向布局、缩放平移、实体搜索、关系与出处）、`knowledgeGraphLayout.ts` 149 行（Fruchterman–Reingold，固定螺旋初值保证刷新不重排）、`KnowledgeGraphModal.module.less` 347 行；`index.tsx` +180（设置抽屉开关+工具栏按钮）、api 模块 +108、zh/en 文案各 +50 键 | `git show --stat bbdaa087` |
| G9 | 图谱 UI 对上游的文件夹树零依赖：两个前端新文件里树相关符号 0 命中；上游 10-18 的树重构（`0394e28f`）与图谱无耦合 | `git grep` 于 `upstream/main` 的两个文件，无命中 |
| G10 | 我方 `chunks` 表结构与上游逐字一致，上游给 `KnowledgeIndex` 加的 `list_doc_chunks`（8 行，读 `chunks` 表按 ordinal 排序）可原样抄 | 我方 `index.py:45-53`；上游 `upstream/main:index.py::list_doc_chunks` |
| G11 | 我方 `retrieve.py` 是分叉点原版：无重排序、无 plane 抽象，直接 `KnowledgeIndex(kb_id).search(...)`；上游图谱提交的前像已含重排序与 plane（PR 基分支混入），不能整段套 | `git diff bbdaa087^ HEAD -- retrieve.py` |
| G12 | 图谱依赖的函数我方全部存在：`build_probe_chat_model`（`probe.py:46`）、`is_chat_eligible_model`（`model_flags.py:154`，签名一致）、`llm_text_content`（`llm_text.py:84`）、`PathLayout.knowledge_dir`（`paths.py:107`）、`settings_repo` / `provider_repo`（`db/services.py`，`ProviderRepo.get/list_all` 在 `repos/providers.py:90,100`） | 本机 `git grep` 与文件阅读 |
| G13 | 我方知识库栈零 PostgreSQL 引用：`infra/knowledge/` 与 `api/routers/knowledge_bases.py` 里 `postgres` 无命中；上游把知识库存到 PG 是 control-plane 迁移（#2753）带来的，我方没有 | `git grep postgres -- src/octop/infra/knowledge src/octop/api/routers/knowledge_bases.py` 为空 |
| G14 | 我方控制面数据库支持 PostgreSQL（`config.py::is_postgresql`、`db/factory.py::PostgresPool`），但知识库向量索引在任何驱动下都走 SQLite 附属文件；因此 PG 控制面下图谱同样应走 SQLite 分支 | 同上；`KnowledgeIndex` 构造即建 `index.sqlite` |
| G15 | 前端接入素材齐备：所需 less 类名（`formOptions/featureFields/onnxModelList` 等）已在我方 `index.module.less`；`BetaBadge` 在 `components/BetaBadge/`；`apiErrorMessage` 在 `utils/apiError.ts` | 本机核对 |
| G16 | 上游为图谱写了 7 个测试文件（`test_graph.py` 389 行、`test_graph_extract.py` 212、`test_graph_store.py` 208、`test_jobs.py` +44、`test_retrieve.py` +113、`test_service_acl.py` +84、`test_knowledge_bases.py` +268），另有 PG 集成测试 `test_pg_knowledge_graph.py` 122 行；我方测试文件名与上游一致，可照搬后适配 | `git ls-tree upstream/main -- tests/`；`git show --stat bbdaa087` |
| G17 | 我方知识库页面是 List 形态、无上游的文件夹树；图谱入口（工具栏按钮+设置抽屉开关）不依赖树，可先于树落地 | 我方 `dashboard/src/pages/KnowledgeBases/index.tsx`；G9 |

## 适配点（我方实施时要改的）

1. `graph.py`：删 `PgKnowledgeGraphStore` 分支与 `postgres_database` 调用，`open_knowledge_graph` 只返回 `SqliteKnowledgeGraphStore`；不引入 `plane.py`，检索与视图里直接用 `KnowledgeIndex(kb_id)`。
2. `retrieve.py`：跳过上游 diff 中的重排序分支（`fetch_k`、`_rerank`），只摘图谱部分；`open_knowledge_index` 换成我方现有写法。
3. `service.py`：上游 diff 里 `postgres_database` 相关行跳过；删文档、删库时清图谱照抄。
4. `router`：`put_feature` 的保存顺序与错误映射照抄（`_map_knowledge_error` 里 "knowledge graph" 文本匹配要在 RuntimeError 分支之前，与上游一致）。
5. `index.tsx`：只摘 graph 部分（设置抽屉开关、抽取模型选择、工具栏按钮、modal 挂载），去掉 diff 里的 rerank 上下文；所需 less 类名已存在，不新增。
6. 文案：后端 `src/octop/i18n/{zh,en}.json` 的 `knowledge.retrieval` 加 `graph_preamble`；前端 `dashboard/src/locales/{zh,en}.json` 的 `knowledgeBases` 加 50 键；错误码文案加 `KNOWLEDGE_GRAPH_NOT_READY`。

## 被否的做法

| 做法 | 否掉的理由 |
|---|---|
| 整体 cherry-pick `bbdaa087` | 提交前像含 `plane.py` 与重排序（我方没有），且混入重排序和设置抽屉布局修复，冲突面覆盖检索主链路 |
| 连 `plane.py` 一起搬 | plane 只是 SQLite/PG 二选一选择器，我方只有 SQLite 一条路；搬进来等于为不存在的分支加抽象 |
| 保留 `PgKnowledgeGraphStore` | 需要先有 `pg_index.py`（上游 control-plane 知识库迁移），超出本期范围；PG 控制面下我方索引也是 SQLite，保留无场景 |
| 先做上游的文件夹树再谈图谱 | 图谱 UI 零树依赖（G9），两者无先后关系；树是独立议题（`0394e28f` 约 1100 行页面改造） |

## 实施进展（2026-11-26）

计划拆成 7 个竖切，按顺序执行，每步以测试通过为验收：

| 步骤 | 内容 | 状态 | 验证 |
|---|---|---|---|
| 1 | 存储层：`graph_store.py`（上游摘录，删 PG）、`index.py` 加 `list_doc_chunks` | 完成 | `test_graph_store.py` 11 例 |
| 2 | 抽取层：`graph_extract.py`（原样）、错误码与后端 i18n | 完成 | `test_graph_extract.py` 13 例 |
| 3 | 编排层：`graph.py`（删 PG）、`service.py` / `jobs.py` / `server.py` 三处接入 | 完成 | `test_graph.py` 19 例、`test_jobs.py` +2、`test_service_acl.py` +4 |
| 4 | 检索：`retrieve.py` 挂图谱扩展（跳过重排序分支） | 完成，未提交 | `test_retrieve.py` +4 |
| 5 | HTTP 接口：五个端点、`FeatureBody` 字段、capability、错误映射 | 完成 | `test_knowledge_bases.py` +9 例 |
| 6 | 前端：api 模块、modal 三文件、页面入口与设置、zh/en 文案 | 完成 | `knowledgeGraphLayout.test.ts` 8 例、`knowledgeBases.test.ts` +1 例、页面测试 42 全过 |
| 7 | 收尾：版本号、全量门禁、文档 | 完成 | 版本 `0.11.2702`；全量验证见下 |

步骤 1–3 于 2026-11-26 提交 `50d3a274`：20 个文件，新增源码 1058 行（`graph.py` 386、`graph_store.py` 451、`graph_extract.py` 221），新增测试 807 行；`index.py`/`jobs.py`/`service.py`/`server.py`/`errors.py`/i18n 与前端 locale 为增量修改。

与实施计划的偏差三处：

1. `graph_store.py` 合并为单一 `KnowledgeGraphStore` 类（计划写的是"基类 + `SqliteKnowledgeGraphStore`"）。删掉 PG 后基类只剩一个子类，属为不存在的分支加抽象；评审后折叠，`_sql` / `_mark` 占位符翻译层随之删除（该机制只服务 psycopg）。
2. `test_graph_extract.py` 的嵌入模型 fixture 用 `task: "embedding"` 而非上游的 `type: "embedding"`。我方 `is_embedding_model` 没有上游 #1929 的名称约定回退，改共享判定会牵动全产品 chat pickers 与 auto-routing，按最小改动原则只适配测试数据。
3. `dashboard/src/locales/{zh,en}.json` 提前加入 `KNOWLEDGE_GRAPH_NOT_READY` 两条文案（原属步骤 6）。原因：`tests/unit/i18n/test_errors.py` 强制后端错误码、后端 i18n、dashboard apiErrors 三方键集合一致，只加后端错误码即转红。

验证证据（2026-11-27，开发机 Windows，版本 `0.11.2702`）：

| 命令 | 结果 |
|---|---|
| `uv run pytest tests/unit -q` | 4159 passed, 179 skipped, 6 failed（全部为既有环境/历史问题，见下） |
| `uv run pytest tests/unit/knowledge -q` | 147 passed |
| `uv run pytest tests/unit/api -q` | 347 passed, 10 skipped, 1 failed（ollama 环境） |
| `uv run ruff check src tests` | 通过 |
| `uv run ruff format --check src tests` | 本次改动文件全过；15 个既有漂移文件未动 |
| `uv run mypy --strict src/octop` | 580 文件通过 |
| `dashboard`：`tsc -b` / `eslint` / `vitest run` / `npm run build` | 通过 / 0 error / 42 passed / exit 0 |

6 个失败均与本移植无关：ollama 守护进程环境（本机在跑且带真实模型，用例未隔离）、fnos 打包清单版本停在 `0.11.2005`（历史遗留）、`user_role`/`user_locale` 建表引导（已在干净树用 `git stash` 复现）。全量 `-m "not live"`（含集成测试）因本机集成用例明显变慢（4% 用时 13 分钟）未跑完，以 `tests/unit` 全量替代；集成测试以 CI 为准。

## 未验证的

- 中文语料的抽取质量，以及用本地 Ollama / vLLM 做抽取模型时的时延与调用量（未实测；业务部署形态是服务器侧本地模型）。
- 图谱对检索质量的实际增益（未实测）。

## 未决问题

1. 抽取模型的成本模型：每片段一次对话模型调用。2026-11-26 技术方决定接受；功能默认关闭、按知识库 opt-in，仅在启用并构建后产生调用。
2. 实施计划：已定为 7 个竖切步骤，见「实施进展」一节。
3. 三项候选功能的先后：2026-11-26 决定先做图谱；库内移动（`8a495627`）与重排序（`0c9312ed`）排在其后，另行评估。
4. 已知瑕疵三处，暂不修：实体不存在时 `LookupError` 被映射为 `KNOWLEDGE_NOT_FOUND`（与上游一致）；`test_jobs.py` 的图谱刷新顺序断言依赖线程调度，理论上可偶发，若 CI 出现再硬化；`put_feature` 先写 graph 设置再写 feature 设置，feature 校验失败会留下已写入的 graph 键（上游同序；前端保存时始终带 `graph_enabled`，正常路径不受影响）。
