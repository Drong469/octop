# 005 · 中断并发送

> 2026-12-01。助手输出过程中队列里的消息支持「中断当前输出并发送此消息」：掐断当前回合、保留已生成内容、立刻开新回合。

## 诉求

两个诉求合在一起：

1. 助手正在跑长任务时，用户想改方向，不想等整轮结束才被读到；
2. 交互上对齐 CodeBuddy 的队列条目菜单「中断当前输出并发送此消息」。

排队的现状是：流式期间回车进客户端队列，`isStreaming` 由 true 变 false 时才发出下一条。

## 上游核对

上游有相关能力，但不是同一件事，没有可搬运的实现。

| 项 | 上游 steer | 本期要做的硬中断 |
|---|---|---|
| 提交 | `ebcdbf9b`（PR #1988，issue #1300），26 文件 +2267/−88 | — |
| 语义 | 不打断当前回复，在安全边界把纠正指令插入**同一回合** | 立刻停止输出，新消息成为**新回合** |
| 文案 | `"hint": "在不打断当前回复的情况下投递纠正指令"` | 「中断当前输出并发送此消息」 |
| 边界 | 纯文本回答绝不打断（提交说明原文：“a pure-text answer is never interrupted”）；只在工具批次结束后、模型首个输出前抢占 | 任意时刻，包括工具执行中途 |
| 依赖 | `octop-gateway>=1.0.1`；harness 前后都是 `>=1.0.2` | 无新增依赖 |

搬运的成本不在代码量，而在分叉：该提交改动的 `ws.py`、`chatStore.ts`、`ChatInput.tsx`、`index.tsx`、两个 locales 在本仓库都已分叉，且上游版本叠加了 history v2 重构与 `turn.started/ended` 协议。即使搬过来也只得到软中断。因此本地实现硬中断。

## 定位

行号是 2026-12-01 的快照，以函数名为准。

| 环节 | 位置 | 行为 |
|---|---|---|
| 流式期间回车 | `dashboard/src/pages/Chat/components/ChatInput.tsx::handleSubmit` | `isStreaming` 时走 `onQueue`，不进发送 |
| 队列本体 | `dashboard/src/pages/Chat/hooks/useChatMessageQueue.ts::useChatMessageQueue` | 每线程 FIFO，上限 10；`isStreaming` true→false 时 `scheduleFlush` |
| 队列发送 | `dashboard/src/pages/Chat/index.tsx::flushQueuedItem` | 复用 `handleSend`，带完整 overrides，失败 toast 并返回 false |
| 取消 | `dashboard/src/pages/Chat/hooks/chatStore.ts::cancelStream` | 发 `{type:"cancel"}`、半截气泡置 `done`、清流式状态、发 `streamCancelled` |
| 回合 socket | `chatStore.ts::sendTurnWebSocket` | 每回合新建 socket；已存在则先关闭旧的（不取消服务端回合） |
| 状态切换 | `chatStore.ts::sendTurn` | 旧回合仍在流时 abort 旧 controller；随后 `beginStream` 把 `isStreaming` 置真 |
| 服务端取消 | `src/octop/api/routers/chat/ws.py`（`cancel` 分支） | `cancel_stream` + `mark_turn_idle` |
| 抢占实现 | `octop_harness/agent.py::_iter_until_cancelled` | 用 task 竞争抢占阻塞的 `__anext__`，不等下一个 token |
| 串行化 | `src/octop/infra/gateway/ws/ws_channel.py::get_debounce_key` | 同一 thread 的入站消息串行，新回合不会与旧回合交错 |
| 半截落盘 | `src/octop/infra/gateway/process/processor.py::_persist_incomplete_turn` | 「Keep partial tokens when a turn is stopped or fails」，随后补 `done` 帧 |
| done 帧 | `processor.py::_done_chunk` | 只有 `type`/`conversation_mode`/`pending_plan_path`，**没有回合 id** |

最后一条是本功能唯一的"改动既有行为"的原因：没有回合 id，就无法在协议层区分上一个回合的收尾帧，只能在客户端按 socket 身份丢弃。

## 实现

三步：**出队 → 取消 → 直接发送**，全部复用现有函数，后端零改动。

1. `useChatMessageQueue` 导出 `requeueFront`（原本就有，用于失败回滚）。
2. `ChatQueuedMessages` 增加可选 `onInterrupt`，在删除按钮左侧渲染一个 `Zap` 图标按钮（`title`/`aria-label` 取 `chat.queue.interrupt`）。不传则不渲染，回车仍排队。
3. `ChatInput` 透传 `onInterruptQueued`。
4. `index.tsx` 的 `interruptQueuedItem`：`reclaim` 取出条目 → `cancelStream()` → `flushQueuedItem(item, ctx)`；失败则 `requeueFront` 并清标志。
5. `chatStore` 两处 `ws.onmessage` 开头加 `if (liveSockets.get(sessionId) !== live) return;`。

可见条件：`isStreaming && !isTeamChat && !hasPendingHitlPause`。

### 时序（正常路径）

```
用户    ChatQueuedMessages  ChatInput   index.tsx            chatStore                 WS1(旧回合)      Server(gateway)         WS2(新回合)
 | 点「中断并发送」|              |            |                     |                       |                 |                    |
 |---------->| onInterrupt(id)|            |                     |                       |                 |                    |
 |           |--------------->| 透传 id     |                     |                       |                 |                    |
 |           |                |----------->| ① reclaimQueued(id)   |                       |                 |                    |
 |           |                |            | ② cancelStream(tid)   |                       |                 |                    |
 |           |                |            |-------------------->| 发 {type:"cancel"} --->|                 |                    |
 |           |                |            |                     | 半截气泡→done          | cancel_stream-->| harness.cancel()   |
 |           |                |            |                     | isStreaming=false      |                 | 抢占阻塞的 await    |
 |           |                |            |                     | emit streamCancelled   |                 |                    |
 |           |                |            | ③ flushQueuedItem    |                       |                 |                    |
 |           |                |            |   → handleSend       |                       |                 |                    |
 |           |                |            |   → sendTurn         |                       |                 |                    |
 |           |                |            |-------------------->| beginStream(置真)      |                 |                    |
 |           |                |            |                     | closeLiveSocket(WS1) X |                 |                    |
 |           |                |            |                     | 新建 WS2 --------------------------------------------->| open        |
 |           |                |            |                     |                       |                 | user_turn          |
 |           |                |            |                     |                       | 旧回合 finally: | 排队(thread 串行)   |
 |           |                |            |                     |                       | _persist_incomplete_turn（半截落盘）
 |           |                |            |                     |                       | done→hub→WS1(已关闭，丢弃)
 |           |                |            |                     |<------------------------------------------ token … done
```

### 时序（迟到 done 帧）

```
旧回合 done 从 hub 推出
  ├─ WS1 已 close → 浏览器不派发 → 无影响
  └─ 已派发进 onmessage（取消与关闭之间的极短窗口）
       ├─ 无守卫：handleHarnessChunk → "done" 分支
       │          → 封口新回合气泡 + 清 isStreaming → UI 卡在"已完成"
       └─ 有守卫：liveSockets.get(sessionId) !== live → return
```

### 队列二次触发的兜底

`cancelStream` 会把 `isStreaming` 置 false，若发送路径先 `await`（带附件时先上传），队列的 idle 边沿可能提前把下一条冲出去。用一个 `interruptingRef` 在中断期间让 `shouldDeferQueueFlush` 返回 true，新回合 `isStreaming` 变真时清除；发送失败立即清除。

## 效果

- 半截回答保留在气泡里，与点「停止」一致，不额外加标记。
- 历史落盘沿用原路径：`complete`，工具调用不配对时降级 `partial`。
- 模型上下文：半截回答只进展示归档，不进 harness 检查点，新回合从上次完成的检查点开始。
- 工具中途中断的副作用（已写文件、已起进程）不回滚。
- 团队房间、HITL 审批暂停期间不显示该动作。

## 实测

- `npx tsc -b` 通过。
- `npx eslint src/pages/Chat` 仅剩 1 个既有错误（`chatStore.ts` 的 `no-extra-boolean-cast`，HEAD 上已存在）与若干既有 warning。
- `npx vitest run src/pages/Chat`：新窗口内 3 个文件、15 个用例通过。其中「旧 socket 迟到 done」用例在临时关掉守卫后确实失败（`expected false to be true`），守卫的因果被验证。
- 全量 `src/pages/Chat`（92 文件）在满负载下有 3 个既有用例超时失败，单独复跑全部通过，与本改动无关。

## 未决问题

- 历史状态无法精确标成"已中断"：取消时 harness 流是干净结束的。若以后要精确标记，需要在收到 `cancel` 时记一个线程级标记，并在 `_record_turn_history` 里传 `completed=False`。
- 团队会话的中断语义未定义（多个成员可能同时在输出），本期不做。
- `done` 帧缺少回合 id 属于协议缺口；客户端的 socket 身份守卫只是绕开。若上游后续在 `done` 上加回合标识，可以改成更直接的按回合过滤。
