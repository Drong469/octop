# 007 · 本地推理引擎 llama.cpp 接入

**状态：** 已实现并随 b24 出包，amd64 本机联调通过；arm64 **暂缓**（无实机，2026-11-23 结项决定）
**关联：** R29 内置嵌入模型（同属本地能力）；`006-local-model-panel-bugs.md`（本地模型面板语义）

## 背景

业务方要求支持 llama.cpp。约束同时成立：客户零 IT 经验、安装包不得超 1GB、模型后续放服务器侧、当前没有服务器实体、无单机自用场景。

## 一句话

llama.cpp 不作为客户端内置运行时，而是服务器侧（将来的一体机）常驻的推理服务；Octop 只做 OpenAI 协议对接、模型清单同步与状态展示，不管理其进程。

## 1. 已核对的事实（2026-11-09 实测）

环境：`llama-b12110-bin-win-cpu-x64.zip`（23.56MB，sha256 `98901e32…cdc5da2` 与 GitHub release 一致），解压 47 个文件，`llama-server.exe` 为壳，实现位于 `llama-server-impl.dll`。

### 1.1 router 模式存在

`--help` 中确认（非文档推断）：

```
--models-dir PATH            directory containing models for the router server (default: disabled)
--models-preset PATH         INI file containing model presets for the router server
--models-max N               maximum number of models to load simultaneously
--models-memory-margin N     MiB of device memory to keep free per device
--models-autoload, --no-models-autoload
```

### 1.2 空目录启动

```
GET /health      → 200 {"status":"ok"}
GET /v1/models   → 200 {"data":[],"object":"list"}
GET /props       → 200 {"role":"router","max_instances":4,"models_autoload":true,
                        "build_info":"b12110-cd959bae9",...}
日志             → starting server in router mode. models will be automatically loaded on-demand
```

结论：`role` 字段是可靠的能力探测点，可区分 router 与单模型；无模型时服务仍是"就绪"。

### 1.3 未加载的模型也会列出

放入 `qwen2.5-1.5b-instruct-q4_k_m.gguf`（1,117,320,736 字节，魔数 GGUF v3，来源魔搭 `Qwen/Qwen2.5-1.5B-Instruct-GGUF`）后，启动即返回：

```json
{"id":"qwen2.5-1.5b-instruct-q4_k_m",
 "status":{"value":"unloaded","args":["…--model","D:\\temp\\llamacpp\\models\\qwen2.5-1.5b-instruct-q4_k_m.gguf"]}}
```

因此「已下载模型」可直接取自 `/v1/models`，不需要扫描目录。

**但这个清单是启动时的快照，不是实时目录。** 补测（服务运行中）：往 `models/` 里再拷一个 `second-model-q4_k_m.gguf`——

```
t+4s / 8s / 12s / 16s / 20s / 24s  列表始终只有原来的 1 个
直接用新 id 发请求                 400 {"message":"model 'second-model-q4_k_m' not found"}
```

结论：**新增模型既不会自动列出，请求时也不会按需重扫**；`--help` 中也没有 rescan / watch / reload 类参数。模型集发生变化只能靠**重启 llama-server**。

对方案的影响：出厂预置场景不受影响（模型在服务启动前就位）；后续加模型的完整流程是「部署方放文件 → 重启推理服务 → Octop 下次打开卡片时同步」。Octop 的「刷新模型」按钮只能重拉清单，不能让新文件出现。

### 1.4 自动加载与首请求耗时

```
首请求（含加载）: 2.84s   回复正常，usage prompt=39 completion=14
第二次请求:       1.01s   14 tokens ≈ 14 tok/s
加载后 status:    "loaded"，router 为每个模型派生一个子进程（临时端口）
```

### 1.5 上下文可从接口读，且被并发平分

`-c 8192 --parallel 2` 下，加载后：

```json
"meta":{"n_ctx":4096,"n_ctx_train":32768,"n_vocab":151936,"n_embd":1536,
        "n_params":1777088000,"size":1111370240,"ftype":"Q4_K - Medium"}
```

`n_ctx` 是每槽实际值（8192 ÷ 2）。模型条目可用字段：

```
id, aliases, tags, object, owned_by, created, status, architecture,
source, can_remove, context_length, meta
```

对比 Ollama 的 `/api/tags`：llama.cpp 额外提供加载状态、量化类型、参数量、真实上下文、可否删除、模态。**上下文失真问题（R24）在本引擎上可由接口值直接消除。**

### 1.6 其他部署相关默认值

| 项 | 值 | 影响 |
|---|---|---|
| `--port` 默认 | **9931** | 预设若写 8080 而启动脚本未指定端口，必然连不上 |
| `--host` 默认 | 127.0.0.1 | 符合一体机要求 |
| `--jinja` | 默认开启 | 工具调用无需额外开关，但仍取决于模型模板 |
| `--api-key` / `--api-key-file` | 支持 | 服务端可设真实 key |
| `--sleep-idle-seconds` | 支持 | 空闲休眠释放显存，替代"停服务" |
| 模型 id | 文件名去掉 `.gguf` | **用文件名请求会 400** `model '…gguf' not found` |

### 1.7 Octop 的上下文下限（实测）

首次用 `context_window=4096` 联调，发消息即报：

```
Context remains above the input budget after compaction;
reduce input, tools, or configured output tokens.  (stream_error)
```

根因在 harness 的预算算法（`deepagents/middleware/summarization.py::_input_budget`）：

```python
budget = max(0, int(max_input_tokens * 0.95) - max(max_tokens, max_output_tokens, ...))
```

4096 上下文只给出 3891 token 预算，而 Octop 的 system prompt + 工具 schema 本身就超过这个数，压缩也压不下来。

再试 16384（预算 15565）时 harness 认为够用，但服务端直接拒绝：

```
400 request (20276 tokens) exceeds the available context size (16384 tokens)
    n_prompt_tokens=20276  n_ctx=16384
```

**两条结论：**

1. **Octop 的基线提示实测约 20.3k token**（system prompt + 全部工具 schema + 首轮会话）。harness 的 `count_tokens_approximately` 明显低估了工具 schema 的体积，因此"预算没过"不等于"服务端能收"。
2. 一体机上每槽上下文必须 ≥ 24576 才安全，实测用 32768；`--parallel` 因此只能为 1（1.5B 的 `n_ctx_train` 就是 32768）。**若目标模型上限只有 32k，工具全开时留给对话的空间约 11k。**

由此推导出部署规格：**一体机上的模型至少要支持 32k 上下文，且默认单并发**；要多人并发必须选 64k+ 的模型并把 `--parallel` 提到 2~4。若模型只支持 32k，"精简工具集"会成为绕不开的议题。

### 1.8 Ollama 之所以"快"，是因为它悄悄截断

同一段约 5200 token 的 prompt 分别打两个服务（本机 CPU，16 线程）：

| 服务 | 配置 | 耗时 | 实际处理 | 结果 |
|---|---|---|---|---|
| Ollama | `num_ctx=4096`（`ollama ps` 实测 CONTEXT 4096，100% CPU） | 22.5s | **2050 token**（截掉了 60%） | 正常回复 |
| llama.cpp | `-c 32768 --parallel 1` | 53.5s | **5201 token**（全量） | 正常回复 |

两者吞吐接近（约 90~97 t/s），慢的不是引擎，是**输入量**。`llama-bench` 实测 `pp2048 = 67.8 t/s`，因此 Octop 的 20.3k 基线提示在纯 CPU 上需要约 300 秒。

结论：Ollama 在低上下文配置下"能用"是假象——它把系统提示与工具定义截掉后照样回答，模型实际在残缺上下文下工作。这也解释了此前"聊几句就忘事"的现象。llama.cpp 报 400 或变慢，是因为它诚实地处理了全部输入。

**对一体机的含义：** 本地推理必须有 GPU（Vulkan/CUDA），纯 CPU 无法承载 20k 基线提示；同时"压小基线提示"是与 GPU 同等重要的优化项。

### 1.9 端到端对话通过（自定义端点路径）

改到 `--ctx-size 32768 --parallel 1`、`context_window=32768` 后，Octop 里发「你好」得到正常回复（人设、中文、内容正确）。界面统计：

```
17061 输入 / 16384 缓存命中 (96%) / 12 输出 / 17073 总计
```

要点：

- **prompt cache 生效**，前缀 16384 token 命中，后续只算增量。这是本地推理体验的关键，否则每轮都要重算 20k。
- 首轮仍需完整 prefill（本机 CPU 约 300 秒，`pp2048=67.8 t/s`），界面期间显示"生成中"，用户等待 6~7 分钟。
- 缓存命中的前提是前缀不变；系统提示、工具集或记忆注入一变即失效，回到全量 prefill。

### 1.10 未验证

- **SSE 流式逐字输出**：只确认"最终回复正确"，没有单独验证增量输出
- 工具调用实际回传（需 7B，1.5B 本身不会用工具）
- `--models-memory-margin` 触发 LRU 卸载的行为
- 分片 GGUF（7B 的 q4_k_m 为两片）
- 真实一体机上的显存预算与并发表现
- Octop → 推理服务的读超时（服务端日志显示首请求约 121s 时客户端断开，疑似 ~120s 超时；若成立，慢 GPU 机型首轮必然失败）

## 2. 已定决策

| # | 议题 | 结论 | 日期 |
|---|---|---|---|
| Q1 | 推理服务由谁拉起 | **A2**：操作系统服务常开，Octop 不启停；卡片开关退化为「是否参与聊天」；释放显存用 `--sleep-idle-seconds`，不靠停服务 | 2026-11-09 |
| Q2 | 卡片信息密度 | **与 Ollama 卡片一致**：只显示状态点、Base URL、N 个模型、参与聊天开关；不展示技术详情、量化、上下文；模型增删由引擎同步。服务未启动只显示「服务已关闭」，不向普通用户显示原始连接错误 | 2026-11-09 / 2026-11-10 调整 |
| Q3 | 模型清单归属 | **B（增量合并）**：以 `/v1/models` 为准，新增项插入并启用、消失项移除、交集只更新大小/量化/上下文等非用户字段，不动 `enabled`。**注意：接口是服务启动时的快照，新增 GGUF 必须重启服务才可见（见 §1.3）** | 2026-11-09 |
| Q3b | 同步时机 | 打开设置卡片时同步；手动刷新入口已移除（只重拉启动快照，不能让新文件出现）；聊天选择器用已存条目，不在 `/providers/resolved` 热路径上发请求 | 2026-11-09 / 2026-11-10 调整 |
| Q4 | 预设还是复用自定义端点 | **新增预设**。先用自定义端点验证协议（已完成，见 §1.9），验证后写预设：零配置、真实上下文、可显示服务状态 | 2026-11-09 |
| Q5 | 模型显示名 | **alias 优先**：出厂 `--models-preset` 的 INI 里写 `alias`；缺失时去掉 `-q4_k_m` 这类量化后缀；再缺失则原样显示 id | 2026-11-09 |
| Q6 | 部署参数暴露程度 | `base_url` **可编辑**（在模型配置页，技术详情不再重复提供入口，默认值 `http://127.0.0.1:8080/v1`）；本地运行时配置页隐藏 API Key；模型目录**不显示**（接口只能从 `status.args` 反推，非权威值）；模型清单照列；服务不可用时只显示「服务已关闭」，不向普通用户暴露原始 URL/连接错误；**重启不做** | 2026-11-09 / 2026-11-10 调整 |
| Q7 | `api_key` | **占位符** `llama-cpp`（即 `preset.id`），服务端不设 key（绑 `127.0.0.1`）。并入现有「本地运行时」身份判定；**判据重构（改用 `extra_json` 标志位）记为技术债，本轮不做** | 2026-11-09 |
| Q8 | 专属还是通用 | **C**：预设 id 与显示名按 llama.cpp（领导点名要），实现只依赖 `/v1/models` + `/health`，`/props` 取不到则降级为"未知引擎"，为将来接 vLLM 留口 | 2026-11-09 |

### 2.1 三条理由（供实现时判断边界）

- **Q1（不托管进程）**：开机即用，客户不该先开开关；Octop 与服务生命周期解耦；跨平台进程管理是本项目踩过的坑（`ollama_manager.py` 在 Windows 上至今放弃杀进程），交给系统服务更可靠。代价是卡死的服务无法自救，只能显示"未就绪"。
- **Q3（清单以引擎为准）**：引擎扫描磁盘就知道有什么，Octop 再存一份只会不同步（006 的四个缺陷都源于此）。用增量合并而非全量覆盖，是因为全量会把用户关掉的模型重新打开。
- **Q7（占位符 + 沿用旧判据）**：威胁模型弱（单用户、loopback），真 key 只带来"两边要一致"的运维负担；但判据靠 `api_key` 字符串仍是债，将来若要改，用 `extra_json` 标志位而不是 base_url 判断（后者会把用户自定义的 loopback 行也判成本地，改变已测试的可删行为）。

## 3. 本轮交付边界

| # | 内容 | 预估 |
|---|---|---|
| 1 | 预设注入 `llama-cpp` + 协议映射 + 本地运行时身份判定 + 前端 id 与卡片分支 | 60 行 |
| 2 | `GET /api/llama-cpp/providers/{id}/status`（`/health` + `/v1/models`，`/props` 可选且缺失时降级） | 50 行 |
| 3 | `POST /api/llama-cpp/providers/{id}/sync`（引擎清单增量合并写入 `models_json`，回报 added/removed/updated） | 40 行 |
| 4 | 增量合并写入 provider 的 `models_json`（打开卡片时触发，另给刷新按钮） | 40 行 |
| 5 | 前端卡片：与 Ollama 一致的简洁布局（状态点、Base URL、模型数量、参与聊天开关） | 90 行 |
| 6 | 失败可见：服务不可用 / 未就绪的明确提示 | 20 行 |
| 7 | 测试：后端 pytest + 前端组件测试 | 100 行 |

合计约 430 行，1.5~2 天（含联调）。可砍项：第 5 项里的「base_url 编辑」，砍掉则写死 `127.0.0.1:8080`。

### 3.1 实现记录（2026-11-10）

- **后端**：`infra/agents/providers/llamacpp.py`（引擎探测 + `merge_models`）、`api/routers/llamacpp_models.py`（status / sync）、预设注入、身份判定、openapi tag、CHANGELOG 均已完成。
- **前端**：本地预设与卡片分支完成；预设行识别在名称匹配之外，新增按占位符 `api_key` 兜底——名称被本地化、导入或外部写入破坏时，仍应归入本地运行时，而不是「自定义提供商」。
- **联调实测**：`status` 返回 `running=true`、`build_info=b12110-cd959bae9`、模型名 `Qwen2.5 1.5B`、每槽 `32768`；`sync` 返回 `added=1`；`resolved` 返回 `local_runtime=true`；`POST /admin/providers/{id}/test` 通过（586ms）。SSE 首块 5.31s、共 17 块、总 6.27s。
- **界面验证**：安装包绿包内实测，本地 tab 正确归类，卡片显示「运行中」与 `Qwen2.5 1.5B`；聊天选择该模型发送「你好」得到正常回复。
- **界面精简（2026-11-10）**：卡片与 Ollama 对齐，只保留状态点、Base URL、模型数量与「参与聊天」开关；技术详情、版本、量化、每槽上下文、刷新入口全部移除，避免普通用户面对无意义参数。服务未启动显示「服务已关闭」，不再把原始连接错误（含 URL）渲染成红字。服务地址编辑只保留在模型配置页，本地运行时同时隐藏占位 API Key。
- **联调中发现并修复**：预设行原先只按 `name` 识别，名称被本地化或外部写入破坏时会落入「自定义提供商」。改为本地预设额外按占位符 `api_key` 兜底（云端预设不参与），并补了正反例测试。测试数据本身由 PowerShell 写入导致中文损坏，已修正。
- **读超时**：未能确认。代码中未见显式超时，短请求与测试连接均正常；此前 121s 断开无法复现，保留为待观察项。
- **测试**：后端 1417 passed / 80 skipped（1 条既有 Ollama 环境依赖失败），前端 43 passed，`tsc`、eslint、prettier、ruff、mypy 均通过。

## 4. 前置假设（业务方 2026-11-09 确认）

一体机将配备 GPU，性能优于本开发机（i5-14450HX 核显 / 16 线程 / 15.8GB）。本机实测的 67.8 t/s prefill 只能证明"链路与协议可用"，不能用于评估一体机上的体感。上表所有耗时均为纯 CPU 数据。

## 5. 不做的事

- 不随客户端分发 llama.cpp 二进制（用户需自选 GGUF，与零 IT 前提冲突）
- 不在客户端做模型下载/模型商店（模型由一体机预置）
- 不在本轮实现进程管理（无服务器可验证）
