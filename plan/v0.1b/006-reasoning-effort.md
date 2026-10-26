# 006 · 思考强度（reasoning effort）落地

> 状态：根因已定位、链路已实证，方案待实施（2026-10-26）
> 定位：解决「对话框里能选思考强度，但实际不生效」的功能缺口。
> 前序：无。本文件独立成篇，不并入 `001` 的 UI 台账。

## 1. 背景

需求方要求：对话框模型选择器里可以设置思考强度（low / medium / high），并真正影响模型请求。

现状（2026-10-26 实测）：

| 层 | 状态 |
|---|---|
| 模型配置页「模型能力」表单 | ✅ 可配置档位、默认档位、协议 |
| 对话框模型行 | ✅ 有大脑图标与 low/high 选项 |
| `threads` 表 | ✅ 记录 `reasoning_mode` 与 `reasoning_effort` |
| 发给模型的请求 | ❌ **完全没有该参数** |

表现：选 low 与选 high 发出的请求完全相同，因此也不会因档位非法而报错。

## 2. 根因

`api/routers/chat/turn.py:334` 把强度写进了 turn 的 **`metadata`**：

```python
metadata["reasoning_effort"] = turn.reasoning_effort
```

而 harness 侧读取的是 **`RunnableConfig.configurable["model_settings"]`**（`octop_harness/middleware/model_settings.py:28-32`）。两个位置不同，于是值被记录下来却无人消费。

**这是位置错误，不是 harness 能力缺失。**

## 3. 机制（每层均已核实）

| 层 | 位置 | 行为 |
|---|---|---|
| 请求载体 | `octop_harness/request.py:67` | `ChatRequest.configurable: dict[str, Any]`，任意键透传 |
| 中间件 | `octop_harness/middleware/model_settings.py:20-32` | 把 `configurable["model_settings"]` 合并进 `request.model_settings` |
| 中间件注册 | `octop_harness/agent.py:1489` | `ModelSettingsMiddleware` 默认启用 |
| LangChain 消费 | `langchain/agents/factory.py:1431-1439` | `model.bind_tools(tools, **request.model_settings)` / `model.bind(**...)` |
| 请求体构造 | `langchain_openai/chat_models/base.py:1720` | `payload = {**self._default_params, **kwargs}` |

结论：只要 Octop 把强度放进 `configurable["model_settings"]`，它就会自动进入 HTTP 请求体。

## 4. 实证（2026-10-26）

用 `httpx.MockTransport` 拦截真实请求，不联网、不产生费用：

```
--- without settings ---
body keys: ['messages', 'model', 'stream']
reasoning_effort: None

--- with bind(reasoning_effort='high') ---
body keys: ['messages', 'model', 'reasoning_effort', 'stream']
reasoning_effort: high
```

说明 `bind` 产生的 kwargs 确实进入请求体，整条链路成立。

## 5. 方案：只改 Octop

排查中发现更完整的事实：**adapter 映射早就实现了**，只是结果放错了键。

| 环节 | 现状 |
|---|---|
| `providers/reasoning.py:160` `reasoning_request_parameters` | 已按 9 种 adapter 生成 `{model_fields, extra_body}`，覆盖 OpenAI / Anthropic / DashScope / OpenRouter / thinking 系 |
| `gateway/process/processor.py:1358` `_resolve_reasoning_overrides` | 已按 turn → thread → 用户偏好三级取值并调用上述函数 |
| `gateway/process/harness_request.py:283` | 结果写进 `configurable["octop_reasoning_overrides"]` |
| harness | **只读 `configurable["model_settings"]`**，不认识上面那个键 |

所以方案是「搬家」而不是「新建」：在 `_prepare_stream_request` 里把 `octop_reasoning_overrides` 的 `model_fields` 与 `extra_body` 转成 `model_settings`。

```python
settings = dict(configurable.get("model_settings") or {})
settings.update(overrides.get("model_fields") or {})
settings["extra_body"] = {**settings.get("extra_body", {}), **overrides.get("extra_body", {})}
configurable["model_settings"] = settings
```

harness、LangChain、workflow、打包流程**均不需要改动**。

早期曾实现过一版独立的 `reasoning_settings.py`（自己判断协议与档位），在发现上述既有能力后删除——重复实现 adapter 映射会与 `reasoning.py` 漂移。

## 6. 边界（实施时必须处理）

| 项 | 规则 | 理由 |
|---|---|---|
| 协议 | 只对 OpenAI 兼容协议注入 `reasoning_effort` | Anthropic 用的是 `thinking: {type, budget_tokens}`，混用会被上游拒绝或静默忽略 |
| `mode=auto` | 不注入 | 让模型用自身默认档位 |
| `mode=enabled` 且 effort 为空 | 不注入 | 无有效值 |
| `mode=disabled` | 暂不注入（后续评估 `"none"`） | `reasoning_effort: "none"` 只有部分模型支持，贸然发送会报 400 |
| 档位合法性 | 只接受模型 `reasoning_config.efforts` 里声明过的值 | 防止历史数据或手改 JSON 出现未声明档位；**注意**：白名单来源于用户配置，拦不住「配置本身与模型真实能力不符」的情况，那属于配置责任 |
| 团队 Host / 子 agent | 与主对话一致，不特殊处理 | 走同一条 stream 链路 |

## 7. MiMo 的真实行为（2026-10-26 核实）

早期假设「MiMo 只支持 high，发 low 会报错，可用作探针」。经官方文档与第三方实现核实，**该假设不成立**：

| 来源 | 结论 |
|---|---|
| MiMo 官方文档（OpenAI 兼容 + Responses API） | `reasoning` 是**对象**参数；`none` 关闭思考，其余取值行为一致，未提供档位语义 |
| 第三方 Provider 插件（Xiaomi MiMo） | 明示「MiMo 并不真正分级：none 关闭思考，其余取值效果完全一致」，保留 7 档只为兼容迁移 |
| 开源网关 PR（OmniRoute #15299） | 把 MiMo 的 `xhigh` 之类**强制钳制为 high**，说明网关层对越界值是容错而非报错 |

因此：**选 low 不报错，既可能因为没注入，也可能因为上游静默忽略**。报错不能作为验收信号。

验收改为看日志（§10.5）：`_apply_reasoning_effort` 会输出请求的 mode / effort、解析到的模型、协议类型、声明档位与最终注入结果。

补充：MiMo 即使收到 `low`，效果也等同 `high`，属于「参数被接受但无实际分级」。本功能真正的受益者是走 OpenAI 兼容协议、支持多档位的模型。

## 8. 待办

| # | 事项 | 状态 |
|---|---|---|
| E1 | `_prepare_stream_request` 注入 effort（含协议与档位校验） | ✅ 2026-10-26（见 §10） |
| E2 | 单测：`mode` 三态 × 协议 × 档位合法性的组合 | 待实施 |
| E3 | 实机验收：用一个会校验档位的上游做探针（DeepSeek 填 `demo`），预期 422 | ✅ 2026-10-26（见 §11） |
| E4 | 确认注入生效后，把 MiMo 的 `efforts` 收窄为 `["high"]` | 待实施（配置层，非代码；MiMo 实际不分级，收窄只是避免误导） |

### 10.5 诊断日志（2026-10-26 追加）

`_apply_reasoning_overrides` 输出一条 INFO：

```
Agent <id>: reasoning overrides → {'model_fields': {...}, 'extra_body': {...}}
```

- 日志出现 → 搬家成功，参数即将随请求发出
- 日志不出现 → `configurable["octop_reasoning_overrides"]` 为空，问题在网关取值阶段（thread / 用户偏好 / capability 缺失）

`octop.log` 与 `2026-10-26.log` 是两个文件：业务日志（含本条）写 `octop.log`，harness 日志写日期文件，排查时别只看一个。

## 11. E3 实机验收（2026-10-26）

### 11.1 方法

MiMo 对任意档位宽容，无法用作探针。改用 **DeepSeek + 自造档位 `demo`**：`demo` 写在模型声明的 `efforts` 里，能通过 `_selected_reasoning` 的白名单，但对上游是非法的。

### 11.2 结果

| 时间 | 注入内容 | 上游结果 |
|---|---|---|
| 11:25:10 | `{'extra_body': {'thinking': {'type': 'enabled'}, 'reasoning_effort': 'demo'}}` | **422**，被拒绝 |
| 11:25:41 | `{'extra_body': {'thinking': {'type': 'enabled'}, 'reasoning_effort': 'high'}}` | 正常，界面显示「1 次深度思考」 |

上游原文：

```
Error code: 422 - reasoning_effort: unknown variant `demo`,
expected one of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `ultra`, `max`
```

这是最硬的证据：参数确实进入了 HTTP 请求体，且上游会解析它。

### 11.3 顺带得到的事实

- DeepSeek 实际接受 8 个档位：`none / minimal / low / medium / high / xhigh / ultra / max`，比官方文档介绍的 `low/high/max` 更宽
- MiMo 接受任意值但不分级；DeepSeek 严格校验并返回 422 —— 两家上游的宽容度不同，配置时不能一概而论

### 11.4 「自动」语义对齐（2026-10-26）

定义：**自动 = 不干预上游**——开关不发，强度也不发，全用供应商默认。

| 层 | 改动 |
|---|---|
| 前端 | 「思考模式 = 自动」时不渲染强度列表，仅「开启」显示；模型行摘要同步显示「自动」 |
| 后端 | `_selected_reasoning` 在 `mode=auto` 时直接返回空 effort，各 adapter 分支的 `if selected_effort` 自然跳过 |

存储层不动：`threads.reasoning_effort` 保留上次选择，切回「开启」时能恢复，符合「自动只是本次不干预」的语义。

测试：`test_provider_reasoning.py` 补 3 条（thinking / openai 两种 adapter 在 auto 下均为空、enabled 仍正常下发）。

### 11.5 一个副产物问题

`demo` 报错后，界面提示是「该接口可能不接受用量字段，可关闭实时 Token 后重试」（`turn_failure` 把 422 归因成用量字段问题）。这个文案会误导排查方向，属既有问题，与本专题无关，未修。

## 9. 复现验证脚本

临时脚本（不入库）：构造 `ChatOpenAI` + `httpx.MockTransport`，对比 `bind(reasoning_effort=...)` 前后请求体的键集合。基线应只有 `messages / model / stream`，注入后多出 `reasoning_effort`。

## 10. E1 实施记录（2026-10-26）

### 10.1 改动

| 文件 | 内容 |
|---|---|
| `infra/agents/reasoning_settings.py`（新建） | 纯函数 `reasoning_model_settings(mode, effort, provider_kind, efforts)`：只有 `mode=enabled` + `provider_kind=openai` + effort 非空 + 命中已声明档位（未声明则放行）时，返回 `{"reasoning_effort": ...}`，其余一律 `None` |
| `infra/agents/providers/store.py` | 新增 `get_provider_kind(ref)`，按 `<provider>/<model>` 取协议类型 |
| `infra/agents/manager.py` | `_prepare_stream_request` 在 `apply_agent_runtime_to_stream_request` 之后追加 `_apply_reasoning_effort`；新增 `_request_model_ref` 解析本轮实际模型（request.model → configurable.model → 线程覆盖 → agent 默认 → 全局兜底） |

放在 `_prepare_stream_request` 的**最后一步**是有意的：先让 agent 级 `model_settings` 合并完，再叠加本轮的 `reasoning_effort`，避免被覆盖。

### 10.2 判断规则

| 输入 | 结果 |
|---|---|
| `mode="enabled"` + `efforts=["low","high"]` + effort=`high` | 注入 `{"reasoning_effort": "high"}` |
| `mode="auto"` / `"disabled"` | 不注入 |
| `provider_kind≠openai` | 不注入 |
| effort 不在 `efforts` 列表内 | 不注入 |
| 模型没有声明 `efforts`（`None` 或空） | 仍注入，交给上游判定 |
| effort 为空白 | 不注入 |

### 10.3 测试

`tests/unit/agents/test_reasoning_settings.py`，10 条：

- 纯函数 8 条：注入成功、auto、disabled、档位越界、非 OpenAI 协议、空白值、大小写归一、未声明档位放行
- 接线 2 条：`_prepare_stream_request` 在 `enabled` 下产出 `configurable.model_settings`；`auto` 下完全不产生该键

### 10.4 验证

- `tests/unit/agents` + `tests/integration/test_preferences_api.py`：765 passed / 6 skipped
- `ruff check` / `ruff format` / `mypy src/octop`：全部 `EXIT=0`
