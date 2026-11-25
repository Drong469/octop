# 002 · Linux 桌面端

> 2026-11-24 起。本文件按决策敲定的顺序追加，只记事实、判断与未决项；操作步骤稳定后移入 `../runbooks/`，跨期且难逆转的决策在结项时升格为 `../adr/`。
> 「已核实的事实」一节描述的是 2026-11-24 当天上游 `main`、各版本标签与本分支 `189918f7` 的状态，之后会变。

## 背景

管理层给出的形态是模型跑在 Linux 服务器、客户端装在用户电脑（Windows / macOS）。Linux 桌面客户端此前不在范围内，理由是没有 Linux 桌面用户的证据，也没有验证环境。2026-11-24 重新评估的起因有两点：上游官方发布了 Linux 桌面安装包；验证环境可以补齐（新装一台带桌面的虚拟机）。

约束两条：本周内完成；不重复造轮子，以上游已有实现为基础。

## 已核实的事实（2026-11-24）

| 编号 | 事实 | 依据 |
|---|---|---|
| F1 | 上游 `main` 的桌面壳是 Electron，Wails 相关文件已全部移除 | `desktop/src/package.json`、`desktop/src/electron-builder.config.ts` 可取；`desktop/src/go.mod`、`desktop/src/Taskfile.yml`、`desktop/src/main.go`、`desktop/src/wails.json`、`desktop/src/build/linux/Taskfile.yml` 均返回 404 |
| F2 | 上游的 dmg / exe / deb / rpm 由 electron-builder 产出 | 上游 `.github/workflows/octop-desktop.yml` 的 `Build native Electron installers` 步骤 |
| F3 | 上游版本领先 9 个（v1.0.2b8、v1.0.2b9、v1.0.3b1–b7）；本地 `upstream/main` 停在 `664c1fb3` | `git ls-remote --tags upstream` |
| F4 | 本分支仍是 Wails3（`github.com/wailsapp/wails/v3 v3.0.0-beta.13`，`go 1.25.0`）；Linux 构建依赖 `libgtk-4-dev` 与 `libwebkitgtk-6.0-dev`；产物是 tar.gz | `desktop/src/go.mod`；`.github/workflows/octop-desktop.yml` 的 `Install Linux desktop build dependencies`；`desktop/src/build/linux/Taskfile.yml::package`。这条产线在本分支没有执行记录 |
| F5 | 上游 PR 只构建 darwin 与 windows；push 与手动触发默认全平台（含 linux） | 上游 workflow 的 `select-platforms` |
| F6 | 绿包与壳无关，上游仍产出六平台的 `Octop-portable-<plat>-<version>.zip` | 上游 workflow 的 `Bootstrap portable CPython`、`Assemble green zip` |
| F7 | 冻结依赖清单 `desktop/portable/requirements-<plat>.txt` 是 `package.sh` 构建时用 `uv export --frozen` 导出的产物，上游没有提交过任何平台的该文件（v1.0.3b7 的 Windows 版同样是 404）。本地提交的两份 Windows 清单是 v0.1c 手工出包路线为 `verify_imports.py` 导出的 | `desktop/portable/package.sh` 的 `exporting frozen deps` 段；上游各版本标签 |
| F8 | Docker 只在从 macOS / Windows 交叉构建 Linux 绿包时需要，原生 Linux 上直接走 `package.sh` | `desktop/portable/package-linux-docker.sh` 文件头；`desktop/portable/README.md` |
| F9 | `desktop/portable/AGENT_ELECTRON_INTEGRATION.md` 规定首启用 setup 向导建管理员、不启用自动登录；本分支桌面版是无账号自动登录 | 该文档 `Spawn` 第 8 条与 `What not to do` |
| F10 | `CONTEXT.md` 已有「演示版」「瘦壳」两个术语。核对时「演示版」的五步验收含「首启向导建账号」，与本分支现行的自动登录不一致；2026-11-24 已更正为自动登录直接进主界面 | `CONTEXT.md` |
| F11 | 迁移发生在上游提交 `9931a27e`（2026-11-11，PR #2445，+24486 −8785，337 个文件），落在 v1.0.3b1 之后。PR 说明只写了换成了什么：一个持有 Python sidecar 的无边框 Electron 壳，经 `octop://app/` 回环代理提供 dashboard，由壳自行更新，并统一到一个 preload bridge；没有写迁移原因。发布说明 v1.0.3b5 里面向使用者的变化是「登录过期后自动续上」 | GitHub API 读取的 PR #2445 与 release 说明 |
| F12 | 迁移前的 Wails 构建定义与本分支一致：v1.0.2b9 的 `desktop/src/build/linux/Taskfile.yml` 与本地逐字相同（忽略行尾） | `git diff --no-index --ignore-cr-at-eol` |
| F13 | 分叉之后、迁移之前，上游对 Wails 壳只有两条修复。`b84dbf35`「add frameless edge and corner resize handles for Linux (#1657)」（2026-10-19）：本分支在 `dec1943e`（2026-10-20）已独立实现同一功能，两边互不相干；对该提交做不落盘的三方合并预演，`desktop/src/window_chrome.go` 冲突。`93d882dd`「use native tray context menu」：改 `desktop/src/main.go` 并新增 `desktop/src/tray_menu.go`，本分支没有 | GitHub API 按路径列出的提交；`git merge-tree --write-tree --merge-base=b84dbf35^ HEAD b84dbf35` 退出码 1 |
| F14 | 分叉之后到 2026-11-24，上游对 `desktop/portable` 只有 2 条提交 | GitHub API 按路径列出的提交 |
| F15 | 上游 README 的产物表仍写 Linux 为 `Octop-desktop-linux-<arch>-<version>.tar.gz`，与现行 release 里的 deb / rpm 不一致，README 没有跟上迁移 | 上游 README；第三方下载页列出的 v1.0.3b7 文件名 |
| F16 | Wails v3.0.0-beta.13 只接受 8 个 CSS 方向名作为 `wails:resize:` 的第三段，该段被原样传给 `startResize`。三处实现用的是同一组键：Windows `pkg/application/webview_window_windows.go` 的 `edgeMap`；Linux GTK4（默认构建）`linux_cgo.go` 的 `gdkSurfaceEdgeForBorder`，未知名返回 `unknown resize border`；GTK3 构建 `linux_cgo_gtk3.go` 的 `gdkEdgeForBorder`。本分支的 `desktop/src/window_chrome.go::dragOverlayJS` 发的是这 8 个名字；上游 `b84dbf35` 发的是 `ns-resize`、`ew-resize`、`nesw-resize`、`nwse-resize`，在三处实现里都不存在，而上游当时锁定的同样是 beta.13 | Wails v3.0.0-beta.13 源码（本机 Go 模块缓存）；`git show b84dbf35:desktop/src/go.mod` |
| F17 | 上游在 Wails 时代发布的 Linux 桌面产物只有 tar.gz：v1.0.2b7、v1.0.2b9、v1.0.3b1、v1.0.3b4 四个版本各有 `Octop-desktop-linux-amd64-<版本>.tar.gz` 与 arm64 一份，没有 deb / rpm / AppImage。deb 与 rpm 从 v1.0.3b7（Electron 之后）才开始出现 | GitHub API 读取的各版本 release 资产清单 |
| F18 | 该 tar.gz 里只有一个可执行文件，没有 `.desktop` 文件、图标或安装脚本：`build/linux/Taskfile.yml::package` 只执行 `tar -C {{.BIN_DIR}} -czf {{.ARCHIVE}} {{.APP_NAME}}`；上游 v1.0.3b1 的 workflow 对 Linux 调用的就是这个 `wails3 task package`，其中没有 desktop-file、AppImage 或 nfpm 相关步骤。因此它能开窗口，但不会出现在应用列表里，也没有启动器图标 | `desktop/src/build/linux/Taskfile.yml`；上游 v1.0.3b1 的 `.github/workflows/octop-desktop.yml` |
| F19 | 桌面模式（无账号自动登录）的链路只依赖环境变量、普通文件与 HTTP 头：壳写 `~/.metactl/desktop-secret` 并注入 `OCTOP_DESKTOP_USER` 与 `OCTOP_DESKTOP_SECRET_FILE`，后端 `src/octop/api/routers/auth.py::desktop_token` 校验。其中唯一的 Windows 专属假设在壳侧：`desktop/src/settings.go::desktopUserName` 只读环境变量 `USERNAME`，没有回退；取不到时 `ensureDesktopSecret` 返回 false，后端保持服务器模式，界面是登录页与向导。数据目录 `desktop/src/settings.go::octopHome` 用 `os.UserHomeDir`，后端 `src/octop/infra/desktop_mode.py::desktop_username` 平台无关 | 代码核对 |
| F20 | 当前 HEAD 在 Linux 上编译不过，至少一处：`desktop/src/download.go::extractPortable` 无条件调用 `extractGreenWithTar`，该函数只在 `desktop/src/extract_tar.go` 定义，文件靠 `_windows` 后缀只进入 Windows 构建；调用点由 `5e22f180`（2026-10-27，首装解压改用 Windows tar）引入。其余情况：单实例、托盘、开机自启、文件拖放、端口文件走 Wails 内置接口，两端共用同一份代码；防休眠与进程组结束有 Linux 实现（`preventsleep_linux.go`、`process_unix.go`）；Windows 专属 API 只出现在带 `_windows` 后缀的文件里；Wails v3.0.0-beta.13 源码中没有 appindicator | `go list -f` 按 `GOOS` 对比选入的文件（Windows 24 个、Linux 23 个）；`git blame`；代码核对。该对比只比较了顶层函数名，常量、类型与带接收者的方法未覆盖，最终以真实编译为准 |
| F21 | 只验证能否编译，不需要绿包，也不需要桌面环境。`desktop/src/embed_portable.go`（`!production \|\| darwin`）下 `embeddedPortable` 是空变量；只有 `desktop/src/embed_portable_embedded.go`（`production && !darwin`）才 `go:embed bundled/portable.zip`。`desktop/src/build/linux/Taskfile.yml::build` 在不带 `PRODUCTION=true` 时不加 `production` 标签；`package` 任务才先 `stage:portable` 再以生产标签编译 | 两个文件的构建约束；`desktop/src/build/linux/Taskfile.yml` |
| F22 | Ubuntu 24.04 的桌面版 ISO 在查过的国内镜像上没有真实文件：清华、南大只有 24.04.4 的占位文件，阿里云、中科大没有；官方 `releases.ubuntu.com/24.04/` 列有 24.04.3、24.04.4、24.04.5.1 的 desktop-amd64.iso。从开发机对该官方地址做分段下载测速返回 403，速度未测得 | 2026-11-24 对各镜像的 HEAD 请求；官方目录页 |
| F23 | 构建 Linux 绿包时，Python 运行时默认从国内镜像下载，不需要访问 GitHub：`desktop/portable/_common.sh` 的 `PBS_BASE_URL` 指向 npmmirror 上的 python-build-standalone（`PBS_TAG` 20251209，`PBS_PY` 3.12.12） | `desktop/portable/_common.sh` |
| F24 | 构建入口是 `make -f desktop/portable/Makefile green GREEN_PLAT=linux-amd64`，依次执行前端构建（需要 Node）、`bootstrap-runtime.sh`、`package.sh`；`green-linux` 目标是给 macOS / Windows 交叉构建用的，原生 Linux 不用它。`package.sh` 内含本分支前两期加入的只预编译启动路径、裁剪、打模块包三步，这些脚本没有在 Linux 上执行过。壳的产物名由 `desktop/src/Taskfile.yml` 的 `APP_NAME` 决定，是中文：`元控智能-desktop-linux-<arch>-<版本>.tar.gz` | `desktop/portable/Makefile`；`desktop/portable/package.sh`；`desktop/src/Taskfile.yml`；`desktop/src/build/linux/Taskfile.yml` |
| F25 | 绿包是否内置知识库的嵌入模型由 `GREEN_LOCAL_EMBEDDING` 控制，未设置时只有 Windows 平台内置，Linux 默认不内置。这一点与 ADR 008「嵌入模型与运行时随包内置」不一致。2026-11-25 实测确认：不带模型时知识库设置页显示「本地嵌入模型：尚未就绪」。同日已把默认判断扩展为 Windows 与 Linux 都内置，绿包从 256 MB 增至 337 MB，壳产物从 253 MB 增至 332 MB | `desktop/portable/_common.sh::green_local_embedding_enabled`；`plan/adr/008-embedding-model-bundled.md`；2026-11-25 验证机实测 |
| F26 | `desktop/src/settings_test.go` 现有 4 个用例，都用 `t.Setenv` 设置环境；没有针对 `desktopUserName` 的用例 | `desktop/src/settings_test.go` |
| F27 | 干净的 Ubuntu 24.04 桌面版默认不含 WebKitGTK 6.0 运行时。本虚拟机上 `libwebkitgtk-6.0-4` 是在执行装开发包的那条 `apt-get install ... libwebkitgtk-6.0-dev` 时才被作为依赖带入的（`/var/log/apt/history.log` 里该条命令的 Install 列表包含它）。壳动态链接 `libgtk-4.so.1`、`libwebkitgtk-6.0.so.4`、`libjavascriptcoregtk-6.0.so.1`，因此干净系统上解压直接运行会因缺 `libwebkitgtk-6.0.so.4` 起不来 | `ldd desktop/src/bin/元控智能`；`/var/log/apt/history.log`；`dpkg -l libwebkitgtk-6.0-4` |
| F28 | 构建环境与客户机环境不是一回事：构建需要 Go 1.25.7、Node 24.9.0、gcc、`libgtk-4-dev`、`libwebkitgtk-6.0-dev`、wails3（2026-11-24 在新虚拟机上装齐，`wails3 task linux:build` 通过，产出 15.5 MB 的 x86-64 ELF）；客户机只需要运行时库，不需要任何构建工具 | 本次构建日志；`go version`、`node -v`、`pkg-config --modversion gtk4 webkitgtk-6.0` |
| F29 | Linux 包不能在 Windows 开发机上构建。壳用 cgo 链接 GTK4 与 WebKitGTK，需要目标平台的开发头文件与链接器，属于交叉编译不支持的场景。上游 `desktop/README.md` 的原话是「matrix on macOS, Linux, and Windows runners rather than cross-compiled locally」，即上游也是在对应平台的 CI runner 上构建，不在本地交叉编译 | 上游 v1.0.3b4 的 `desktop/README.md`；本分支 `.github/workflows/octop-desktop.yml` 的 Linux 矩阵 |
| F30 | 「Linux 包缺 WebKitGTK 6.0 运行时」这个缺陷在上游 Wails 时代就存在，不是本分支引入。证据三条：① 上游 v1.0.3b4 的 workflow 同样执行 `apt-get install -y libgtk-4-dev libwebkitgtk-6.0-dev` 后 `wails3 task package`，构建出的二进制同样动态链接 `libwebkitgtk-6.0.so.4`；② 上游 `desktop/README.md` 写明「The Linux tar.gz contains only the GUI binary」，包里没有依赖声明也没有安装脚本；③ 同一份 README 对依赖只有一句「Linux also needs GTK4 + WebKitGTK 6 to link」，没有说明 Ubuntu 24.04 桌面默认不含该运行时。上游迁到 Electron 之后才由 electron-builder 生成的 deb / rpm 声明依赖并把库自动装上，缺陷随之消失 | 上游 v1.0.3b4 的 `.github/workflows/octop-desktop.yml` 与 `desktop/README.md` |
| F31 | Ubuntu 24.04 默认 `kernel.apparmor_restrict_unprivileged_userns = 1`，WebKitGTK 6.0 的 WebContent 沙箱（bwrap）因此建不起来，壳启动即 `SIGTRAP`，日志为 `bwrap: setting up uid map: Permission denied` 与 `Failed to fully launch dbus-proxy`。设置 `WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1` 后进程正常存活、窗口出现。该限制属于系统默认值，干净客户机同样命中，不是 SSH 会话特有 | 2026-11-24 验证机实测：`~/app.log` 的崩溃栈、`~/app2.log`、`sysctl kernel.apparmor_restrict_unprivileged_userns` |
| F32 | 首次运行实测：壳把内置运行时解压到 `~/.metactl/portable/`（860 MB），后端由内置 `runtime/bin/python3 launch.py run` 启动并监听 `127.0.0.1:8088`；`/api/health` 返回 `{"ok":true,"db":true,"users_loaded":1}`；日志出现 `desktop mode: provisioned admin user 'ubuntu'`，说明用户名回退与自动登录链路在 Linux 上生效。注意：从 SSH 会话附带的临时显示启动的窗口会随会话断开而退出，图形界面验收需在桌面会话内启动 | 2026-11-24 验证机实测 |
| F33 | 桌面模式首次启动时，即使已自动登录，界面仍会进入 `/setup` 的「配置模型」一页，配完或点「跳过」后才进主界面。这是既有设计，不区分平台：`AuthGuard` 在 `desktop_mode && !model_configured && !desktop_setup_done` 时跳 `/setup`，注释写明「Desktop first-run: gate on the model wizard until it is configured or skipped」。因此验收第三步「自动登录直接进主界面」的判据是：不出现登录页、不出现建账号步骤，模型向导可跳过 | `dashboard/src/components/AuthGuard.tsx`；2026-11-24 Linux 验证机实测 |
| F35 | 点窗口的关闭按钮不会退出进程，而是取消关闭并隐藏窗口（`main.go` 的 `WindowClosing` 钩子：`e.Cancel()` + `hideToTray()`）。只有 `quitting` 为真才真退出，而它只由 `App.Quit()` 设置；`dashboard/src/api` 里没有任何调用 `Quit` 的地方，托盘的左键与右键都指向设置窗口、没有「退出」菜单项。因此在两个平台上都没有界面上的退出入口 | `desktop/src/main.go`（`requestQuit`、`WindowClosing` 钩子、托盘注册）；`dashboard/src/api` 全局搜索 `quit` 无命中 |
| F36 | Linux 的托盘通过 D-Bus StatusNotifierItem 注册（`systemtray_linux.go`，`itemPath = /StatusNotifierItem`），需要桌面环境有对应的宿主。本虚拟机 `gsettings get org.gnome.shell enabled-extensions` 返回空数组，即 AppIndicator 扩展未启用，图标不显示；此时点 X 后窗口被隐藏、无法找回，只能结束进程。该行为在干净的 Ubuntu 24.04 上可复现 | `systemtray_linux.go`；2026-11-24 验证机实测 `gsettings` 与界面现象 |
| F37 | 排查中出现的一小时白屏，成因是残留进程占用单实例锁，不是渲染问题：16:31 启动的实例（PID 20875，命令行 `./元控智能`）在只终止后端（`pkill -f metactl/portable`）后壳进程存活，窗口变成「有壳无后端」的白屏；此后每次启动都被 Wails 的单实例检测 `os.Exit(0)` 挡掉（`pkg/application/application.go` 中 `alreadyRunningError` 分支），表现为「启动无反应」。清理命令 `pkill -f 'app-0.11.2401'` 因进程命令行不含该字符串而未命中，是排查走弯路的直接原因 | 2026-11-24 `ps` 显示 PID 20875 存活 1 小时 1 分、PPID 为 1；清理后用 `$!` 精确取 PID 验证 | 
| F39 | 点无边框窗口自绘的关闭按钮不会退出进程：标题栏由前端渲染，按钮发出 `desktop:close` 自定义事件，`main.go` 中该事件直接调用 `hideToTray()`，不经过 `WindowClosing` 钩子，因此只改钩子的做法对这一路径无效。2026-11-25 在 0.11.2502 上实测：点 X 后壳进程、后端、5 个 WebKit 子进程与 8088 端口全部存活。修法是让该事件与钩子共用 `windowCloseHidesToTray()` 判断 | `desktop/src/main.go`；2026-11-25 验证机 `ps` 实测 |
| F38 | Linux 上 `ApplicationStarted` 事件路径可靠：用临时诊断通道（写 `/tmp/octop-boot.log`）实测，事件在启动后约 1 秒触发、`boot()` 正常执行（`正在使用已有运行环境` → `正在启动元控智能服务` → `已就绪`）。排查期为此加的备用启动路径与写文件日志属多余改动，已全部回滚；最终保留的 Linux 专属适配只有三处：WebKit 沙箱开关、关闭窗口即退出、用户名回退 | 2026-11-24 诊断日志；回滚后重新编译并复测，后端正常监听 8088 |
| F34 | 模型向导用「向导令牌」调用 `/api/setup/*`，令牌只存在后端内存，TTL 为 300 秒（`src/octop/infra/server.py` 的 `WizardTokenStore(ttl_seconds=300)`）。过期后前端 `resolveSetupProbeToken` 依次尝试：旧令牌 → `setupJwt`（只有「创建管理员」成功后才有；桌面模式自动建号，走不到那一步，永远为空）→ `POST /api/setup/resume-wizard` 续签；续签失败则提示「向导会话已过期，请重新验证启动密码」。该机制与平台无关，Windows 桌面模式同样命中。2026-11-24 在 Linux 验证机上停留超过 5 分钟后点「测试连通性」复现；当时后端进程已退出，续签失败的具体原因待后端在运行时实测。绕过方式：向导点「跳过」，进主界面后在「设置 → 模型」配置（该路径用登录后的 JWT，不受向导令牌限制） | `src/octop/infra/server.py`；`src/octop/infra/setup/wizard_tokens.py`；`dashboard/src/pages/Setup/wizardClient.ts::resolveSetupProbeToken`；`src/octop/api/routers/setup.py::resume_wizard` |

## 结论

- 上游的 Linux 安装包与本分支的桌面壳不是同一套实现，不能直接作为本产品的 Linux 客户端。
- 决定（2026-11-24）：沿用本分支的 Wails3 出 Linux 桌面端；迁移 Electron 不在本期。理由是迁移要重做壳层的既有改造（无账号自动登录、安装范围、升级确认、卸载可选删数据），并且会连带 Windows 版。
- 决定（2026-11-24）：不并入上游 `b84dbf35`。本分支已有等价实现；并入会在同一文件冲突，并引入一份方向名不被 Wails beta.13 识别的实现。
- Wails 产线上游不再维护是既成事实，与做不做 Linux 无关：本分支的 Windows 版已经处于这个状态。
- 决定（2026-11-24）：打包格式沿用现有产线的 tar.gz，不另做 deb / rpm。上游在 Wails 时代发布的 Linux 产物同样只有 tar.gz（F17），没有可复用的打包脚本；`wails3 package` 命令的帮助信息不说明支持的格式，上游也从未用它打过 Linux 包，走这条路没有参照。
- tar.gz 能开窗口，但没有应用列表项和启动器图标（F18）。上游迁到 Electron 之后，才由 electron-builder 补上 deb / rpm。
- 决定（2026-11-24）：桌面集成（`.desktop` 文件、图标、安装脚本）列为可选项，不优先；排在编译与运行验证通过之后，且不影响其余必做项时才考虑。
- 绿包可以继续直接跟上游：分叉后上游对 `desktop/portable` 几乎没有改动（F14），冻结依赖清单由 `package.sh` 自动导出（F7），不需要自己维护一套。
- 「依靠上游」在 Wails 这条产线上的用法是拿它当参照，不是 cherry-pick：先查本分支是否已有，再做不落盘的合并预演，再核对它依赖的库版本与协议（F13、F16）。
- 本分支的边缘缩放实现发出的方向名，在 Wails 的 Linux GTK4 与 GTK3 实现里同样被接受（F16），在 Linux 上大概率直接可用，待实测。
- 当前 HEAD 在 Linux 上编译不过，至少 `desktop/src/download.go::extractPortable` 这一处（F20）。它是本分支自己引入的，上游迁移之前的代码没有这个问题。
- Linux 版要像 Windows 版一样自动登录，至少要让壳在非 Windows 平台也取得到用户名（F19）。
- 决定（2026-11-24）：`extractPortable` 的 Linux 构建破坏按最小方式修。新增一个带 `!windows` 约束的文件，让 `extractGreenWithTar` 在非 Windows 平台返回错误，使 `extractPortable` 现有的回退链走到 `extractGreenSplit`；Windows 路径不动。完成标准：Linux 上 `go build` 通过，首装能解压出内置运行时并启动后端。
- 顺序约定：本文件里的所有决定都只是记录。代码改动等讨论结束、方案文档定稿之后，再按文档逐项实施；讨论过程中不改代码。
- 决定（2026-11-24）：首次 Linux 编译与全部运行验证都放在新装的一台带桌面的虚拟机上；现有 Server 虚拟机不装编译依赖，保持原样。新虚拟机的系统要求 Ubuntu 24.04 或更新的版本（F4），镜像获取与安装由使用者自行完成。
- 决定（2026-11-24）：Linux 版的验收沿用 `CONTEXT.md`「演示版」的五步，第三步为「自动登录直接进主界面，不出现登录页和设置向导」。逐步对应：解压 tar.gz → 运行后窗口出现、界面正常渲染 → 自动登录进主界面 → 配置模型 → 发消息并收到产出。托盘菜单、开机自启、文件拖放、边缘缩放不作为通过的门槛，只记录实测表现。`CONTEXT.md`「演示版」的第三步同步更正，该口径对 Windows 版同样适用。
- 由上一条推出：Linux 桌面端是胖壳（内嵌绿包、本地自托管），不是瘦壳。依据是验收沿用的「演示版」在 `CONTEXT.md` 里的定义即胖壳。
- 决定（2026-11-24）：Linux 上壳取用户名的方式。`USERNAME` 为空时依次回退 `USER`、`LOGNAME`，都取不到则不启用桌面模式；不引入 `os/user`，Windows 行为不变。不引入 `os/user` 的原因：它在 Windows 上返回「机器名\用户名」，后端清洗后会得到另一个账号名，现有用户会被当成新用户。完成标准：Linux 桌面会话里启动后直接进主界面；Windows 现有测试全过，并新增覆盖回退顺序的用例。

- 决定（2026-11-24）：当周（至 2026-11-29）的目标收敛为一个，先完成 Linux 桌面端，完成标准为上面的五步验收；共享知识库在本周有余裕时再做一部分，不设硬性期限。作出决定时的工作量估计（估计值）：Linux 桌面端约 3–4.5 天，其中运行验证与修运行时问题一到两天，是最大的未知；共享知识库最小版 4–5 天，尚未设计。两件事相加超出了当周剩余的三个工作日。

- 决定（2026-11-24）：上游 `93d882dd`（原生托盘菜单）本期不评估并入。它不是 Linux 专属，与本周目标无关；托盘不在验收门槛内。留在未决项里，以后做壳的体验改进时再评估。
- 决定（2026-11-25）：Linux 绿包默认内置嵌入模型（`BAAI/bge-small-zh-v1.5`，约 92 MB），使知识库开箱可用，与 Windows 版一致、与 ADR 008 一致。修法是把 `green_local_embedding_enabled` 的默认判断扩展为 `windows-* || linux-*`，不改打包命令、不依赖记忆传环境变量。产物体积代价：绿包 +81 MB、最终 tar.gz +79 MB。
- 决定（2026-11-25）：知识库上传区接入桌面壳的拖放事件（`octop:desktop-file-drop`），与聊天附件走同一条通道。原因是 WebKitGTK 在跨应用拖放时不提供浏览器级 `dataTransfer.files`，知识库页原本只用原生拖放，在 Linux 上拖入无反应（Windows 的 WebView2 属 Chromium，原生拖放有效，表现为平台差异）。修复位置 `dashboard/src/pages/KnowledgeBases/index.tsx`，监听在组件挂载期间注册、卸载时移除，因此只在知识库页生效。
- 决定（2026-11-24）：Linux 分发沿用 tar.gz，本期不做 deb。包内附一个 `install.sh`，检查并安装缺失的运行时库 `libwebkitgtk-6.0-4`。安装这一步需要一次管理员权限，程序运行本身不提权，数据只写 `~/.metactl`，与 Windows 版的权限模型一致。
- 上游思路记录：上游在 Wails 时代同样只发 tar.gz，包里只有 GUI 二进制，运行时依赖靠使用者自行满足（F30）；迁到 Electron 后改用 electron-builder 生成 deb / rpm，依赖由包管理器声明并自动安装，这个缺陷随之消失。也就是说 deb 是上游用一次壳迁移验证过的正解。本期因工时不做，留作后续：如果客户机数量多、或者要交给不了解细节的人安装，应优先补 deb，而不是继续加脚本。

## 验收结果（2026-11-24，Ubuntu 24.04.4 桌面虚拟机）

tar.gz 为 `元控智能-desktop-linux-amd64-0.11.2401.tar.gz`（253 MB，内含单个可执行文件 268 MB）。逐步实测：

| 步 | 判据 | 结果 | 证据 |
|---|---|---|---|
| 1 解压 | 解压出单个可执行文件，内置运行时展开 | 通过 | `~/.metactl/portable` 858 MB；`launch.py` 与 `runtime/bin/python3`（Python 3.12.12）就位 |
| 2 窗口与渲染 | 窗口出现，界面正常渲染 | 通过 | 首次启动显示「初始化设置 → 模型」向导，配置后进主界面；桌面、对话、文件卡片均正常 | 
| 3 自动登录 | 不出现登录页与建账号步骤 | 通过 | 后端日志 `desktop mode: provisioned admin user 'ubuntu'`；界面直接进模型向导（F33 所述既有设计），无登录页 |
| 4 配置模型 | 填入 API Key 后可进入主界面 | 通过 | 向导内配置成功 |
| 5 对话与产出 | 发消息收到回复，能读取本机文件 | 通过 | 主界面内正常对话；模型可读取 `/home/ubuntu` 下的环境信息与文件 |

缺库时的表现也做了实测：临时移走 `libwebkitgtk-6.0.so.4` 后启动，报 `error while loading shared libraries: libwebkitgtk-6.0.so.4: cannot open shared object file`，与 F27 的结论一致。

## 未决问题

按依赖顺序排列，前一条定了后一条才有意义。

1. 出包相关事项，出包前确认：Linux 包的版本号、产物文件名、是否同时重出 Windows 包。
2. 目标发行版下限：Wails 路线下运行时需要系统提供 GTK4 与 WebKitGTK 6.0，哪些发行版自带尚未核对。
3. Linux 绿包：在原生 Linux 上走 `package.sh`，构建机与耗时待实测。
4. 边缘缩放实现与上游的两处行为差异（上游排除了滚动条宽度、角部热区放宽到 12px）：是否借鉴，待 Linux 实测看到实际现象后再定。
5. 可选项，不优先：tar.gz 验证通过后，是否在包里附带 `.desktop` 文件、图标，以及一个把它们放到用户目录的安装脚本（F18）。
6. 留待以后评估：上游 `93d882dd`（原生托盘菜单）是否并入。
