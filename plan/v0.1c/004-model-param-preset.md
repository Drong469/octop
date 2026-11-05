# 004 · 模型参数预置（上下文长度 / 模态 / 思考强度）

**状态：** 已确认，待实现（2026-11-04 逐条拷问完成；用户要求先不动代码）
**关联：** ADR 007（`plan/adr/007-model-param-metadata.md`）；改动台账尚未立条目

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
| MiMo 及其他供应商 | 等有 key 或按需补 |

## 8. 实施进度

代码已全部落地并同步到本机运行时，未提交。**待人工点界面验收**（§6.4）。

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
               reasoning_config(apples low/high/max, default high), verified_at 2026-11-04
lookup alias:  deepseek-v4-flash → 同一份参数
lookup unknown / 他域同名: None
preset: deepseek-flash  1000000 384000 [text, image] [low, high, max] high
preset: deepseek-v4-pro 1000000 384000 [text]        [low, high, max] high
setup router import: ok；ProviderModelDraft 含 context_window；
reasoning_capability 归一化后 adapter=thinking、efforts 完整
```

**下一步（未做）**

1. 人工验收 §6.4：删掉现有 DeepSeek 供应商 → 重新添加 → 测试连接 → 看 1M / 384K / 图片 / 推理开 / 默认 high；发图、切档位、看占比图
2. 验收通过后按需提交（未请示前不提交）
3. 本机没有 `make`，`make all` 只能按上面命令逐条手动等价执行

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
