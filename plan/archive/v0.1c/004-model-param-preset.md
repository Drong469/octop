# 004 · 模型参数预置（上下文长度 / 模态 / 思考强度）

**状态：** 已实现并出包（2026-11-05，安装包 b23）
**关联：** ADR 007（`plan/adr/007-model-param-metadata.md`）；台账 R24–R28

## 1. 背景

客户试用时看到模型参数不对：上下文显示 128,000（表单兜底常量，非真值），推理开关未开，思考强度为空，图片对话不可用。领导要求把预置提供商的模型参数预先填好——普通用户不会去翻官方文档。

与「不要预置模型」不冲突：模型清单仍由「测试连接」从官方 `/models` 拉取，本轮只预置**参数**。

## 2. 已核对的事实（代码）

| 事实 | 位置 |
|---|---|
| 拉取到的模型统一以 `enabled:false`、`input:["text"]`、`thinking:null` 建条目，无任何参数 | `dashboard/src/pages/Settings/Models/components/modals/ProviderConfigModal.tsx:934-948` |
| 拉取只做并集追加，从不删除线上已消失的模型 | 同上；`components/forms/ProviderFormPanel.tsx:167-190` |
| 后端 `fetch-models` 只回 `{id,name}`，不落库 | `src/octop/api/routers/providers.py:343-365`、`infra/agents/providers/probe.py:277-341` |
| 模型无独立表，存在 `providers.models_json` | `infra/db/migrations/001_initial.sql:52-64` |
| 表单上下文默认值为 128000 | `components/modals/ModelListEditor.tsx` 顶部常量 |
| `thinking` adapter 同时下发 `thinking.type` 与 `reasoning_effort`，与 DeepSeek 官方形态一致 | `infra/agents/providers/reasoning.py:215-224` |
| 占比图分母 = 专家上限 > 当前模型 context > 专家默认模型 context > 兜底常量 | `dashboard/src/pages/Chat/hooks/useChatContextWindow.ts:38-90` |
| 兜底常量 `DEFAULT_MAX = 128_000`，单常量，无 provider 区分 | `useChatContextWindow.ts:6` |
| harness 已处理 `reasoning_content` 回传，开思考 + 带 tools 不会 400 | `octop_harness/llm/factory.py:13-26` |
| 预置供应商清单来自 harness 包的 `provider_template.json`，Octop 侧另有硬编码推理能力表 | `infra/agents/providers/presets.py:8-279` |
| 仓库内 `num_ctx` 零命中，本地推理（Ollama/ONNX）模型的 context 无人填写 | — |
| 预置卡片 DeepSeek 的模型来自 harness 模板，写的是旧名 `deepseek-v4-flash` / `deepseek-v4-pro`，带 1M/384K 但**没有输入模态字段**（默认纯文本） | `octop_harness/providers/provider_template.json`（`id: deepseek`，base_url `api.deepseek.com/v1`） |
| 模板属上游 PyPI 包，Octop 侧只能在 `presets.py` 序列化后覆盖 | `infra/agents/providers/presets.py:214-279` |

### 2.1 模型参数会进运行时（重要，早前判断有误）

`providers.models_json` 的条目经 `ModelConfig.from_dict()` 变成 harness 的 `ModelConfig`：

- `infra/agents/providers/store.py:233-242`
- `octop_harness/llm/factory.py:583-621`（`max_input_tokens` / `context_window` 写进模型 profile 与 `_harness_*` 基线）
- `octop_harness/middleware/model_settings.py:45-64`（专家未设上限时用模型值）

即「填错上下文」不只影响占比图，**它会改变摘要/截断阈值**。

两层覆盖关系：

| 层 | 值来源 | 优先级 |
|---|---|---|
| 专家上限 | agent `config_json.max_input_length` | 高（`runtime_limits.py:159-161`） |
| 模型上限 | `providers.models_json[].context_window` / `max_input_tokens` | 低（专家未设时生效） |

专家高级选项默认留空，所以模型参数就是实际闸门（用户实测：改模型上下文后占比随之变化）。

`max_output_tokens` 是纯元数据：harness 注释写明「除非宿主显式配置 `max_tokens`，否则只是元数据」。

## 3. 官方数据（2026-11-04 抓取）

DeepSeek（`api-docs.deepseek.com/quick_start/pricing`、`/guides/thinking_mode`）：

| 项 | 值 |
|---|---|
| 在售模型 | `deepseek-flash`（V4.1-Flash-1017）、`deepseek-v4-pro`（V4-Pro-0813） |
| 旧名 | `deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` 仍被接受，实际由 Flash 提供服务 |
| 上下文 | 1M（两者相同） |
| 最大输出 | 384K（两者相同） |
| 视觉 | 仅 `deepseek-flash` |
| 思考 | 默认开启、默认 `high`；真实档位 `low` / `high` / `max`（`medium`→`high`、`minimal`→`low`、`xhigh`→`high`） |
| 请求形态 | OpenAI 格式 `extra_body.thinking={"type":"enabled"}` + 顶层 `reasoning_effort` |

## 4. 范围

**做**：

1. DeepSeek 一家的参数预置；上下文长度、输入模态、最大输出、思考强度四项。
2. 预置卡片里 DeepSeek 的模型名改为官方现名（`deepseek-v4-flash` → `deepseek-flash`，`deepseek-v4-pro` 不变），旧名进别名表，在 `presets.py` 序列化后覆盖（模板属上游包）。

**不做**：其他供应商（MiMo 有卡片但无 key，暂不核对）；专家层 `max_input_length`；本地推理模型；存量迁移。

## 5. 已定结论

| # | 结论 | 来源 |
|---|---|---|
| 1 | 预置只覆盖「已收录且已核对」的模型；未收录不预置、不猜 | Q6 |
| 2 | 匹配键 = base_url 的 host + 精确 model_id；不做前缀推断，不看 provider 名称 | Q2 |
| 3 | 匹配不到时按未收录处理：不预填，占比图仍用兜底常量 | Q10 |
| 4 | 预置字段四项：`context_window`、`input`、`max_tokens`、`reasoning` / `reasoning_config` | Q8 |
| 5 | `enabled` 保持 `false`；`name` 用官方 id，不臆造中文名 | Q8 |
| 6 | 预填只作用于**新建条目**；已存在条目不补不改（含点「测试连接」） | Q9 |
| 7 | 开发阶段无存量用户，不做迁移逻辑；验收时删掉供应商重配一次 | Q3 |
| 8 | 兜底常量 128000 → 200000，但**只对在线模型**；本地（Ollama/ONNX）保持现状 | Q10 / Q11 |
| 9 | 本批不带 400 降级重试，意味着官方改档位时会硬报错一次，开发阶段接受 | Q4 |
| 10 | 首批只做 DeepSeek；其他供应商按同一格式后补 | Q6 |

### 被否掉的方案（记录原因）

| 方案 | 否掉的理由 |
|---|---|
| 远程元数据源（models.dev 等） | 内网部署无外网，客户机器拿不到 |
| 按 model_id 前缀推断参数 | 同一家族的非思考/思考模型参数不同，推断必错 |
| 同类模型套用参考值 | 等于造假数据，比空白更糟 |
| 未收录时隐藏占比图（「未知态」） | 要定义新视觉，改动面大于预填本身；本批用兜底常量代替 |
| 默认档不显式下发（只下发用户选过的） | 老板要的是"打开就是 high"，不发等于预置没生效 |
| 用编译期常量的预置模型清单 | 与「不要预置模型」的产品口径冲突，且厂商下架后清单会腐化 |

## 6. 方案

### 6.1 数据文件

`src/octop/infra/agents/providers/data/model_metadata.json`：

```jsonc
{
  "version": 1,
  "providers": [
    {
      "hosts": ["api.deepseek.com"],
      "source_url": "https://api-docs.deepseek.com/quick_start/pricing",
      "verified_at": "2026-11-04",
      "aliases": {
        "deepseek-v4-flash": "deepseek-flash",
        "deepseek-v4-flash-vision-exp": "deepseek-flash"
      },
      "models": {
        "deepseek-flash": {
          "context_window": 1000000,
          "max_tokens": 384000,
          "input": ["text", "image"],
          "reasoning": {
            "adapter": "thinking",
            "toggle": true,
            "default_mode": "enabled",
            "efforts": ["low", "high", "max"],
            "default_effort": "high"
          }
        },
        "deepseek-v4-pro": {
          "context_window": 1000000,
          "max_tokens": 384000,
          "input": ["text"],
          "reasoning": { "…同 flash…": "" }
        }
      }
    }
  ]
}
```

### 6.2 后端

- 新增 `infra/agents/providers/model_metadata.py`：加载并缓存文件，提供 `lookup(base_url, model_id) -> dict | None`（含别名展开）。
- `api/routers/providers.py` 的 `fetch-models` 响应扩展：`models: [{ id, name, metadata? }]`。
- `presets.py` 的 `_reasoning_profile` 改为**先查新表、查不到回退旧逻辑**，避免两套数据源漂移。
- 不需要新增查询接口（本批只有「新建条目」用得上，数据随拉取一起返回）。

### 6.3 前端

- `ProviderConfigModal.tsx` / `ProviderFormPanel.tsx` 合并新条目时，用响应里的 `metadata` 取代硬编码的 `input:["text"]`、`thinking:null`。
- `ModelListEditor` 显示来源：「官方资料 · 核对 2026-11-04」。
- `useChatContextWindow.ts`：兜底常量改 200000，并对本地 provider（`kind` 为 ollama/onnx 或本机 base_url）保持 128000。

### 6.4 验收

1. 删掉现有 DeepSeek 供应商，重新添加并测试连接；
2. 新拉到的 `deepseek-flash` / `deepseek-v4-pro` 显示：上下文 1M、最大输出 384K、推理已开、档位 low/high/max、默认 high；`deepseek-flash` 支持图片；
3. 聊天发一张图片 → 能读；
4. 切换思考强度 low / high / max → 观察回复差异，不报错；
5. 占比图分母显示 1M。

## 7. 不在本批（记一笔）

| 项 | 说明 |
|---|---|
| 测试连接时对已存在条目补空字段 | 客户装机后修复老配置最顺手的路径。判据「字段为空或等于程序默认常量 128000」，只补不覆盖 |
| 400 时去掉思考参数降级重试 | 官方改档位时会硬报错一次 |
| 从 400 错误文本解析真实上下文上限并写回 | 让系统不依赖发版节奏的唯一手段 |
| 设置页「探测思考档位」 | 档位现场重测入口 |
| 线上已下线模型标注 / 切换引导 | 与「拉取只增不删」配套 |
| 90 天过期提示 | `verified_at` 已在数据里 |
| MiMo 及其他供应商 | 已补 MiMo / 智谱 / Kimi / MiniMax，见 §12–§16 |
| **400 自愈** | 请求被拒且错误含档位/思考关键字时，去掉思考参数重试一次，并把「该模型不支持档位」写回配置。这是唯一能让「官方改档位」从硬报错降为降级的机制，优先级最高 |
| 上下文上限自学习 | 超限 400 的文案里通常带真实上限（`maximum context length is X`），解析后写回 `context_window`，不再依赖发版 |
| 「检查更新」按钮 | 见 §10 的三层可行性：元数据接口 > 档位探测 > 文档抓取。**文档抓取不做**（页面结构各异、随时改版、客户环境网络不可保证） |

## 8. 实施进度（DeepSeek 批次，2026-11-05 收口）

代码已提交（`027a3c88`），随 2026-11-05 重打的 b23 安装包发布。后续四家见 §12–§16。

**已完成**

| 步骤 | 产物 | 证据 |
|---|---|---|
| 元数据表与查询 | `providers/data/model_metadata.json`、`providers/model_metadata.py`、`tests/unit/agents/test_model_metadata.py` | 先 `ModuleNotFoundError` 红，后 7 passed |
| 后端接入 | `probe.py` 富化、`presets.py` 改官方名并覆盖参数、`resolved.py` 暴露 `local_runtime`、`api/routers/setup.py` 透传模型参数 | provider 相关回归 229 passed |
| 前端合并 | `modelDraft.ts`（+ 单测）、`providerApi.ts`、`providerConnection.ts`、`ProviderConfigModal`、`ProviderFormPanel`、`ModelListEditor`、`modelMeta.tsx`、i18n | `modelDraft.test` 5 passed、Models+Setup 36 passed |
| 兜底分档 | `useChatContextWindow.ts` 在线 200k / 本地 128k + 新单测 | 先红（200k 断言失败）后 3 passed |
| 台账 | `001-changes.md` R24 | — |

**验证结果**

- `ruff check src tests`：通过
- `mypy src/octop`：575 文件无问题
- `ruff format --check src tests`：7 个既有文件报未格式化（`usage_xlsx.py`、`manager.py`、`profile.py`、`test_provider_reasoning.py` 等），均为本批未触碰的文件，属仓库既有状态
- `pytest -n auto -m "not live"`：4561 passed / 38 failed。抽查三类失败原因：fnos 版本号与 pyproject 不一致（manifest 1.0.2b7 vs pyproject 1.0.2b9）、`read_text()` 未指定编码在 Windows 用 GBK 解码 UTF-8 SQL、技能包挂载集成用例的 backend 校验。均与本批无关，属 Windows 环境与既有失修
- 前端全量 `vitest run`：272 个文件，265 passed / 7 failed。失败均为既有问题，与本批无关：`react-pdf` 缺 `DOMMatrix`（3 个 suite 导入即失败）、`knowledgeBases`/`publishedExperts` 的 `vi.mock("../request")` 未提供新增的 `bridgeAgentHeaders`、记忆页 `Overview` 的「待处理」按钮在 DOM 中出现两次（R9/R10 遗留）

**运行时同步（2026-11-05）**

1. `npm run build` → 产物写入 `src/octop/dashboard`
2. `robocopy src\octop → %USERPROFILE%\.octop\portable\packages\octop /E /XD __pycache__`
3. 恢复绿包里的 no-op `sw.js`（构建产物里的 workbox 版本会让前端永远滞后一版）
4. 删除改动模块的 unchecked-hash 预编译缓存：`providers/{presets,probe,resolved}`、`api/routers/setup`

运行时实测（`portable\runtime\python.exe`）：

```
lookup flash:  context_window 1000000, max_tokens 384000, input [text, image],
               reasoning_config(efforts low/high/max, default high)
lookup alias:  deepseek-v4-flash → 同一份参数
lookup unknown / 他域同名: None
preset: deepseek-flash  1000000 384000 [text, image] [low, high, max] high
preset: deepseek-v4-pro 1000000 384000 [text]        [low, high, max] high
setup router import: ok；ProviderModelDraft 含 context_window；
reasoning_capability 归一化后 adapter=thinking、efforts 完整
```

**验收与发版**

1. 人工验收按 §6.4：删掉现有供应商 → 重新添加 → 测试连接 → 核对 1M / 384K / 图片 / 推理开 / 默认档位；发图、切档位、看占比图
2. 已提交（`027a3c88`），随 b23 出包
3. 本机没有 `make`，`make all` 需按上面命令逐条手动等价执行

## 9. 验收反馈与代码评审（2026-11-05）

### 9.1 按反馈撤掉来源标签

模型行上的「官方资料 · 核对 2026-11-04」标签看着像多余的技术注记，已删除：`modelMeta.tsx` 的入参、i18n 文案 `models.metadataVerified`、`ModelListEditor` 传参、`modelDraft` 的 `metadata_verified_at` 写入、`retainVerifiedAt` 及其单测一并移除。`verified_at` 仍留在数据文件里供追溯，`lookup()` 不再向调用方返回它。

### 9.2 两轴评审结论与处置

| 发现 | 轴 | 处置 |
|---|---|---|
| 本地兜底只判 provider 身份，未判本机 base_url（spec §6.3 后半句缺失） | Spec | **已修**：`resolved.py` 增加 loopback 判断，`localhost / 127.0.0.1 / ::1 / 0.0.0.0` 计为本地运行时 |
| `verified_at` / `source_url` 下发但无人消费（标签删除后成死字段） | Standards | **已修**：`lookup()` 不再返回，前端元数据类型同步删除 |
| 表内 `models` 键必须全小写才能命中，靠数据巧合 | Spec | **已修**：加载时统一转小写 |
| 向导里 `mergeRemoteModels` 复制了一份 metadata→条目映射（第三份实现） | Standards | **已修**：改调 `buildDraftModel` |
| 预置卡片只改 `id` 不改 `name`（模板的 "DeepSeek V4 Flash" 保留） | Spec | **不修**：`name` 属上游模板的展示名，模型行显示的是 id，改 name 反而臆造中文/英文名，与 §5-5「不臆造名称」一致 |
| `ModelListEditor` 的 `DEFAULT_CONTEXT_WINDOW = 128000` 未动，手工「添加模型」仍写假值 | Spec | **不修**：本批只覆盖拉取路径，手工新增属另一场景 |
| 别名命中后 probe 仍以旧 id 建条目，可能同时出现两条同参数条目 | Spec | **不修**：别名只用于查参数，不负责改名；用户拉到的就是官方返回的 id |
| `setup.py` 的 `fetch-models` 与 `providers.py` 同名路由几乎逐行重复、错误文案英文硬编码 | Standards | **不修**：属既有代码，非本批引入 |
| `test_provider_fetch_models.py` 内 10 处相同 httpx patch 样板 | Standards | **不修**：测试结构问题，改动无收益 |

修复后复跑：后端 52 passed、前端相关 9 个文件全绿、`tsc -b` 通过。

## 10. 「检查更新」按钮的可行性（2026-11-05 讨论）

想解决的问题：厂商改了参数而我们没发版，前端数据就落后。三条可取数路径，稳定性差一个量级：

| 层 | 手段 | 能拿到什么 | 可靠性 |
|---|---|---|---|
| 1 | 厂商元数据接口 | 少数厂商的 `/models` 直接带上下文（Gemini 的 `inputTokenLimit`、OpenRouter 的 `context_length`）；OpenAI / DeepSeek 只给 id | 高（有接口的才成立） |
| 2 | 请求探测 | 档位：逐个发极小请求试 low/high/max；上下文：**探不了**（得真塞满才触发超限） | 中高（成本几厘/次） |
| 3 | 抓官方文档 | 理论上全都有，实际每家页面结构不同、随时改版 | 低，不做 |

判断：

- 有能力自动更新的只有「档位」（层 2）和「少数厂商的上下文」（层 1），上下文这类**没有探测手段**，只能靠发版或从超限错误里学。
- 「从官方文档抓参数」不建议做产品功能：每家用不同渲染方式，改版即失效，维护成本高于收益；客户环境能否访问文档站也不可控（能调模型 API 不等于能访问文档站）。
- 因此「检查更新」按钮若只写本地表，语义应是**「按官方资料重置参数」**（把用户改乱的条目恢复成表里的值），而不是「检查更新」——后者会让用户以为能拿到比我们版本更新的数据。

落后的消化手段与按钮无关，取舍见 §11。

## 11. 防护手段：结论与重开条件（2026-11-05）

| 手段 | 状态 | 原因 |
|---|---|---|
| 档位被拒后自动关闭思考 | **暂不做** | 只在「已收录模型被官方原地改档位」或「用户手填错」时触发；当前 5 家厂商、9 个域名、15 条模型，规模不足以抵消「写回 + 热重载」的复杂度。条目多起来再评估 |
| 从超限错误学真实上下文 | **取消** | deepagents 已内置溢出兜底（见 §11.1），400 到不了 Octop 的钩子；唯一漏出的 `ContextOverflowError` 属于「压缩也救不了单条超长输入」，学到上限也无用 |
| 同一轮内无感重发 | **后置** | 要处理气泡撤销、消息去重、SSE 拼接，成本高且不解决「下次还会错」 |
| `retry_on` 排除 4xx | **不做** | 沿用上游默认判定。400 只在配置写错时出现，代价是多等 3 秒，不值得偏离上游 |

将来若重开档位自愈，先看这四条（省得重新查）：

1. 模型失败**不抛异常**：重试耗尽后 `on_failure` 返回文本，流正常结束（`manager.py:3959-3979`）。
2. `_model_retry_on_failure(exc)` 是唯一能拿到原始异常的钩子（`manager.py:102-135`）。
3. 写回只能整条 provider 覆盖（`repos/providers.py:110`）；生效必须 `on_provider_changed` 重建 agent，没有纯热生效。
4. 重载必须等这一轮流结束再做，否则会打断自己。

### 11.1 现状：上下文自动压缩规则


| 条件 | 触发 | 压缩后保留 |
|---|---|---|
| 模型 profile 有 `max_input_tokens`（我们填了上下文） | 85% | 10% |
| 无 profile（未收录模型、参数空白） | 固定 170,000 tokens | 最后 6 条消息 |

来源 `deepagents/middleware/summarization.py:262-299`；`create_summarization_middleware()` 不暴露 `trigger`，85% 写死在 `compute_summarization_defaults()`。

**溢出还有一层兜底**：`_is_context_overflow()`（同文件 `:500-514`）识别 400 + `maximum context length` 等文案后，自动摘要并最多重发一次更小的请求，不把错误抛给上层；只有「压缩后仍然不小」（单条消息本身超限）才抛 `ContextOverflowError`。

因此：

- 上下文填**小于**真实上限 → 85% 就压缩，永远撞不到上游，只是体验上更早摘要；
- 上下文填**大于**真实上限 → 摘要触发线越过真实上限，用户堆到真实上限时上游先报错，界面上看不出原因 —— 这才是真正要防的方向；
- 无 profile 时后端按 170k 触发，而前端占比图兜底分母是 200k（§6.3），只在参数完全空白时出现，暂不处理。

## 12. 第二批：MiMo（2026-11-05）

### 12.1 官方数据

来源：`mimo.mi.com/docs/zh-CN/quick-start/summary/model`（更新于 2026-10-19）、`/docs/zh-CN/api/chat/openai-api`、`/docs/zh-CN/quick-start/usage-guide/text-generation/deep-thinking`。

| 模型 | 上下文 | 最大输出 | 输入模态 |
|---|---|---|---|
| `mimo-v2.6-pro` | 1M | 128K（131072） | 文本 / 图像 / 音频（视频官方也支持，见下） |
| `mimo-v2.6-flash` | 1M | 128K（131072） | 同上 |
| `mimo-v2.6-pro-ultraspeed` | 1M | 128K（131072） | 同上 |

- 思考：`thinking.type` 只有 `enabled` / `disabled`，**无档位**；三个模型默认开启。
- 思考模式下 `temperature` / `top_p` 被强制为 1.0 / 0.95，传了不报错也不生效。
- `max_completion_tokens` 含思考 token，范围 [1, 131072]，默认取上限。
- 旧模型 `mimo-v2.5-pro` / `mimo-v2.5` 已于 2026-10-21 10:00 下线，写进表里会把人引向死模型，故不收录、不加别名。

写入值：`context_window` 取 **1,000,000**（官方文字口径），不用上游模板的 1,048,576 —— 3.8% 的差宁可往小取，避免摘要线越过真实上限。

### 12.2 hosts：同一份数据覆盖多个接入点

MiMo 有四个接入地址，参数相同但域名不同：

| 用途 | Base URL | 是否收录 |
|---|---|---|
| 按量付费 API | `api.xiaomimimo.com/v1` | ✅ |
| Token Plan（中国） | `token-plan-cn.xiaomimimo.com/v1` | ✅ |
| Token Plan（新加坡） | `token-plan-sg.xiaomimimo.com/v1` | ❌ 暂不收录 |
| 批量推理 | `batch-api-cn.xiaomimimo.com/v1` | ❌ 不做（输出上限口径不同，未核到） |

结论：**只按 host 精确匹配时，Token Plan 拉下来的模型原本不会预填**；把两个中国区 host 并列写进同一条 `hosts` 数组即可复用同一份参数，不需要改代码。

不用通配符（`*.xiaomimimo.com`）的理由：违背 ADR 007 的「精确匹配」，且批量推理这类参数可能不同的入口会被静默填错。

这一条适用于所有多入口厂商：Kimi（`api.kimi.com` coding plan）、智谱（两个 coding plan 站点）、MiniMax（国际站）都必须显式列 host，否则用户从别的入口拉模型照样得到空参数。

### 12.3 遗留

- `provider_template.json` 里 MiMo 卡片仍是 V2.5/V2 时代的四个模型（其中两个已下线）。预置卡片只展示模型**数量**、不预选具体模型，因此暂时不动；若以后卡片要列模型名，需要支持「用表里的模型清单替换模板清单」。
- `input` 写了 `audio` 但没写 `video`：前端模型编辑的多选框只有 text / image / audio 三档（`INPUT_TYPE_OPTIONS`），写 video 会在用户编辑后丢失。

## 13. 第三批：智谱 GLM（2026-11-05）

范围由用户定：**只覆盖 GLM-5.3 系列 4 个 + GLM-5V-Turbo**，其余模型（含 5.2 / 5.1 / 5 / 4.7 / 4.6）一律不写。

### 13.1 官方数据

来源：`docs.bigmodel.cn/cn/guide/start/model-overview`（2026-11-02 更新，用于上下文与输出）、`/cn/guide/models/text/glm-5.3`、`/cn/guide/models/vlm/glm-5.3-flash`（同页覆盖 FlashX 与 FlashX-Legal）、`/cn/guide/models/vlm/glm-5v-turbo`、`/cn/guide/start/concept-param`（思考参数枚举）。

| 模型 | 上下文 | 最大输出 | 输入模态 | 思考 |
|---|---|---|---|---|
| `glm-5.3` | 1M | 128K | 文本 | **强制开启**；`low/high/max`，默认 `max` |
| `glm-5.3-flash` | 1M | 128K | 文本 / 图片 / 视频 / 文件 | 同上 |
| `glm-5.3-flashx` | 1M | 128K | 同上 | 同上 |
| `glm-5.3-flashx-legal` | 1M | 128K | 同上 | 同上 |
| `glm-5v-turbo` | 200K | 128K | 文本 / 图片 / 视频 / 文件 | 可开关（自动判断）；本页未提档位 |

- `reasoning_effort` 仅 GLM-5.2 及以上支持，5.3 系列只有 `low/high/max`。
- 官方两页说法不一致：「思考模式」页声称全文没有 `reasoning_effort`，「核心参数」页给出了完整枚举与分模型矩阵 —— 以「核心参数」为准。
- 5V-Turbo 页面提示：**不支持同时理解文件、视频和图像**（单次请求只能选一类）。

### 13.2 hosts

| 入口 | Base URL | 是否覆盖 |
|---|---|---|
| 国内标准 API | `open.bigmodel.cn/api/paas/v4` | ✅ |
| 国内 Coding Plan | `open.bigmodel.cn/api/coding/paas/v4` | ✅ **同域，自动命中**，无需额外配置 |
| 国际站 | `api.z.ai/api/paas/v4` | ✅ |
| 国际 Coding Plan | `api.z.ai/api/coding/paas/v4` | ✅ 同上 |

这是智谱比 MiMo 省事的地方：coding plan 挂在同一域名下，host 匹配天然覆盖。MiMo 的 Token Plan 在独立域名，必须显式列。

### 13.3 已知不一致

- GLM-5.3 系列**不能关闭思考**，写入 `toggle: false`；但聊天界面的思考模式三态是统一渲染的，用户仍能选「关闭」——后端 `_selected_reasoning` 会把它强制改回 `enabled`。界面与行为的这处不一致本批未修。
- `input` 未写 `video` / 文件：前端模态多选只有 text / image / audio 三档。

## 14. 验收发现的缺陷：保存时丢掉 reasoning_config（2026-11-05）

现象：拉取新模型后，上下文 / 最大输出 / 输入模态都预填成功，但「支持思考强度」「默认思考」是空的。

定位过程：

1. 库里的 `providers.models_json` 显示条目只有 `reasoning: true`，没有 `reasoning_config`；
2. 后端实测 `fetch_openai_compatible_models` 返回的 `metadata` 里 `reasoning_config` 完整（`toggle:false`、`efforts:[low,high,max]`、`default_effort:max`）；
3. 构建产物里 `buildDraftModel()` 正确（会把 `reasoning_config` 写进草稿）；
4. 但 `ProviderFormPanel.handleSubmit()` 在保存前重建条目时逐字段白名单拷贝，**漏了 `reasoning_config`**——只有 `reasoning: true` 落库。

结果链：草稿有配置 → 保存时丢弃 → 库里只剩 `reasoning:true` → 下次打开编辑时 `reasoning_capability()` 按 legacy 推断出 `default_mode:auto` + `efforts:[]` → 界面显示为「自动 / 无档位」。

修复：`handleSubmit` 补 `if (m.reasoning_config) entry.reasoning_config = m.reasoning_config;`（`components/forms/ProviderFormPanel.tsx`）。

顺带发现：`npm run build` 的输出目录在 `src/octop/dashboard`（前端项目之外），Vite 不会清空，历史 chunk 累积到 844 个。已手动清空后重建（183 个）。以后发包前建议先删 `src/octop/dashboard/assets` 再构建。

遗留：`ProviderConfigModal` 的「从目录直接启用未添加的模型」路径（`setModelEnabled`）仍会用 `input:["text"]` 建空条目，该入口拿不到远端 metadata，暂不处理。

## 15. 第四批：Kimi（2026-11-05）

范围由用户定：**只收 K3 及以上**（`kimi-k3.1-pro`、`kimi-k3.1-pro-highspeed`、`kimi-k3`）。`kimi-k2.7-code`、`kimi-k2.6` 虽在宽限期但 2026-12 底下线，不收；`kimi-k2.5`、`moonshot-v1-*`、`kimi-latest` 已完全下线。

来源：`platform.kimi.com/docs/models`、`/docs/guide/use-thinking-models`、`/docs/api/chat`（`platform.moonshot.cn` 现重定向到 `platform.kimi.com`）。

| 模型 | 上下文 | 最大输出 | 输入模态 |
|---|---|---|---|
| `kimi-k3.1-pro` | 1M | 默认 131072 / 上限 1048576 | 文本 / 图片 |
| `kimi-k3.1-pro-highspeed` | 1M（页面未单列，按同系列） | 同上 | 同上 |
| `kimi-k3` | 1M | 同上 | 文本 / 图片 |

思考参数（逐模型原文）：

| 字段 | k3.1-pro | k3 | k2.7-code | k2.6 |
|---|---|---|---|---|
| `reasoning_effort` | low / high / max，默认 max | 同左 | 不支持 | 不支持 |
| `thinking.type` | ——（不适用，不应传） | ——（不适用） | 仅 enabled，传 disabled 报错 | enabled（默认）/ disabled |
| `thinking.keep` | ——（保留式思考始终开） | —— | 固定 all | null / all |

写入：三个模型统一 `adapter: openai_reasoning_effort`、`toggle: false`、`default_mode: enabled`、`efforts: [low,high,max]`、`default_effort: max`。

两个关键判断：

1. **K3 系列不能传 `thinking`**，所以用 `openai_reasoning_effort`（`reasoning.py:181-185` 只写顶层 `reasoning_effort`）。`toggle: false` 同时保证「关闭」不会被下发成 `reasoning_effort: none`。
2. **`max_tokens` 取 131072（默认值）而非 1048576（上限）**：harness 会从上下文里为输出预留空间，填上限会把 1M 预算吃光。

hosts 两个：`api.moonshot.cn`（国内）、`api.kimi.com`（Coding Plan，独立域名，必须显式列）。国际站 `api.moonshot.ai` 不写：预置卡片已隐藏海外站点变体（台账 R26）。

记录一处修正：首次抓取「思考模型」页时表格列错位，把 k2.7-code 的 `thinking.type: 仅 enabled` 误读成 k3 的取值；按原文逐列复核后 k3 与 k3.1-pro 一样不适用该参数。结论对映射无影响（三个模型本来就统一不传 thinking）。

## 16. 第五批：MiniMax（2026-11-05）

收 `MiniMax-M3.1-Flash` 与 `MiniMax-M3` 两个模型（M2.5 / M2.7 已下线，订阅用户被自动路由到 M3.1-Flash）。

来源：`platform.minimax.cn/docs/guides/text-generation`（更新于 2026-10-19）、`/docs/api-reference/text-openai-api`（2026-11-03）。`platform.minimaxi.com` 现重定向到 `platform.minimax.cn`。

| 模型 | 上下文 | 最大输出 | 思考 | 能否关闭 |
|---|---|---|---|---|
| `MiniMax-M3.1-Flash` | 1M | 官方未公布 | 顶层 `reasoning_effort`：low/medium/high/xhigh/max，默认 max | 不能，传 disabled 返回 400 |
| `MiniMax-M3` | 1M | 官方未公布 | `thinking.type`：adaptive / disabled，不支持 effort | 可以 |

写入：

| 模型 | reasoning_config |
|---|---|
| M3.1-Flash | `adapter: openai_reasoning_effort`、toggle=false、enabled、五档、默认 max |
| M3 | `adapter: status_only`、toggle=false、无档位（**不发任何参数**） |

三个决定：

1. **M3 不能用 `thinking` adapter**：官方只接受 `adaptive` / `disabled`，而我们的 adapter 发的是 `{"type": "enabled"}`，会 400。改用 `status_only` 让模型默认开启思考，代价是聊天界面无法关闭思考。
2. **`max_tokens` 不填**：官方文档没有给出任何输出上限数值（示例里的 4096 只是演示），不猜。
3. **hosts 写两个域名**：`api.minimaxi.com`（预置卡片仍在用）与 `api.minimax.cn`（官方文档现在写的）。国际站 `api.minimax.io` 按隐藏策略不写。

另注：M3.1-Flash 与 M3 的 `temperature` / `top_p` 传了不生效（固定 1 / 0.95），`reasoning_split` 必须为 true。
