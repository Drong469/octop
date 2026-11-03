# 不做「界面先出」：首屏仍等后端就绪

**Status:** Rejected
**Date:** 2026-10-28
**资料：** 完整方案与风险表见 `plan/archive/v0.1b/009-local-ui-first.md`（其 §11 决策记录 D1–D10 于 2026-10-28 按原始决策表回填）

## 背景

2026-10-27 本机实测（火绒与 Defender 同时在运行）：

| 场景 | 后端就绪 |
|---|---|
| 进程退出后再开（热） | 9.9s |
| 开机 5 分钟后启动 | 33.5s |
| 开机 2 分钟后启动 | 49.9s |

冷启分阶段实测（绿包副本 + 新路径触发杀软重扫，2026-10-27；归因用，对外口径见 `plan/architecture/startup.md`）：

| 阶段 | 耗时 | 文件打开次数 | 其中在 modules.zip 内 |
|---|---|---|---|
| `import octop.infra.server` | **18.44s** | 7,646 | 5,587 |
| `OctopServer.start()` | 18.87s | 2,600 | 1,012 |
| ├ `subagent_catalog.refresh` | 8.84s | — | — |
| ├ `_boot_runtime` | 9.55s | — | — |
| └ 专家库 + DB + migrations | 0.25s | — | — |
| `build_app()`（63 路由） | 3.96s | 497 | 246 |
| **到就绪** | **41.78s** | 10,743 | 6,845 |

`import` **热态**只需 6s，但冷态要 18.44s —— 6s 不能用于冷启动分析，它占冷启的 44%，是最大的单块。真机"开机 5 分钟后启动"实测 33.5s，与副本冷态 41.78s 的差异来自系统负载，两者不能互相拆解。

现状链路（`desktop/src/main.go`）：窗口先载壳内 splash（`assets/`，约 240KB），`boot()` 依次做 `ensurePortable`、单实例检查、`chooseFreePort`、`startOctop`、`waitHealth(base, 5*time.Minute)`（:231）；随后 `showDashboard()` 固定 `time.Sleep(2500 * time.Millisecond)`（:254）再 `window.SetURL(base)`，页面才换成后端托管的 dashboard。这 30 秒里用户只看得到 splash。

被否掉的提案（009）是：把 dashboard 编进壳（`go:embed`），壳自己出首屏，并在 Go 侧把 `/api/*` 反代到后端端口；前端加骨架屏与禁用态，数据到了再填。目标是"冷启 2~3 秒见到可辨认的界面"。

## 决策

不实施。首屏继续以后端就绪为前提，保留 splash 与"等 `waitHealth` 再 `SetURL`"的原链路。

方案本身（`/api` 的 A/B 两种走法、B1 混合形态、版本漂移兜底 C1、六条风险）留在 `009` 里，不在这里重述 —— 目的是将来重开时不必重新设计一遍，而不是留一份待办。

## 理由

1. **它改变的是感知，不是总时长。** 41.78s 里，`import` 18.44s + `start()` 18.87s + `build_app()` 3.96s，全部是"第一次从磁盘读"的成本。zip 已吸收 6,845 / 10,743 次读取，剩余 3,898 次落在 `octop/infra`（833）、`runtime/Lib`（330）与未入 zip 的第三方包（`docx` 94、`numpy` 82、`botocore` 73）上。这些没有一次性可消除的大块，但 `docx` 那 94 次来自 `api/routers/workspace.py:34` 的顶层 `from octop.infra.utils.doc_edit import …`，而 `doc_edit.py:24` 再 `from docx import Document` —— 一条两跳的顶层导入链，改成函数内导入即可摘掉，属可摘的低垂果实 —— 当时决定暂不摘（省 5~8s 不改变"首启仍是几十秒"这一事实），不是不能摘。骨架屏对以上任何一块都没有帮助。
2. **首装是一次性的，"重启后第一次"才天天发生。** 内嵌方案最大的卖点是"解压的 45s 里也能显示界面"，但那个场景每台机器只出现一次；每天遇到的是 33.5s 冷启，同样只能遮挡、不能缩短。
3. **它会让前端产物变成两份。** 壳内一份、绿包一份，只能靠 `/api/health` 比对版本后回落兜底 —— 兜底本身就是永久复杂度。仓库现在"构建完手动同步两处便携包"已经反复出过偏差，不宜再加一条同步链路。
4. **反代是唯一可能弄坏功能的地方，而 WebSocket 根本走不通。** wails3 的 AssetServer 基于 WebView2 的 `WebResourceRequested` 拦截实现，`wails v3.0.0-beta.13` 的 `internal/assetserver/assetserver.go:84` 直接拒绝升级请求：

   ```go
   if isWebSocket(req) {
       // WebSockets are not supported by the AssetServer
       rw.WriteHeader(http.StatusNotImplemented)
   }
   ```

   HTTP 的 `/api/*` 可以反代，WebSocket 不行。而前端 WS 地址没有单一入口：

   | 构造方式 | 位置 |
   |---|---|
   | 直接拼 `window.location.host`（**7 处**） | `api/modules/wsChat.ts:7`、`api/config.ts:37`（`getWsUrl` 的相对分支）、`hooks/useBrowserStream.ts:50`、`hooks/useDesktopStream.ts:41`、`hooks/useMobileStream.ts:24`、`pages/Control/RemoteAndroid/useAdbShell.ts:15`、`pages/Control/Terminal/useTerminal.ts:108` |
   | 经 `getWsUrl()` 间接受影响（**4 处**） | `hooks/useVoiceInput.ts:273`、`hooks/useBrowserSessionState.ts:146`、`api/modules/wsNotifications.ts:6`、`api/modules/browser.ts:175` |

   直接构造 WS 地址的位置有 7 处，另有 4 处通过 `getWsUrl()` 间接使用（`useVoiceInput`、`useBrowserSessionState`、`wsNotifications`、`browser`），合计 **11 个使用点、8 个构造位置，没有单一入口**。间接点不需要单独修改 —— 改了 `config.ts:37` 的 `getWsUrl` 实现即可覆盖；列出它们是为了说明这次改动的影响半径与回归面，不是要改 11 个文件。但 7 个直接构造点与 `getWsUrl` 那一处实现都必须改，端口只能由壳经 URL query 注入，否则通知、语音、浏览器流仍会打到壳源上拿 501。此外 SSE、附件上传、鉴权同源的代理行为同样未实测（方案自己写的是"实现前先用一个 SSE 接口实测"）。用一个未验证、且已知有一环走不通的代理层，去换一个不缩短总时长的体验改善，不划算。
5. **改动面被低估。** 不是"壳 + 一个 hook"，而是每个页面都要有未就绪态；这与 UI 线既定的"少改上游样式、压低合并冲突"原则相反。

## 什么情况下重开

- 冷启"等后端"仍长期超过 20s，且客户把加载页本身当故障报（不是"慢"，是"卡死"）；
- 前端产物收归单一来源（壳与绿包出自同一次构建、版本天然一致），第 3 条成本消失；
- 反代在 spike 中证明 SSE / 上传 / 鉴权无损，且"HTTP 走代理、WS 直连 + 端口注入"这套混合形态已验证，第 4 条风险清零；
- 出现"装完立刻要用"的交付形态（演示机、展会），首装那 45s 不可接受。

## 后果

- 冷启 30~50s 内仍是加载页；首装解压期间只有 splash。
- 不需要维护第二份前端产物，`desktop/src/main.go` 的 `SetURL` 链路保持原状。
- 一条更便宜的替代仍然没做：**去掉 `showDashboard` 里固定的 2.5s**，把等待拆成分段文案（启动速度专题里的 O2，预计 −2.5s 体感）。它与本决策无关，应单独排期。
