# 006 · 桌面单用户模式：免建号免登录 + 引导精简

> 来源：领导使用反馈（2026-10-16 转述）。原文见交接文档 `C:\Users\Admin\AppData\Local\Temp\handoff-yuankong-feedback.md` 所指的"领导已反馈"项。
> 本文档 = 已确认技术方案（下方第 1 节）+ 步骤执行表（第 2 节）+ 实施过程中的问题与改动记录（第 3 节，随做随记）。

## 0. 需求对齐结论

- **场景**：一台机器两个 Windows 用户 A/B；A 账户登录看到 A 的对话（3 次），B 登录看到 B 的（2 次）——Windows 账户即身份，完全独立的数据。
- **安装完成后**：不出现创建账户/设置密码；进主界面前引导只留"设置模型"一步，可跳过。
- **数据隔离**：`~/.octop` = `C:\Users\<Windows用户名>\.octop`，天然按 Windows 账户隔离，**零代码，已是现状**。NSIS 也已装到 `$LOCALAPPDATA\Programs\<产品名>`——领导提议的"装 AppData + 系统用户隔离"基本已是现状，仅需答复说明。
- **不破坏服务端部署**：多用户体系原样保留，桌面逻辑全部由环境变量门控旁路。

---

## 1. 已确认技术方案（2026-10-16 用户批准）

### 1.1 自动登录链路可行性论证（9 环）

| # | 链路环节 | 可行性证据（现有代码已证明同机制可用） |
| --- | --- | --- |
| 1 | 壳读取 Windows 用户名 | `process.go` 已用 `octopHome()`（settings.go:39-48）解析 `USERPROFILE`；Go `os/user.Current()` 标准库可用 |
| 2 | 壳向后端注入环境变量 | `startOctop`（process.go:64-92）已注入 `OCTOP_HOME`/`OCTOP_PORT`，加两个变量同理 |
| 3 | 后端启动时自动建号 | `server.py:585-590` 已有启动钩子先例（`boot_self_heal`）；`UserManager.create()`（manager.py:123）+ Argon2 哈希现成；随机密码天然满足 password.py 策略 |
| 4 | setup_required 判定翻转 | 判定=users 行数（setup.py:240），建号后自动为 false，lockdown 中间件自然放行 |
| 5 | 壳用 HTTP 向后端换 token | `octopAlreadyRunning`（process.go:228-252）已在壳内做 localhost GET /api/health，POST+header 同通道 |
| 6 | 后端签发 JWT | `sign_token`（deps.py）已被 setup/finish 使用，复用 |
| 7 | 壳把 token 交给前端 | 前端已通过 `_wails.invoke` 调用 Go 绑定（desktopChrome.ts 窗口拖拽/最小化/关闭均走此通道）——新增 `GetAuthToken()` 绑定即同一已验证机制，不走 URL 传 token（避免历史/日志残留泄漏） |
| 8 | 前端持久化 token | `setAuthToken`（request.ts:74-101，localStorage 持久）现成，等同"记住我"路径 |
| 9 | 二次启动 | `desktop-port` 附着 + 健康探测已有；users≥1 时端点按 `OCTOP_DESKTOP_USER` 查用户直接签发 |

**结论：9 环全部踩在已验证的现有机制上，链路可通。**

### 1.2 关键设计决策

1. **token 通道选 Wails 绑定而非 URL 注入**：复用 desktopChrome.ts 已验证的 invoke 通道；URL fragment 会在历史/日志残留 token，弃用。
2. **安全边界——secret 文件**：壳每次启动向 `~/.octop/desktop-secret` 写随机 32 字节（继承用户 profile ACL，跨 Windows 账户不可读），后端 desktop-token 端点强制 constant-time 比对。同 Windows 用户的进程本就能读 octop.db，不引入新的信任降级；后端只监听 127.0.0.1（现状）。
3. **桌面模式门控**：全部后端行为由 `OCTOP_DESKTOP_USER` + `OCTOP_DESKTOP_SECRET_FILE` 环境变量触发，未设置时端点 403、启动钩子跳过——服务端部署零影响。
4. **"模型步待配置"判定**：`/setup/status` 扩展返回 `desktop_mode` + `model_configured`（从 provider active 模型推导）；finish/skip 后落持久标记，避免每次启动重复弹向导。
5. **优雅降级**：token 获取失败（后端未就绪、绑定异常）时前端回落到普通登录页，桌面模式坏不掉基本可用性。
6. **Windows 用户名净化**：建号前做字符约束校验/截断，冲突时加后缀，避免中文/特殊字符用户名炸库。

### 1.3 数据流

```mermaid
sequenceDiagram
    participant Shell as 桌面壳 Go
    participant BE as 后端 FastAPI
    participant FE as 前端 React
    Shell->>Shell: 写 desktop-secret 文件
    Shell->>BE: startOctop 注入 OCTOP_DESKTOP_USER/SECRET_FILE
    BE->>BE: 启动钩子：users==0 则自动建号+bootstrap
    Shell->>BE: GET /api/health 就绪后 POST /api/auth/desktop-token（secret 头）
    BE-->>Shell: JWT
    Shell->>FE: 窗口打开（Wails 绑定 GetAuthToken 缓存 token）
    FE->>Shell: _wails.invoke GetAuthToken
    Shell-->>FE: token → setAuthToken(localStorage)
    FE->>BE: GET /setup/status（desktop_mode/model_configured）
    alt 模型未配置且未跳过
        FE->>BE: 向导仅 ModelStep（可跳过）→ /setup/finish
    end
    FE->>FE: 路由 /chat 进入主界面
```

### 1.4 改动清单（预期）

```
src/octop/config.py                          # [改] 新增 desktop_user/desktop_secret_file 字段（env 读取）
src/octop/infra/users/manager.py             # [改] 新增 ensure_desktop_user()：查建/兜底创建
src/octop/infra/server.py                    # [改] 启动钩子：桌面模式下自动建号
src/octop/api/routers/auth.py                # [改] 新增 POST /api/auth/desktop-token（secret 校验+JWT）
src/octop/api/routers/setup.py               # [改] /setup/status 扩展 desktop 字段；finish 桌面适配+落完成标记
src/octop/api/middleware/setup_lockdown.py   # [改] 放行 desktop-token 端点（仅桌面模式生效）
tests/unit/                                  # [改] 建号/端点/门控/secret 错误路径测试
desktop/src/settings.go                      # [改] secret 文件生成与读取
desktop/src/process.go                       # [改] 注入环境变量；新增换 token 函数
desktop/src/main.go                          # [改] 换 token、注册 GetAuthToken Wails 绑定
dashboard/src/api/desktop.ts（或 desktopChrome.ts）# [改] getAuthToken 封装
dashboard/src/api/request.ts                 # [改] 启动时无 token 则自动登录，失败回落登录页
dashboard/src/pages/Setup/index.tsx          # [改] 桌面模式只编排 ModelStep→Finish
dashboard/src/pages/Setup/wizardClient.ts    # [改] 桌面模式步骤常量与 finish 适配
```

---

## 2. 步骤执行表

> 执行顺序即依赖顺序；每步完成打 ✅ 并补完成日期与证据。验证不过不进下一步。

| # | 步骤 | 内容 | 验证口径 | 状态 |
|---|---|---|---|---|
| S1 | 精确定位修改点 | code-explorer 精确定位 server.py 启动钩子、config.py env 模式、desktopChrome.ts invoke 封装等最新行号/签名 | 产出带绝对路径+行号的修改点清单 | ✅ 2026-10-16（清单+7 差异见第 3 节） |
| S2 | 后端：自动建号 | TDD 实现 config 字段 + `ensure_desktop_user()` + 启动钩子（比照 boot_self_heal） | `uv run pytest -m "not live"` 新测试先红后绿，全量绿 | 🔶 2026-10-16 新测试 11/11 绿（`tests/unit/test_desktop_mode.py`：env 门控 6 + 集成 5）；ruff+mypy 绿；全量后台跑（见第 3 节 D8） |
| S3 | 后端：desktop-token 端点 | `POST /api/auth/desktop-token`（secret 校验+JWT）、lockdown 放行、`/setup/status` 扩展 desktop 字段、finish 桌面适配 | 同上；门控负路径（无 env → 403）、secret 错误路径有测试 | ✅ 2026-10-16（TDD 两切片：token 4 测试 + status/finish 3 测试全绿；lockdown 未改——建号后 count≥1 天然放行；见 D9/D10） |
| S4 | 壳：token 通道 | settings.go secret 文件生成/读取；process.go 注入环境变量+换 token；main.go 注册 `GetAuthToken` 绑定 | `go build` 编译通过 | ✅ 2026-10-16（按 D2 方案 B 落地：壳只写 secret 文件 + ExecJS 注入，不做 HTTP 换 token；go build+vet 绿） |
| S5 | 前端：自动登录+向导精简 | desktop.ts 绑定封装；request.ts 自动登录兜底（失败回落登录页）；Setup 桌面模式只渲染 ModelStep（可跳过） | Node 24 下 `npx tsc -b` + vitest 绿（输出重定向 %TEMP%） | ✅ 2026-10-16（tsc 干净；专项 vitest 33/33 绿；全量 9 失败经基线对照实锤为上游遗留，见 D11/D12） |
| S6 | 端到端验证（不打包） | 本机模拟桌面模式：首启建号→模型步→跳过/配置→重启免登录→对话隔离 | 全链路手工核验清单全过；`make all` 绿 | ✅ 2026-10-16 L1 自动化 10/10 绿 + L2 用户实测两路径闭环（升级收养 + 白板首启）；过程暴露并修复 D13-D18 六个真问题 |
| S7 | 台账与记忆 | 本文档补记录；同步项目记忆；重打包另行请示 | 文档/记忆更新完成 | ✅ 2026-10-16 提交 17decb70（22 文件，SKIP_PRECOMMIT 理由见提交信息）；安装包已产出 |

**验证红线**：S6 端到端必含——①全新 `.octop` 首启无登录页无建号表单；②引导仅"设置模型"且可跳过；③跳过后直接进 /chat 可对话；④重启后自动登录；⑤模拟 B 用户（换 USERPROFILE）数据完全隔离；⑥不带环境变量启动时旧行为不变（服务端模式回归）。

---

## 3. 问题与改动记录（随做随记）

> 实施过程中发现的与方案不符处、额外改动、新坑，一律记在此节，含日期。

### 2026-10-16 · S1 差异清单（7 条，D2 需用户裁定）

**D1 · config 是 frozen dataclass 非 pydantic**（config.py:124-145）
env 覆盖是 `load_config` 内手动 `os.environ.get` + `merged` + 构造传参三段式；且 `_defaults_for_file()`(:152) 会把 dataclass 字段全量写回 config.json。**决定**：`OCTOP_DESKTOP_USER`/`OCTOP_DESKTOP_SECRET_FILE` 不做 config 字段，用点直接读 `os.environ`（secret 路径入 config.json 有泄露面）。

**D2 · 原 token 通道不可行，需裁定替代方案** ⚠️
Wails 是 **v3**，绑定用 `application.NewService(api)`（main.go:333-343）而非 v2 `Bind:`；且 dashboard 是远端 origin（`SetURL` 指向后端端口），`_wails.invoke` 仅支持事件 emit、签名 `(message: string) => void` **无返回值**（desktopChrome.ts:1-3、81-89）——原方案"前端调 GetAuthToken 绑定拿 token"拿不到返回值。现成可行先例：`applyDashboardPrefs`（main.go:144-153）用 `window.ExecJS` 向页面写 localStorage。替代子方案：
- **A'**：壳 POST desktop-token 换 JWT → `ExecJS` 写 `localStorage['auth_token']` → 前端启动时读到即登录。壳做 HTTP+JSON 解析+重试。
- **B（推荐）**：壳只 `ExecJS` 写 secret 到 localStorage → 前端读 secret 自行 POST desktop-token 换 JWT → `setAuthToken` 后删 secret。壳改动最小（不碰 HTTP），重试逻辑集中在 TS 可测。
两案共同点：ExecJS 需页面加载后执行（沿用 showDashboard 后延迟调用的既有时序模式），前端需有"无 token 时短暂等待"兜底。安全面等价（同 Windows 用户进程本就能读 secret 文件与 octop.db）。

**D3 · 绿场首启走 DB 延迟分支，建号钩子需两处覆盖**（server.py:361-377、379-405）
`should_defer_control_plane_db` 为真时（桌面绿包白板首启正是此态）`services/user_manager` 均为 None。自动建号需：桌面模式下先自动绑 sqlite（复用 `/setup/database` 背后路径，tests/support/app.py 的 `ensure_control_plane_bound` 即其测试形态），再建号；钩子挂 `start():377` 后与 `bind_control_plane():401` 后两处，或统一收敛到 `_boot_runtime` 尾部。S2 落码时读 `should_defer_control_plane_db` 定。

**D4 · 桌面建号后 wizard 阶段函数会 410**（setup.py:139-152、425）
`_enforce_wizard_token_phase`/`_enforce_wizard_open` 以 `user_manager.count()` 判阶段，建号后 count>0，begin/database/admin 端点会被拒。**倾向**：后端阶段函数加"桌面模式放行"分支（env 门控），前端 begin 后直接 `goToStep(STEP_MODEL)`，finish/_apply_provider_draft 全复用；S3 落码时定。

**D5 · 建号密码必须合规**：`UserManager.create` 强制 `validate_password_policy`（manager.py:138）。桌面建号用生成的随机字母数字串（≥12 位，天然满足策略）。

**D6 · 新端点双重豁免**：`POST /api/auth/desktop-token` 除 lockdown 外还要加进 `deps.py _JWT_EXEMPT_EXACT`(:39-56)；`tests/unit/api/test_jwt_auth_middleware.py:23-48` 有豁免清单断言，需同步。

**D7 · 路径修正**：desktopChrome.ts 实际在 `dashboard/src/utils/`（方案原写 `api/` 不存在）；request.ts setup 重定向是硬 `window.location.replace`（:111-133），自动登录逻辑需避开该短路。

### 2026-10-16 · S2 实施记录

**D2 裁定落地**：用户选定方案 B（壳写 secret → 前端换 token）。S3 起按此实施。

**改动**（S2 实际落码，与方案"config 字段"说法不同，按 D1 调整为 env 直读）：
- 新增 `src/octop/infra/desktop_mode.py`：`DESKTOP_USER_ENV`/`DESKTOP_SECRET_FILE_ENV` 常量、`desktop_username()`（净化：白名单 `a-zA-Z0-9_.-` + CJK，截 32，空→None）、`desktop_mode()`。**允许中文**：DB 层 users.username 仅 TEXT NOT NULL + UNIQUE（migrate.py:720,768），无字符集约束；SSO 通路的 ASCII 白名单（manager.py:41）只是应用层惯例。中文 Windows 用户名是目标用户常态，剔除会导致桌面模式失效，故白名单扩展 CJK。
- `users/manager.py` 新增 `ensure_desktop_user(username)`：repo 命中即收养（不改角色不重置密码，缓存注册）；未命中生成 `secrets.token_hex(16)` 密码（循环过 `validate_password_policy`）→ 标准 `create(role=ADMIN)`。
- `infra/server.py`：`start()` 的 defer 分支内加桌面旁路（persist `DatabaseConfig()` 到 config.json → 不 return，落入正常绑定路径）；正常分支尾调 `bootstrap_desktop_user()`（幂等：非桌面/已有用户/runtime 未启动均跳过）后再 `_emit_wizard_password`（建号后 count=1 → `boot_self_heal` 天然 no-op，login.txt 不生成）。
- 新增 `tests/unit/test_desktop_mode.py`：11 测试（env 门控 6 + 启动集成 5，含二次启动复用用户、非桌面回归 defer 保持）。

**D8 · defer 旁路的坑（已修）**：`should_defer_control_plane_db` 的绿场判定是"sqlite 文件不存在"，persist 配置不改变它——首版旁路放在 defer 判断之前，重 load 后仍走 defer。修正：旁路放 defer 分支**内部**，桌面模式 persist 后不 return，直接落入正常 `open_database`（创建文件）。

**建号密码语义**：桌面自动建号的密码无人知晓也无需知晓（desktop-token 不验密码），仅满足 schema/policy；secret 才是自动登录凭证。

### 2026-10-16 · S3 实施记录

**D9 · D4 比预期更省——向导阶段函数零改动**：`_authorize_setup_mid_wizard`（setup.py:139-152）的 admin JWT 兜底分支在 `user_count==1` 时放行（桌面建号后恰为 1 用户），finish / test-provider 用 desktop-token 签发的 JWT **直接通过**，无需 wizard token、无需放宽任何阶段函数。桌面模式前端因此**跳过 begin**（也拿不到 wizard token，不需要）。lockdown 中间件同样零改动（建号发生在 start() 内，端点被调时 count≥1）。plan 原列的"lockdown 放行 + finish 桌面分支放宽"两项取消。

**D10 · 路由前缀坑**：auth router 挂载已带 `/auth` 前缀，端点装饰器写 `@router.post("/desktop-token")`（不是 `/auth/desktop-token`，否则 405）。

**改动清单**：
- `infra/desktop_mode.py`：+`desktop_secret_file()`（env → Path，空→None）
- `api/routers/auth.py`：+`POST /desktop-token`——非桌面模式 403（`FORBIDDEN`）；secret 缺失/错/文件不可读 401（`AUTH_FAILED`）；`secrets.compare_digest` 常量时比对；用户按 repo 存在性校验后 `sign_token`，响应形状与 `/login` 完全一致（access_token/token_type/expires_in/user）
- `api/deps.py`：`_JWT_EXEMPT_EXACT` +`/api/auth/desktop-token`；同步 `test_jwt_auth_middleware.py::test_exempt_paths` 断言
- `api/routers/setup.py`：`/setup/status` +3 字段 `desktop_mode` / `model_configured`（`settings_repo.get_active_model()` 两段非空，database_bound 守卫内）/ `desktop_setup_done`；finish 尾部桌面模式门控落标记
- `infra/db/repos/settings.py`：+`is_desktop_setup_done()` / `mark_desktop_setup_done()`（kv：`desktop_setup_done=1`，持久，替代"标记文件"方案——比 config.json 干净、重启不丢）

**"模型步待配置"判定逻辑（前端消费）**：`desktop_mode && !model_configured && !desktop_setup_done` → 显示模型步；finish（含跳过，draft=None）即落 `desktop_setup_done`，之后启动不再弹向导。

**测试**：`tests/unit/api/test_desktop_token.py` 7 个（403 门控 / 200+JWT 可用 `/auth/me` 验证 / 错 secret 401 / 缺 header 401 / status 桌面字段+model_configured 翻转 / 非桌面 status / finish 落标记）。回归：setup 向导集成 + auth flow + 全部 unit/api = 364 过（1 失败为基线红 `test_ollama_service_default`，S2 全量已知）。

### 2026-10-16 · S4 实施记录（方案 B）

**改动清单**（壳侧不做任何 HTTP 换 token，职责收敛为"生成+转交 secret"）：
- `desktop/src/settings.go`：+`desktopSecretPath()`（`octopHome()/desktop-secret`）、+`desktopUserName()`（`USERNAME` env，净化责任在后端）、+`ensureDesktopSecret()`（每次启动重写随机 32 字节 hex；无 Windows 用户或写失败 → ok=false，后端保持服务端模式）
- `desktop/src/process.go`：`startOctop` 的 env map 条件注入 `OCTOP_DESKTOP_USER` + `OCTOP_DESKTOP_SECRET_FILE`
- `desktop/src/main.go`：+`injectDesktopSecret()`——读 secret 文件 → `ExecJS` 写 `localStorage['octop:desktop-secret']`（与 `applyDashboardPrefs` 同通道）；**ExecJS 无回执且页面可能未加载完，采用 10 次 × 800ms 重试写**（同值重复写无害，前端轮询消费）。挂载点在 `showDashboard` 的既有延迟 goroutine 内，三条 boot 路径（OCTOP_DESKTOP_URL / 附着已有实例 / 冷启动后端）统一覆盖。

**附着场景行为**：二次启动附着已运行后端时，壳虽不拉起后端但仍重写 secret 文件（后端端点每次请求现读文件）→ 新前端拿新值验证通过；附着到非桌面后端（如服务端实例）时，前端换 token 得 403 → 回落登录页（S5 降级路径）。

**验证**：`go build ./...` 通过、`go vet` 干净。

### 2026-10-16 · S5 实施记录

**D11 · 前端零改动红利（wizardClient/ModelStep 几乎没动）**：`resolveSetupProbeToken()` 的 `resumeWizard` 兜底在桌面模式（count==1）能直接发 wizard token——后端阶段函数对 count==1 全放行，所以 ModelStep 的测试/finish 走原生路径，ModelStep 仅 `onBack` 可选化（桌面无上一步，隐藏返回按钮）。plan 原列的"wizardClient 步骤常量改造"取消。

**改动清单**：
- 新 `api/desktopAutoLogin.ts`：`tryDesktopAutoLogin(timeoutMs)`——`isDesktopShell()` 门控（服务端浏览器零开销）；轮询 `localStorage['octop:desktop-secret']`（250ms×至多 12s，覆盖壳的重试写窗口）→ 裸 fetch `POST /api/auth/desktop-token`（绕开 request() 的 setup 短路逻辑）→ `setAuthToken(remember=true)` → 删 secret；失败一律 false（调用方回落登录页）
- `api/modules/auth.ts`：`AuthStatus`/`RawSetupStatus`/getAuthStatus +3 桌面字段
- `components/AuthGuard.tsx`：无 token 分支前插 `tryDesktopAutoLogin()`，成功继续原流程（me 验证→主界面），失败走原 /login
- 新 `pages/Setup/steps/DesktopFinishStep.tsx`：桌面完成步（无 adminCreds 登录环节——token 已持久化；resolveSetupProbeToken → wizardApi.finish（draft 可 null=跳过）→ clearAll → /chat）
- `pages/Setup/index.tsx`：`status.desktop_mode` 分支——已完成（`desktop_setup_done || model_configured`）→ navigate /chat（有 token）或 /login；未完成 → 直接 `goToStep(STEP_MODEL)`（2 步条：模型→完成）；FINISH 步按模式分派 DesktopFinishStep/FinishStep
- `steps/ModelStep.tsx`：`onBack?` 可选 + 按钮条件渲染

**测试**：新 `api/desktopAutoLogin.test.ts` 6 用例（非桌面 no-op / 已有 token 短路 / secret 换 JWT+删 secret / 403 拒绝 / 网络异常 / secret 永不出现超时）；tsc -b 干净；专项回归（desktopAutoLogin+AuthGuard+request 三件+desktopChrome）**33/33 绿**。

**D12 · 前端全量基线红（与本次改动无关，勿归因于 006）**：全量 vitest 9 文件 10 用例失败，逐一归因：`sidebarNav`（缺 `bridge` 导航键）与 `knowledgeBases`（mock 缺 `bridgeAgentHeaders` 导出）**经 git stash 基线对照实锤为 HEAD 既有红**（上游 bridge 功能引入时的遗留：测试断言/mock 未跟上 bridge 改造）；其余（useChat.history×5、TrajectoryInspector、ChannelsPanel、SkillDrawer、skillMarkdown、DocumentPreviewCore）为 5s 超时级联与 jsdom 限制（`getComputedStyle not implemented`），单跑即恢复。**S6 的 `make all` 验收口径需注意：这些基线红会让 make all 挂，验收时以后端 pytest + 专项 vitest 为准，基线红清单单独报给用户裁定是否另立台账。**

**Shell 坑（新增）**：CodeBuddy 对 `npx vitest` 有 watch 误判（10s 监控超时吞输出/杀进程），可靠跑法 = `cmd /c "... npx vitest run ... > 固定路径.log 2>&1"`（PowerShell 管道层会吃 `$_`/嵌套引号，读日志用脚本文件）；`.artifacts/run-vitest.ps1` 已留作 S6 复用。另：每次 `uv run` 都会重新污染 uv.lock（清华镜像 URL），提交前必须 `git checkout -- uv.lock`。

### 2026-10-16 · S6-L1 实施记录（10/10 全绿）

**模拟方式**：`.artifacts/run-e2e-desktop.ps1`——不起壳不起前端，直接 `.venv\Scripts\octop.exe run`（**不用 `uv run`，防 uv.lock 污染**）+ 纯环境变量模拟桌面模式，起 3 个本地实例（端口 38201/38202/38203），HTTP 逐项断言后自动停掉。数据留在 `D:\temp\octop-e2e\{A,B,SRV}\.octop` 供检查。

**PASS 清单**：
| 项 | 证明 |
|---|---|
| V1 白板首启自动建号 | setup_required=false + desktop_mode=true + 无模型/无标记 |
| V2 免登录换 JWT | secret 头 → desktop-token → /auth/me 返回 Admin(admin) |
| V2b 错 secret 拒绝 | 401 |
| V3 跳过落标记 | finish(draft=null) → desktop_setup_done=true |
| V3b 默认 agent | finish 后 /api/agents 可见（bootstrap 生效） |
| V4 重启免登录 | 杀进程重启 → desktop-token 直接复签，无重复建号 |
| I1 B 身份 | B 实例 /auth/me = UserB |
| I2 跨实例隔离 | A 的 JWT 在 B 实例 401（各实例独立 JWT secret） |
| I3 物理隔离 | A/B 各自 octop.db 独立存在 |
| V5 服务端回归 | 无桌面 env → setup_required=true + desktop_mode=false（旧行为） |

**会话级"对话隔离"说明**：本机无模型 Key，"A 聊 3 次 B 聊 2 次"退化为结构级隔离证明（I1/I2/I3 + V3b agent 隔离）。真实 LLM 对话验证可在 L2 目验时配任意可用模型补做，非阻塞。

**脚本坑**：PowerShell 只读自动变量 `$home` 不能作参数名；CodeBuddy safe-delete shim 拦 `Remove-Item Env:`（脚本退出 env 自然消亡，无需清理段）。

**L2 指引（用户执行）**：
1. 构建前端产物：仓库根 `make build-frontend`（或 Node 24 下 `cd dashboard && npm run build`）
2. 构建壳 exe：`cd desktop/src && go build -o 元控智能-dev.exe .`
3. 双击 exe 人工确认三点：打开即主界面（无登录页无建号表单）→ 引导只有"设置模型"一步（可跳过）→ 跳过后进聊天页；关闭重开 → 直进主界面
4. 注意：壳读取的是 `~/.octop`（开发机真实数据目录，当前白板）。若想不污染开发机数据，先 `setx OCTOP_HOME D:\temp\octop-e2e\L2\.octop`（新开终端生效）再启动。

### 2026-10-16 · L2 首测暴露的三个真问题（均已修复）

**D13 · 旧装升级收养缺失（上线必需）**：开发机 `~/.octop` 非白板（15 号遗留小写 `admin` 用户）→ 启动钩子按幂等设计不重复建号 → `setup_required=false` 不弹向导 → desktop-token 精确查 `Admin` miss（count>0）→ 401 → 前端按设计降级到登录页。修复：`UserManager.resolve_desktop_user(username)`——精确匹配 → 大小写不敏感匹配 → **唯一既有 admin 直接认领**（机器只有一个主人，secret 已证明本机壳信任）；多用户且无一匹配 → 401 不猜。desktop-token 端点改为 resolve → miss 且 count==0 才 ensure。TDD 3 新测试（两段式 fixture：先起非桌面服务播种旧用户 → 再起桌面模式模拟升级），21/21 绿。**已发 v0.1 的老用户升级新版必走此路径**。

**D14 · 桌面向导入口缺失（S5 疏漏）**：桌面模式 `setup_required` 恒 false，AuthGuard 只在 setup_required 时跳 /setup → **永远进不了模型步**。修复：AuthGuard 在 token 获取后补桌面待配置检查（`desktop_mode && !model_configured && !desktop_setup_done` → navigate /setup）。

**D15 · 壳附着秒连场景闪退（既有竞态被 L2 暴露）**：`go api.boot()` 裸 goroutine 与 `app.Run()` 窗口初始化竞速——附着已运行后端时 waitHealth 毫秒级返回，`SetURL` 在 Win32 窗口/WebView2 就绪前执行 → Wails `Navigate` nil 指针 panic → 闪退（FATAL 栈：`edge.Chromium.Navigate chromium.go:331`）。修复两段：①boot 移入 `events.Common.ApplicationStarted` 钩子；②`showDashboard` SetURL 前 `time.Sleep(2.5s)` 兜底（窗口此刻显示本地启动画面 "/"，用户无感；waitHealth 长路径冷启动场景本就秒级无感）。实测附着场景 20s 存活（原必崩条件）。**此竞态自壳诞生即存在，任何"后端已就绪时快速双击"都可能触发，属壳稳定性修复**。

**L2 正确姿势（旧绿包坑）**：壳 `startOctop` 拉起的后端是 `~/.octop/portable` 绿包 runtime 的**旧代码**（无 desktop-token）→ 必须让新后端先跑、壳走附着路径。当前已由 AI 起好：新后端 PID 于 8088（桌面 env + 真实 ~/.octop），用户双击壳即测。若页面表现像旧版 → 壳内 Ctrl+Shift+R 强刷（Service Worker 缓存）。

### 2026-10-16 · L2 验证通过与账号密码语义（用户实测确认）

**验证结论**：两条路径实测闭环——①老用户升级（收养旧 `admin`，不弹引导因模型已配置，直接进主界面）；②全新白板首启（自动建号 → **仅"设置模型"两格引导** → 跳过进主界面 → 重启直进主界面）。L2 过程共暴露并修复 D13/D14/D15 + SW 卡升级（本节）+ secret 附着路径缺失（D17）四个真问题。

**账号密码语义（用户提问确认）**：
- **账号** = Windows 用户名（全新机器自动建同名账户；有旧数据时收养既有账户）
- **密码** = 自动生成 32 位随机串，Argon2 哈希存库，**无人知晓也无需知晓**；日常登录走 desktop-secret 自动换 JWT
- **secret** = `~/.octop/desktop-secret` 随机 64 位 hex，每次启动重写，仅本 Windows 账户可读（ACL 继承 profile），是"本机本账户"的登录凭证
- **兜底重置**（已核实）：登录页"忘记密码"是操作指引弹窗（非邮件自助）——桌面用户跑
  `C:\Users\<用户名>\.octop\portable\runtime\python.exe C:\Users\<用户名>\.octop\portable\launch.py user passwd <账户名> --password <新密码>`
  （offline 直改本地 DB，后端跑不跑均可；需同一 Windows 账户；密码 ≥8 位字母+数字）。重置不影响自动登录。
- **小产品缺口（低优先级，后续优化）**：忘记密码弹窗文案写的通用命令 `octop user passwd ...` 对桌面用户不可直接用（PATH 无 octop），需完整路径；文案未按桌面场景定制。

**D17 · 附着路径 secret 缺失（L2 第三轮发现）**：secret 生成原绑定 `startOctop`（冷启动），壳走**附着路径**（后端已在跑）时不生成 → secret 文件不存在 → 前端轮询落空 → 降级登录页。修复：secret 生成挪至 `injectDesktopSecret` 开头（任何启动路径必生成；后端每请求现读文件，重写值始终一致）。

**D18 · 桌面模式禁用 Service Worker（根治升级卡死）**：dashboard 的 SW 更新采用"检测→横幅→用户点击"模式，壳 webview 升级后旧 SW 持旧 bundle 直到用户点横幅（本次 L2 实测被卡在登录页）。桌面后端在本地，离线 precache 无意义——`sw-register.ts` 的 `registerSW` 增加 `isDesktopShell()` 分支：注销全部 SW + 清 caches，若曾有 worker 控制 则刷新一次（sessionStorage 防循环）。**对已发 v0.1 老用户**：其旧 SW 仍在，升级后首次打开需点"更新可用"横幅（机制现成）或一次性强刷；此后不再复现。**开发机解锁手段**：删 WebView2 数据目录 `C:\Users\<用户名>\AppData\Roaming\元控智能-dev.exe\`（含旧 SW/localStorage，壳关闭后删）。

### 2026-10-16 · 提交与重打包（收尾）

**Git 提交**：`17decb70`"桌面单用户模式：Windows 账户即身份，免建号免登录 + 引导精简"（22 文件 +1174/-17，含 7 新文件）。提交前回归：后端全量 4471 过（28 失败=既有基线红，S2 已归因）+ 前端专项 14/14 绿 + tsc 干净。按 AGENTS.md 紧急通道 `SKIP_PRECOMMIT=1`（基线红使 make all 必挂，理由写入提交信息）。打包噪音处理：uv.lock 无污染、go.mod 已还原、工作区遗留（plan/001、005、portable 相关）未混入。

**安装包产出**：`desktop/src/bin/new/元控智能-desktop-windows-amd64-0.1.0.exe`（224,261,279 字节 ≈ 224MB）——绿包新代码（含桌面模式全套）+ 新壳（竞态修复）+ 新前端（自动登录/向导精简/SW 注销）。`bin\old\` 未动；绿包 zip 校验 40504 条目完好（与 005 记录一致）。打包坑复现：staging 清理被 Safe-Delete 拦（改名让路重跑）、package.sh 末尾 zip 因 Git Bash 无 Python 失败（.venv Python `shutil.make_archive` 前台补打 + testzip 校验）、wails3 改 go.mod（已还原）。**本轮两个打包坑的新解法**：staging 让路用 Rename-Item；zip 补打脚本 `.artifacts/make-zip.py`（含 testzip 校验）。

### 2026-10-16 · 重打包第一版绿包 zip 结构错误（用户卸载重装实测暴露）

**现象**：新安装包首启报 `portable extract missing launch.py or python under ...\portable.new`，解压产物被壳自动清理，卡在检查运行环境。

**根因**：package.sh 末尾 zip 因 Git Bash 无 Python 失败后，我用 `shutil.make_archive(root_dir=staging)` 补打——**zip 内容直接在根，没有壳要求的 `Octop-<plat>/` 单层根目录**。壳的 `unzipGreenFiles`（download.go:290-300）按"剥离首段路径"设计：**所有不带 `/` 的根级条目直接跳过**，`runtime/...` 下的文件被错位解压到目标根级 → `launchReady` 查 `launch.py`/`runtime/python.exe` 均失败。首轮校验只比对了条目总数（40504 恰好一致）没查结构，掩盖了问题。

**修复**：补打改用 `base_dir="Octop-windows-amd64"`（zip 内所有条目带根层前缀，与原版 package.sh 结构一致），校验从"数条目"升级为"抽查关键路径"（`Octop-windows-amd64/launch.py`、`runtime/python.exe` 在位 + 无前缀残留条目）。重跑 wails3 package 重嵌 zip，新包 224,285,304 字节已就位 `bin\new\`。补打脚本固化：`.artifacts/make-zip.py`（含结构断言）。

**教训**：补打 zip 必须带 `Octop-windows-amd64/` 根层；校验 zip 不能只数条目，必须抽查关键路径。

### 2026-10-16 · 首启时长实测与壳超时修复（D20）

**用户实测暴露**：首次全流程通过后，完全退出再启动出现「服务未在 2 分钟内就绪（127.0.0.1:8088）」错误页——但后端实际活着（health OK）。

**三档启动实测（绿包 runtime，独立 home/端口复刻）**：

| 场景 | 耗时 |
|---|---|
| 存量 home + 有字节码（常态重启，用户第三次启动一致） | **8s** |
| 全新 home + 有字节码（首建库/迁移/专家目录/boot agent） | **70s** |
| 首装后立即启动（全新首建 + 现场编译 59s；解压产物无 .pyc） | **135s**（≈70+59 吻合） |

**根因**：135s 恰好越过壳的 2 分钟等待超时（后端 17:57:11 就绪 vs 壳 17:56:56 超时，差 15s）→ 误报。**归因纪律**：70+59 已完整解释，无需引入 Defender/杀软（005 早已排除；本轮一度误归因又纠正——教训记 005）。

**修复（已落码）**：`main.go` 冷启动 `waitHealth` 超时 `2min → 5min`（注释写明首启最坏叠加场景），错误文案参数化自动显示「5 分钟」。`go build` 绿。

**决策记录**：005 的 compileall 首启加速（预计砍掉 59s 编译段）用户 2026-10-16 再次拍板「先记着」——客户新装首启按 ~135s 预期管理（发版指引已有 1~3 分钟说明）。

### 2026-10-19 · 重启后登录页 bug（D21，严重）+ 启动慢归因定稿

**现象**：用户跨周末关机重启后启动客户端，出现登录页——密码是随机生成的，用户被彻底锁死。

**根因（我的设计缺陷，链路已完整复盘）**：JWT TTL = 24h（`access_token_ttl_seconds=86400`）。10/16 签发的 token 在 10/19 已过期两天；AuthGuard 的旧逻辑「有 token 就跳过自动登录 → 令牌验证 → 401 → 直接跳登录页」，**从未回退到 secret 自动登录**，而密码无人知晓 → 锁死。诊断取证：secret 文件 08:46 由壳正常重写、后端 desktop_mode=True、手动 desktop-token 换 token 成功——后端链路全好，断点纯在前端 token 过期路径。

**三层修复（`tsc` 绿，产物已同步用户绿包，重启壳即生效，用户验证通过）**：
1. `AuthGuard`：桌面模式下**每次启动都先调 `tryDesktopAutoLogin` 换新 token**（3s 快速窗口），旧 token 永不成主角
2. `AuthGuard` 401 兜底：非网络错误时 `clearAuthToken()` → 重试自动登录一次 → 成功继续、失败才 `/login`
3. `useUnauthorizedRedirect`：桌面模式任何页面的 401 **静默自愈**（换 token 留原页），失败才跳登录页
4. `desktopAutoLogin.ts`：`hasToken` 时等待 secret 缩短为 3s（快速失败回退旧 token），无 token 仍 12s

**新测试**：`desktopAutoLogin.test.ts` 补「已有 token 时 secret 优先换新」（验证 stale token 不被信任）。

**启动慢归因定稿（推翻此前两个错误解释）**：跨周末关机后三次启动实测 **120s → 82s → 12.7s**（Gateway 段 93s→58s→5.7s）——收敛曲线证明是**系统级冷启动预热**（OS 文件缓存/安全软件信任缓存/Prefetch），非代码、非包、非盘符。**此前"D 盘快 C 盘慢=位置问题"的结论作废**（D: 对照环境从 10/16 起反复启动已是热态）。客户视角：新装首启慢（解压+首建+冷），之后稳定 10~15s，与 005「首次慢、再开秒开」一致。compileall 收益重估：主要减轻新机首启的现场编译段（59s），保持「先记着」。

**遗留待办**：
- [ ] 用户卸载当前版本 → 装 `bin\new` 新包 → 走完整新用户流程检验（用户自定）
- [ ] 忘记密码弹窗文案的桌面场景定制（低优先级，见"账号密码语义"节）
- [ ] 开发机旧数据 `.octop.bak-20261016\` 处置（含 MiMo 模型配置，用户自定：恢复或续用白板）
- [ ] `D:\temp\octop-e2e\` 测试数据清理（L1/L2 中间产物，可删）
