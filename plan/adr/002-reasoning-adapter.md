# 思考强度走既有 provider adapter 映射，落点是 `configurable.model_settings`

**Status:** Accepted
**Date:** 2026-10-26
**资料：** `plan/archive/v0.1b/006-reasoning-effort.md`

## 背景

对话框里能选 thinking low / high，`threads` 表也存了 `reasoning_mode` / `reasoning_effort`，但发给模型的 HTTP 请求里**没有这个参数**——选 low 和选 high 发出的请求完全一样，所以也不会因为档位非法而报错。

根因是位置错误，不是能力缺失：

- `api/routers/chat/turn.py` 把强度写进 turn 的 `metadata`；
- harness 侧只读 `configurable["model_settings"]`（`octop_harness/middleware/model_settings.py`），再合并进每次模型调用。

排查中确认：provider 侧的 adapter 映射**早已实现**——`infra/agents/providers/reasoning.py` 的 `reasoning_request_parameters` 覆盖 9 种协议（OpenAI / Anthropic / DashScope / OpenRouter / thinking 系），网关侧 `_resolve_reasoning_overrides` 也已按 turn → thread → 用户偏好三级取值。结果只是被塞进了 `configurable["octop_reasoning_overrides"]` 这个 harness 不认识的键。

## 决策

**不新写实现，只搬家。** `infra/agents/manager.py:3499 _apply_reasoning_overrides` 把 `octop_reasoning_overrides` 的 `model_fields` 与 `extra_body` 合并进 `configurable["model_settings"]`。

放在 `_prepare_stream_request` 的**最后一步**是刻意的：先让 agent 级 `model_settings` 合并完，再叠加本轮的 `reasoning_effort`，否则会被前者覆盖。

harness、LangChain、workflow、打包流程均不需要改动。

## 边界

| 输入 | 行为 | 理由 |
|---|---|---|
| `mode=auto` | 不注入（开关与强度都不发） | "自动" = 不干预上游，全用供应商默认 |
| `mode=disabled` | 暂不注入 | `reasoning_effort: "none"` 只有部分模型支持，贸然发送会 400 |
| 非 OpenAI 兼容协议 | 不注入 `reasoning_effort` | Anthropic 用 `thinking: {type, budget_tokens}`，混用会被拒或静默忽略 |
| effort 不在模型声明的 `efforts` 里 | 不注入 | 拦历史数据与手改 JSON；声明列表为空时放行，交上游判定 |

存储层不动：切回"开启"时沿用 `threads.reasoning_effort` 上次的选择，符合"自动只是本次不干预"。

## 证据

MiMo 对任意档位宽容（实际不分级），不能当探针。改用 **DeepSeek + 自造档位 `demo`**：`demo` 写在模型声明的 `efforts` 里，能过白名单，但对上游非法。

```
Error code: 422 - reasoning_effort: unknown variant `demo`,
expected one of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `ultra`, `max`
```

参数确实进了 HTTP 请求体，且上游会解析它。换成 `high` 同一路径正常返回，界面显示"1 次深度思考"。

## 已知偏差

- `plan/archive/v0.1b/006-reasoning-effort.md` 的 §10.1 写的三个符号 —— `infra/agents/reasoning_settings.py`、`_apply_reasoning_effort`、`get_provider_kind` —— **从未存在于最终实现**。那是"发现既有 adapter 能力之前"的中间稿。实际实现只有 `manager.py:3499 _apply_reasoning_overrides`，已核对。
- 422 报错时界面文案是"该接口可能不接受用量字段，可关闭实时 Token 后重试"，把错误归因到用量字段上。属既有问题，未修，排查时别被它带偏。

## 后果

- 单测 `tests/unit/agents/test_reasoning_settings.py` 覆盖纯函数与接线；E2（mode 三态 × 协议 × 档位合法性的组合单测）仍未补齐。
- E4（把 MiMo 的 `efforts` 收窄为 `["high"]`）未做：属配置层调整，只为避免误导，不改代码。
