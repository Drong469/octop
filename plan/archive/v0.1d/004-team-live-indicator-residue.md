# 004 · 团队会话「正在回答」残留

> 2026-11-30。团队房间在成员回答结束后，底部仍显示「某某 正在回答」。本期决定先记录、不修。

## 现象

团队房间（团队 `599AJA`，会话 `thr_01M8NESYZ7RR7NJ74790FN8M28`）中：

- 成员（`3CQ7WS`「热点记者」）已输出完整答复，气泡内有「编辑了 3 个文件」卡片；
- 主持人已发出收尾消息（`team_wrapup`），会话不再产生新的流式内容；
- 底部状态条仍显示「热点记者 正在回答」，刷新页面后消失。

## 定位

该状态完全在前端，与后端成员是否在跑无关。

| 环节 | 位置 | 行为 |
|---|---|---|
| 状态位 | `dashboard/src/pages/Chat/hooks/chatStore.ts:263-267` | `liveSpeakers` 为前端内存集合 |
| 点亮 | `chatStore.ts:1193`（`token`）、`:1205`（`reasoning`）、`:1212`/`:1217`（工具帧） | 收到帧即标记该发言人在「回答中」 |
| 熄灭 | `chatStore.ts:1241`（该发言人的 `done`）、`:1228-1234`（主持人收尾时 `pruneIdleLiveSpeakers`） | `pruneIdleLiveSpeakers` 只清「没有 streaming 气泡、也没有未完成工具调用」的发言人（`chatStore.ts:439-460`） |
| 展示 | `dashboard/src/pages/Chat/components/generatingGate.ts:11-19`、`GeneratingIndicator.tsx:38-53` | `isStreaming || liveSpeakers` 非空即显示；有名字时用「{{name}} 正在回答」 |

### 复现

用临时 vitest 探针按下列帧序（与本次运行一致）注入，结果 `liveSpeakers = ["member"]`，成员气泡状态为 `["streaming", "done"]`，主持人收尾后仍未清空：

```text
成员增量 token → 成员 done（气泡置 done、清 live）
→ 成员同一份完整文本的 token 再到一次
→ 主持人收尾 token + done(team_wrapup)
```

成因在两处：

1. `chatStore.ts:1546-1560`：内容相同或 `startsWith` 的 token 命中已 `done` 的气泡时，把状态从 `done` 改回 `streaming`（本意是支持 `done` 之后成员继续输出）。
2. `chatStore.ts:1193`：token 一到就先 `markSpeakerLive`，不区分这条 token 是否重复。

气泡一旦回到 `streaming`，`pruneIdleLiveSpeakers` 就把它当作仍在生成，收尾清理不再生效，提示只能等刷新页面才消失。

### 另一条兜底缺口

`finish()`（`chatStore.ts:2347-2367`）、WebSocket `onclose`、`turn_status` 转 idle（`:2429-2436`）、看门狗封口（`:610-635`）都不清 `liveSpeakers`（注释写明「成员可能继续生成」）。因此只要漏掉一次成员 `done`，同样会一直挂着。

本次运行里也能看到重复推送的痕迹：同一会话的收尾消息在库里存了两条完全相同的内容（seq 50、51）。

### 二次复现（2026-11-30 13:49）

另一个团队（`EVRB9F`「测试团队2」，成员 `H2PTYQ`「财报分析专家」），会话 `thr_01M8NFVSETAPNN51F20KKZ0FXH`，底部显示「财报分析专家 正在回答」。库里时间线：

| seq | 角色 | 发言人 | 时间 | 内容 |
|---|---|---|---|---|
| 41 | ai | H2PTYQ | 13:49:01 | 完整答复（含「编辑了 3 个文件」） |
| 42 | ai | EVRB9F | 13:49:03 | 主持人收尾 |
| 43 | ai | EVRB9F | 13:49:03 | 与 42 完全相同的收尾（重复推送） |

成员的最后一条消息早于收尾 2 秒，说明成员已经结束，提示属于同一类残留；本次同样存在重复收尾帧。因为 `liveSpeakers` 只在前端内存，库里看不到当时的帧序，具体是「重复 token」还是「`done` 丢失」无法从持久化数据区分，两者落在同一处清理缺口（见下节）。

### 上游现状（2026-11-30 核对 `upstream/main`）

未修复，也不能直接摘补丁：

| 检查点 | 上游 `dashboard/src/pages/Chat/hooks/chatStore.ts` |
|---|---|
| token 点亮 | `1507-1519`：`if (!snapshot \|\| liveCatchup) markSpeakerLive(...)`，与本地一致，仍不判重复 |
| 已结束气泡续写 | `2057-2067`：`status: target.status === "done" ? "streaming" : target.status`，与本地一致，重复 token 仍会把 done 改回 streaming |
| 收尾清理 | `1554-1560`：仍只在 `team_wrapup` 时 `pruneIdleLiveSpeakers` |
| 流结束 | `2919-2939` 的 `finish()` 与本地一致，不清 `liveSpeakers` |

上游分叉后新增的是 `turnId`/`bubbleMatchesTurn`、`team_live` 快照补播、`hitl_paused` 分支，均与本问题无关。因此这一项只能本地修，后续跟随上游时注意该文件会持续分叉。

## 结论

- 判定为前端状态清理缺陷，不是成员真的还在执行，也不是模型或工具问题。
- 触发条件是「成员 `done` 之后又收到该成员的重复/补充 token」，或「该成员的 `done` 帧丢失」。
- 本期不修，先记录；演示前如复现，刷新页面即可消除。

## 修法草案（待排期）

1. 重复 token 不再点亮：token 分支里先判断「该发言人最后一条文本气泡已是 `done` 且内容完全相同」，命中则直接丢弃，不 `markSpeakerLive`、不重开气泡。
2. 收尾与断流补清理：`finish()`、`turn_status` 转 idle、看门狗封口时调用 `pruneIdleLiveSpeakers`，覆盖 `done` 丢失的情况。
3. 配套 vitest：重复 token 不复活气泡；主持人收尾后 `liveSpeakers` 为空；`done` 丢失时封口会清空。

## 附：验收与排期条件

- 再次出现时先确认：刷新页面是否消失（消失即本问题）；团队运行结束后成员是否仍有 `tool_call_chunk`/`token` 帧到达。
- 需要修时按上面三项一起改，改完需重新出包（版本顺延）。
