# 桌面壳

> 最后核对：2026-11-23。壳代码在 `desktop/src/`，与 Python 后端是两个进程。

## 1. 壳负责什么

| 职责 | 位置 | 要点 |
|---|---|---|
| 窗口与 splash | `main.go` | 无边框、1200×800；窗口初始 URL 为 `/`，加载 `assets/*`（约 240KB） |
| 数据根迁移 | `migrate.go` | `boot()` 内先于 `ensurePortable`；旧 `~/.octop` 改名到 `~/.metactl`，失败转复制（排除 `portable`），见 ADR 010 |
| 解压绿包 | `download.go`、`extract_tar.go`、`extract_split.go` | 三级回退，见 `packaging.md` §3 |
| 选端口 / 起后端 | `process.go` | `chooseFreePort(8088)`；`os.Environ()` 为基底透传环境变量 |
| 等就绪 / 切页面 | `main.go` | `waitHealth(base, 5min)` → `waitWebviewReady(2.5s)` → `SetURL(base)`；`GetBootStatus()` 与 `desktop:boot-status` 同步 Splash 阶段 |
| 单实例 | `main.go` | `SingleInstance{UniqueID: "com.yuankong.octop.desktop"}`；第二次启动只唤醒已运行窗口后自身退出 |
| 托盘 | `settings.go` + `main.go` | "最小化到托盘"默认关闭（`schemaVersion=2` 做了一次性迁移）；点 X 仍无条件 `hideToTray()` |
| 无边框缩放 | `window_chrome.go` | 注入 JS 监听窗口四边 6 CSS px 带 → `wails:resize:<dir>`；最大化时由 `window.__octopMaximised` 关掉 |
| 自动登录 | `main.go` | 每次启动把一次性 secret 写入 `localStorage["octop:desktop-secret"]`，前端用它换 JWT |
| 目录对话框 | `pickdir.go` | 系统目录选择，仅桌面端可用 |

## 2. 资源服务：splash 在壳里，dashboard 在后端

壳内只有 splash。真正的界面由后端托管（`src/octop/api/app.py` 挂载 `src/octop/dashboard/` 并做 SPA fallback），所以**界面必须等后端就绪**。

曾评估过把 dashboard 编进壳、壳侧反代 `/api/*` 让界面先出，结论是不做，理由与证据见 ADR `003-no-ui-skeleton`。其中一条是硬限制：

> wails3 的 AssetServer 基于 WebView2 `WebResourceRequested` 实现，`internal/assetserver/assetserver.go:84` 对 WebSocket 直接返回 `501 Not Implemented`。

也就是说：HTTP 能反代，**WebSocket 不能**。前端 11 个 WS 使用点（7 处直接拼 `window.location.host`、4 处经 `getWsUrl()`）全部会打到壳源上，除非改成直连 `ws://127.0.0.1:<port>` 并由壳注入端口。

## 3. 前端 ↔ 壳的通道

两条方向不对称，用错就静默失效：

| 方向 | 机制 | 注意 |
|---|---|---|
| 页面 → Go | `window._wails.invoke(...)` + `appendWailsEventListener`（反射注入） | `app.Event.On` 收不到远程页面的 `wails:event:emit` |
| Go → 页面 | `win.ExecJS("window.__fn(...)")` | 路径参数用 `%q` 转义；不要指望事件通道 |

时序约束：

- `_wails` 在导航完成后约 **400ms** 才注入，页面 load 瞬间是 `undefined`。前端必须轮询/延迟，桥接就绪前把按钮置灰。
- 窗口必须先有 assets 源再 `SetURL` 到 http origin；直接以 http URL 起窗，`_wails` 永远不出现。
- 系统目录对话框取消时返回的是 **error**（`cancelled by user`），不是 `("", nil)`。

## 4. 不变量

- 壳不承载业务逻辑；它只做进程、窗口、资源、系统对话框。
- 后端就绪的唯一判据是 `/api/health`；端口由壳选定并写到 `~/.metactl/desktop-port`。
- 托盘开关的默认值是 `false`，且老配置要迁移；否则已装用户仍然"按 X 就消失"。
- 端口探测在 Windows 上必须认 `WSAEADDRINUSE`（10048）：`syscall.EADDRINUSE` 是 536870914，两者 `errors.Is` 不相等，只比后者会永远判定"端口空闲"。

## 5. 已知坑

| 坑 | 现象 | 处置 |
|---|---|---|
| 端口探测判据错 | 第二个实例抢同一端口 | 见上：比较 `windows.WSAEADDRINUSE` |
| 改名 `portable.new` | 首装 `Access denied`（目录被扫描器持有句柄） | 首装直接解压到最终目录；升级路径重试 60s，仍失败退化为 `copyTree` |
| 点 X 的行为 | 开关关了，点 X 仍隐藏到托盘 | 设计如此（关窗保活）；要改成退出需单独决策，否则冷启动成本回来 |
| WebView 的 localStorage | 登录态残留会让 `AuthGuard` 直接放行，造不出"无 token"场景 | 验证登录页时要清 `%APPDATA%\元控智能.exe\EBWebView\Default\Local Storage\leveldb` |
