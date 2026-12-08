# 008 · 飞书通道恢复：事实与 B 方案影响复核

> 2026-12-02 初稿记录 A 方案（保持 `octop-gateway==1.0.0`）。2026-12-03 追加 B 方案复核：升级 `octop-gateway` 到 `1.0.5`，以获得持久化去重、陈旧消息闸门、Lark 国际版和媒体鉴权修复。本文只记录事实与改动清单，不含代码。

## 一句话

B 方案 = 升级 `octop-gateway` 到 `1.0.5` + 恢复前端飞书入口 + 去掉 `lark_oapi` 裁剪 + 两处宿主适配（飞书去重库路径、QQ 群命令兼容）。

## 背景

飞书在 `5e22f180`（`perf(startup): 解压改用 Windows tar，裁剪 lark_oapi 与 botocore data`）中被移除。该提交的动机是首装解压的文件数：`lark_oapi` 占 10,727 个文件，是当时文件数第一大户。裁剪记录在 `plan/archive/v0.1b/008-o5-install-prewarm.md`，那里把代价分成两笔——磁盘文件总数决定解压/安装/升级，启动时被读模块数决定每次冷启动。飞书只影响前一笔。

A 方案（只恢复入口、不升包）能让飞书跑通，但 `1.0.0` 的飞书有三处硬伤：通道重建或服务重启后飞书重投的事件会被当成新消息重复回复；断线期间堆积的事件在重连后逐条处理；媒体下载用子串匹配决定是否附 token，存在把租户 token 发给仿冒地址的风险。这三处在真实租户上都会遇到，所以改走 B 方案。

## 已核实的事实

### 恢复面（A 方案阶段）

| 编号 | 事实 | 依据 |
|---|---|---|
| F1 | 飞书通道实现随 `octop-gateway` 发布，不在本仓库：`1.0.0` 的 `FeishuChannel` 1313 行，已注册在 `_CHANNEL_MAP`、`ChannelKind.FEISHU`、`_CLASS_NAMES` | `.venv/Lib/site-packages/octop_gateway/channels/__init__.py:14`、`:34`、`:50` |
| F2 | 屏蔽只有两处：`CHANNEL_KEYS` 注释掉 `"feishu"`；`prune_vendor.py` 删除 `lark_oapi` | `dashboard/src/pages/Agent/Channels/components/constants.ts:42-43`；`desktop/portable/prune_vendor.py:78-85`、`:117` |
| F3 | 裁剪前原版就是 `"feishu"` 一行，位置在 `"wecom"` 之后；`COLLAPSED_CHANNEL_KEYS` 只含 `telegram`/`discord`，飞书默认出现在首页卡片 | `git show 5e22f180^:…/constants.ts` |
| F5 | 前端飞书 UI 完整：扫码状态机 `feishu_creating → feishu_qr → feishu_progress → feishu_done`、`QUICK_CONFIG_CHANNELS` 含 feishu、`CHANNEL_FIELDS.feishu` 四项、标签/图标/品牌色/开放平台 URL 都在 | `ChannelDrawer.tsx:87-94`、`:125-130`、`:787-833`、`:1541`；`constants.ts:81`、`:101`、`:114`、`:134`、`:155`、`:278-292` |
| F6 | 中英文案各 57 处飞书相关键，恢复不需要新增文案 | `dashboard/src/locales/zh.json`、`en.json` |
| F7 | 后端不需要为接受 `feishu` 做任何改动：请求体用 `ChannelKind` 校验；`ChannelManager` 用 `BUILTIN_CHANNELS` 做白名单；probe 已有飞书 token 失败的错误映射 | `api/routers/channels.py:37`、`:150`；`infra/gateway/gateway.py:653-655` |
| F8 | 列表接口返回全部通道行，不做 kind 过滤；过滤发生在前端 `CHANNEL_KEYS.includes(key)`，库里已存在的飞书行在恢复后会自动重新出现 | `api/routers/channels.py:118-130`；`ChannelsPanel.tsx:132` |
| F9 | `lark_oapi` 1.7.3 共 10,727 个 `.py`、19.1 MB 源文件，纯 Python，无 `.pyd`/`.so`/`.dll`/`.pyi` | `lark_oapi-1.7.3.dist-info/RECORD`；目录统计 |
| F10 | 启动路径实测不加载 `lark_oapi`：导入 `octop.infra.server` 与 `octop.api.app` 后，`sys.modules` 中飞书模块数为 0 | 本机 `.venv` 实测（2026-12-02） |
| F11 | 首装解压是真正的代价：当前绿包 `packages` 25,807 个文件，加回后 36,534 个；b18 实测 41,631 → 29,116 时，仅 Defender 解压 53.0 → 34.9s | 本机统计；`5e22f180` 提交正文 |
| F12 | 绿包子进程默认 `sys.path` 不含 `packages`：`runtime/python.exe -c "import octop"` 报 `ModuleNotFoundError` | 本机实测（2026-12-02） |
| F13 | `feishu_runner.start_feishu_creator` 用 `subprocess.Popen([sys.executable, script])`，环境只继承 `os.environ` 加 `PYTHONUNBUFFERED`；脚本顶层 `import lark_oapi`。绿包扫码创建必然失败，开发环境不受影响 | `infra/gateway/bot_creators/feishu_runner.py:42-48`；`feishu_bot_creator.py:34-35` |
| F14 | 同为子进程的 `yuanbao_bot_creator.py` 只用标准库，所以它在绿包里可以工作 | `bot_creators/yuanbao_bot_creator.py:23-54` |
| F15 | 飞书通道走 `lark.ws.Client` 长连接，不需要公网回调地址；`encrypt_key`/`verification_token` 是 HTTP 回调模式的遗留参数 | `octop_gateway/channels/feishu.py:251-252`、`:63-64` |
| F16 | 打包顺序固定：预编译 → 裁剪 → 打 `modules.zip`；裁剪是强制步骤，失败 `exit 1` | `desktop/portable/package.sh:408-409`；`plan/architecture/packaging.md:31-37` |
| F17 | runbook 有 3 处验收与「飞书已裁」绑定：第 5 步说明、zipcheck 的 `lark` 字段、验收表「`packages/lark_oapi/` 不存在」 | `plan/runbooks/build-windows-amd64.md:156-163`、`:206`、`:277` |
| F18 | `pyproject.toml` 一直保留 `lark-oapi>=1.7.3`，该依赖不需要改 | `pyproject.toml:28` |
| F19 | `constants.test.ts` 当前没有飞书断言；恢复后加不加都不影响现有用例 | `constants.test.ts` |
| F20 | 当前包中若有 `enabled=1` 的飞书行，启动通道会走到 `_start_ws_client()` 的 `import lark_oapi`；SDK 已裁，结果是 ImportError。恢复后该风险消失 | `octop_gateway/channels/feishu.py:232-234` |

### 升级面（1.0.0 → 1.0.5）

包从 PyPI 下载后逐文件对比，两版 `octop_gateway` 差异如下。

| 编号 | 事实 | 依据 |
|---|---|---|
| F21 | 共有 27 个文件差异。新增 `channels/whatsapp.py`（1948 行）、`channels/slack.py`（1352 行）、`channels/feishu_dedup.py`（147 行）、`format_tables.py`（129 行）、`channels/telegram/{delivery,policy,interaction}.py`（324 行）、`channels/weixin/text.py`（30 行） | wheel 解压后逐文件统计 |
| F22 | 改动量最大的是 `channels/telegram/channel.py`（+942/−105）、`channels/qq/channel.py`（+293/−90）、`channels/wecom.py`（+227/−107）、`channels/weixin/channel.py`（+250/−57）、`channel.py`（+270/−27）、`channels/feishu.py`（+195/−35）、`group_context.py`（+170/−12）、`manager.py`（+101/−6） | 同上 |
| F23 | `BaseChannel` 只增不删：新增 `note_inbound`、`note_outbound`、`note_reconnect`、`health_metrics`、`dispatch_inbound`、`on_inbound_claimed`、`InboundReceipt`、`plugin_group_settings`；没有删除任何方法或抽象属性 | `octop_gateway/channel.py` diff |
| F24 | `ChannelManager` 公开方法只增不删：新增 `set_inbound_handler`、`add_slack_channel`、`add_whatsapp_channel`；`add_channel`、`remove_channel`、`get_channel`、`channel_ids`、`push_text`、`probe_channel` 签名未变 | `octop_gateway/manager.py` diff |
| F25 | 未设置入站处理器时 `_admit` 返回 False，`_worker_loop` 继续走原有批处理路径；本仓库 `ChannelManager(channels={})` 不传 handler，行为与 1.0.0 一致 | `manager.py:737-741`、`:795-807` |
| F26 | `models.py` 只新增 `InboundMessage.allowed_tools: list[str] | None = None`，向后兼容 | `octop_gateway/models.py` diff |
| F27 | 飞书去重默认只走内存：路径来自 `config.dedup_db_path` 或 `OCTOP_FEISHU_DEDUP_DB`，两者都为空则不落盘；TTL 24 小时 | `channels/feishu_dedup.py:20`、`:26-34` |
| F28 | 上游在本仓库的 `gateway.py` 注入去重路径：`kind == "feishu"` 时把 `dedup_db_path` 设为 `{数据根}/feishu-dedup.sqlite`，显式配置优先 | `upstream/main:src/octop/infra/gateway/gateway.py:878-880`、`:960-977` |
| F29 | 陈旧消息闸门默认 180 秒，超龄消息直接丢弃并正常 ack；`OCTOP_FEISHU_MAX_MSG_AGE_SECONDS=0` 关闭 | `channels/feishu_dedup.py:36-45`；`channels/feishu.py` 的 `_drop_if_stale` |
| F30 | Lark 国际版：`FeishuConfig.domain` 支持 `feishu` / `lark` / `larksuite` / `international` / 自定义 URL；API base 与 WebSocket domain 同时切换 | `channels/feishu.py` 的 `_api_base`、`_ws_domain` |
| F31 | 媒体鉴权改为精确主机名比对：旧版 `"open-apis" in url` 会附 token，新版用 `urlparse().hostname` 对 `open.feishu.cn`、`open.larksuite.com` 和自定义 API host 做白名单 | `channels/feishu.py` 的 `_feishu_media_needs_auth` |
| F32 | reaction created/deleted 事件现在会被注册并 ack；未注册时 lark-oapi 返回 500，飞书会按消息同样的节奏重试 | `channels/feishu.py` 的 `_build_event_handler`、`_on_reaction_event` |
| F33 | 回复上下文补全：`parent_id`、`root_id`、`reply_quote_text` 会写进 metadata，对应 `reply_to_message_id`、`reply_to_text` | `channels/feishu.py` 的 `parse_inbound` |
| F34 | 群聊新增 `owner_commands_only`（默认 True）、`owner_ids`（默认空）、`owner_tools_only`（默认 False）；`_accepts_command` 在 `owner_commands_only=True` 且发送者不在 `owner_ids` 时拒绝 `/octop` 命令 | `group_context.py:113-115`、`:258-271` |
| F35 | QQ 通道 1.0.5 默认 `owner_commands_only=True`，且 `from_dict` 在配置缺这个键时强制设为 True；本仓库前端没有 `owner_ids` 字段 | `channels/qq/channel.py:223`、`:245-248`；`constants.ts:205-213` |
| F36 | Discord 新增 `allow_all_dms`（默认 False）；判定为 `allowed_user_ids` 非空时按名单，否则看 `allow_all_dms`。与 1.0.0「空名单不接受私聊」一致 | `channels/discord.py:50`、`:236-240`；1.0.0 同文件 `:236` |
| F37 | Telegram 新增 13 个配置字段，默认值与 1.0.0 行为一致：`group_activation='always'`、`streaming_mode='off'`、`reply_to_message=True`、`edited_messages=False`、`topic_isolation=False` | `channels/telegram/channel.py` 的 `TelegramConfig` |
| F38 | 两版 `Requires-Dist` 完全一致，升级不牵连 `octop-harness` 与 `octop-memory` | 两个 wheel 的 `METADATA` |
| F39 | 本仓库对 `src/octop/infra/gateway/gateway.py` 零改动；`infra/gateway/` 相对基线只有 `media/backend_files.py` 一行差异。移植上游代码不会与本地改造冲突 | `git diff 664c1fb3..main -- src/octop/infra/gateway/` |
| F40 | `ChannelKind` 新增 `slack`/`whatsapp`；本仓库 `ChannelCreateBody.kind` 会自动接受这两个值。前端 `CHANNEL_KEYS` 不加就没有入口，API 层多接受两个值不影响现有功能 | `octop_gateway/channels/__init__.py`；`api/routers/channels.py:37` |
| F41 | `uv.lock` 当前锁 `octop-gateway==1.0.0`，升级需要重新生成 lock | `uv.lock:2616` |

## B 方案必须改

| 序号 | 文件 | 改动 | 原因 |
|---|---|---|---|
| 1 | `pyproject.toml` | `octop-gateway==1.0.0` → `==1.0.5` | 获得飞书 1.0.5 的全部改进 |
| 2 | `uv.lock` | 重新生成 | 锁定新版本；用 `UV_DEFAULT_INDEX=https://pypi.org/simple uv lock`，避免镜像地址重写 |
| 3 | `src/octop/infra/gateway/gateway.py` | 移植 `_with_feishu_dedup_path`，在配置构建时对 `kind == "feishu"` 调用 | F27/F28：不注入路径，持久化去重不生效，重启后仍会重复回复 |
| 4 | `src/octop/infra/gateway/gateway.py` | 对 `kind == "qq"` 注入 `group_context.owner_commands_only = False` | F34/F35：不注入，QQ 群斜杠命令全部失效（`owner_ids` 为空，没有人是 owner） |
| 5 | `dashboard/src/pages/Agent/Channels/components/constants.ts` | 删掉 42-43 行注释，在 `"wecom"` 后加回 `"feishu"` | 目录卡片、新建抽屉、通道计数都从这个数组来 |
| 6 | `desktop/portable/prune_vendor.py` | 删除 `prune_lark` 函数与 `main()` 中的调用；同步修改模块 docstring、`assert_no_boot_import` 的注释与错误文案；保留 `botocore/data` 裁剪 | 不裁才能随包带上 SDK |
| 7 | `desktop/portable/package.sh` | 更新 117-119、129 行的注释与日志文案（不再包含 lark） | 日志不能与实际行为不符 |
| 8 | `src/octop/infra/gateway/bot_creators/feishu_runner.py` | 在 `Popen` 的 `env` 中补 `PYTHONPATH`，指向 `octop` 包所在的 `packages` 目录 | F12/F13：绿包扫码创建必需 |

第 3、4 项的落点相同：本仓库 `gateway.py` 的配置构建函数（对应上游 `_build_config`）。上游代码可直接对照移植，本地该文件与基线一致，无冲突。

第 8 项的写法：从 `octop.__file__` 推出 `packages` 根（`Path(octop.__file__).resolve().parent.parent`），追加到已有 `PYTHONPATH` 前面，再传给子进程。不要改 `launch.py` 的全局环境——那会影响 agent 工具壳等所有子进程。

## 文档同步

| 序号 | 文件 | 改动 |
|---|---|---|
| 9 | `plan/runbooks/build-windows-amd64.md` | 第 5 步标题与说明改为「只裁 botocore/data」；zipcheck 的 `lark` 字段改为预期 `True`（或删掉该字段）；验收表改为「`packages/lark_oapi/` 存在」 |
| 10 | `plan/architecture/packaging.md` | 第 22 行的裁剪说明；第 36 行去掉「启动路径 import lark_oapi 就断言失败」 |
| 11 | `plan/archive/v0.1d/README.md` | 索引加 008 行（已完成） |

## 回归清单

### 自动化

| 项 | 命令 | 说明 |
|---|---|---|
| 网关与通道单测 | `uv run pytest tests/unit/gateway -x -q` | 48 个测试文件，覆盖 CLI 通道、Discord、飞书创建脚本、HITL、流式投影等 |
| API 单测 | `uv run pytest tests/unit/api -q` | 通道路由、附件、终端会话 |
| 全量门禁 | `make all` | 格式、lint、mypy、全部测试 |
| 依赖一致性 | `uv lock --check` | 确认 lock 与新版本匹配 |

### 真实通道冒烟

| 通道 | 重点 | 原因 |
|---|---|---|
| 飞书 | 扫码创建、手工凭据、收发、重启后重投不重复、引用回复、媒体上传下载 | B 方案的核心目标 |
| QQ | 群聊斜杠命令、@触发、C2C 流式 | F34/F35 的行为变化 |
| 微信 / 企业微信 / 元宝 / 钉钉 | 各发一条、检查连接 | 1.0.5 改了这四个通道的实现 |
| Telegram | 私聊、群聊、是否 @ 都试 | `+942/−105`，改动最大 |
| Discord | 私聊白名单、频道消息 | 新增 `allow_all_dms` |

### 打包

| 项 | 预期 |
|---|---|
| `packages/lark_oapi/` | 存在，约 10,727 个文件 |
| `packages` 文件数 | 约 36,534 |
| 首装解压 | 比当前包慢 13–16s，属预期回退 |
| 首次启用飞书 | 记录实际耗时（编译 10,727 个模块） |
| 安装包体积 | 比当前包大约 5–6 MB |

## 代价

| 项 | 数值 | 说明 |
|---|---|---|
| 首装/升级解压 | 回退约 13–16s | 文件数 25,807 → 36,534，按 b18 实测比例折算；只发生一次 |
| 绿包包体 | 未压缩 +19.1 MB，压缩后约 +5–6 MB | amd64 安装包在 225 MB 量级，1 GB 上限无压力 |
| 每次冷启动 | 不变 | 启动路径不加载 `lark_oapi`（F10 实测 0 个模块） |
| 首次启用飞书 | 一次性编译 10,727 个模块、28.7 MB `.pyc` | 发生在保存/检查连接时，不在启动时；数值需打包后实测 |
| 网关包本身 | 160 KB → 226 KB | 可忽略 |

可选优化：把 `lark_oapi` 预编译后打进单独的 zip 用 `zipimport` 加载，磁盘文件数从 +10,727 变成 +1，首装不回退。代价是多一个打包步骤、包体再增约 28.7 MB 未压缩，且每次进程内首次导入走 zip。本期不做。

## 扫码创建的启动性能（0.12.0205 修复）

0.12.0204 安装后，飞书「快速配置（扫码）」一直停在「生成二维码中」。根因不在网络，也不在 `PYTHONPATH`：子进程确实启动了，但卡在 `import lark_oapi`。

| 编号 | 事实 | 依据 |
|---|---|---|
| F42 | `lark_oapi/__init__.py` 只有 17 行，但执行 `from . import ws`、`from .api import *`（280 个 API 模块）、`from .scene.registration import ...`，共 10,727 个 `.py` | `lark_oapi/__init__.py:1-9`；目录统计 |
| F43 | 开发环境 `.venv` 有 10,623 个 `.pyc`，`import lark_oapi` 仍超过 60 秒；绿包无缓存时超过 120 秒。这不是字节码编译问题，是执行导入的开销 | 本机计时（2026-12-03） |
| F44 | 扫码只用 `register_app` 一个入口；实现在 `lark_oapi/scene/registration/__init__.py`，436 行，仅依赖 `requests`/`httpx`/stdlib | `scene/registration/__init__.py` |
| F45 | 已将同步 device-flow 本地化到 `src/octop/infra/gateway/bot_creators/feishu_registration.py`（基于 lark-oapi 1.7.3，MIT），保留 init/begin/poll、domain 切换、slow_down、app_preset | 新增文件；单测 `tests/unit/gateway/test_feishu_bot_creator.py` 6 例通过 |
| F46 | 本地化后 `feishu_bot_creator.py create` 在 1 秒内输出 `show_qrcode`，随后进入轮询；`feishu_bot_creator.py` 不再导入 `lark_oapi`，版本检查一并移除 | 本机实测（2026-12-03） |

这个修复不影响飞书通道本身：`FeishuChannel` 仍然使用 `lark_oapi` 的 WebSocket 客户端，SDK 仍需随包分发。只是扫码子进程不再为一次 device-flow 付出整包导入的代价。

## 待验证

| 编号 | 项 | 验证方式 |
|---|---|---|
| V1 | 飞书扫码创建（`lark_oapi.scene.registration`）是否对普通企业租户开放 | 真实租户点一次「飞书 → 扫码创建」 |
| V2 | 绿包里补 `PYTHONPATH` 后，扫码子进程能正常导入 SDK | 打包后跑一次扫码流程，看子进程输出 |
| V3 | 长连接在内网/代理环境的稳定性（断线重连、心跳） | 真实租户连续运行 30 分钟以上 |
| V4 | 首次启用飞书的实际耗时 | 客户机（有杀软）上计时 |
| V5 | 持久化去重是否真的生效 | 配置后重启服务，让飞书重投同一条消息，确认不回复第二次 |
| V6 | QQ 注入 `owner_commands_only=False` 后群命令恢复 | 建一个 QQ 群，发 `/help` |
| V7 | 1.0.5 对微信、企业微信、元宝、钉钉的行为变化 | 每个通道各发一条消息 |
| V8 | Telegram 改动最大的通道是否回归 | 私聊、群聊、@ 与非 @ 各一条 |

## 未决

1. 是否补一份 `docs/feishu-channel.md`。上游没有这份文档，`docs/discord-channel.md` 是现有样板；不补的话，配置步骤只留在本文与飞书开放平台。
2. 是否在 `constants.test.ts` 加一条飞书断言。不加不影响测试，加了能防止下一次裁剪再静默移除入口。
3. 恢复后 `prune_vendor.py` 的 `assert_no_boot_import` 是否保留。保留就要改文案并说明它现在防的是什么；删除则脚本只剩 botocore 一段。
4. QQ 的 `owner_commands_only` 长期是否要做成前端可配。本期先用后端注入保持旧行为，等有需求再加 UI。
5. 是否顺带把 Slack / WhatsApp 的前端入口补上。1.0.5 已带实现，只差常量、图标、文案。

## 结论

B 方案的最小改动是 8 个文件：版本号、lock、两处 `gateway.py` 适配、前端一行、裁剪脚本、打包脚本注释、扫码子进程环境变量。接口层面 `1.0.5` 向后兼容（只增不删，未设置 handler 时走旧路径），真正的风险集中在两处：QQ 群命令的默认值变化，以及 Telegram / 微信 / 企业微信的实现重写，需要真实通道冒烟。

飞书本身在 1.0.5 获得的四项能力——持久化去重、陈旧消息闸门、Lark 国际版、媒体鉴权精确匹配——都是真实租户会遇到的问题，值得这次升级。
