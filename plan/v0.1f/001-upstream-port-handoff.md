# 001 · 上游更新核对与移植交接

> 2026-12-08。核对 `upstream` 最新引用：`main` = `1fad0751`（1.0.3b9，2026-12-03），`develop` = `0bfc1f53`（2026-12-07，未发版）。本地基线 `664c1fb3`（1.0.2b7，2026-10-12），当前 `HEAD` = `ff6f91c5`。本文交给接手上游移植的 Agent 使用；上游引用会继续变化，执行前重新 fetch。

## 一句话

上游从 1.0.2b7 到 1.0.3b9 共 452 个提交、12 个版本标签。最值得先做的不是 b9 的大功能，而是五类小改动：`octop-gateway` 1.0.6、飞书扫码服务端自动绑定、通道变更后的私聊会话重绑、SQLite 损坏恢复、通道健康计数。它们直接对应本仓库这两周踩过的坑，成本低、与现有改造冲突小。

## 0. 当前状态

| 项 | 值 |
|---|---|
| 分支 / HEAD | `main` / `ff6f91c5` |
| 本仓库版本 | `0.12.0206` |
| 相对基线的提交数 | 本仓库 138；`upstream/main` 452；`upstream/develop` 471 |
| 依赖 | `octop-harness==1.0.5`、`octop-memory==1.0.2`、`octop-gateway==1.0.5`、`octop-browser==1.0.0` |
| 数据库迁移 | 本地已到 `022` |
| 桌面壳 | Wails / Go（`desktop/src/cmd`、`Taskfile.yml`） |
| 飞书状态 | 通道已恢复，扫码可出二维码；扫码成功后的服务端自动建通道、创建时前端等待、IM 事件订阅仍未闭环 |
| 最新安装包 | `desktop/src/bin/new/v0.1d/` 下的 `0.12.0206` |
| 代码提交 | `ff6f91c5` 已推 `origin/main` 与 `mirror/main` |

当前工作区在交接时只有本文与归档改动，没有未提交的业务代码。

## 1. 上游更新全景

| 版本 / 时间 | 主要内容 |
|---|---|
| 1.0.2（10-18） | 云端协同、专家组队、LDAP、记忆编辑/备份、技能包导入导出、一次性定时任务 |
| 1.0.3b1～b4（10-25～11-06） | 用户组/权限、MFA/Passkey、PostgreSQL 多实例、云主机页、模型预设同步 |
| b5（11-11） | 知识图谱、Rerank、跨库移动、MCP OAuth 自定义凭证、迁移 CLI、通道健康计数 |
| b6（11-15） | 托管专家、Helm、Magpie 本地模型、定时任务跟随/固定会话、本轮改动文件列表 |
| b7（11-17） | 共享记忆服务、终端接入、云地域选择器、Telegram 引用 |
| b8（11-27） | Slack/WhatsApp、CubeSandbox、CLS、`octop doctor db`、远程备份、只读分享、Git 面板、Qwen ACP、权限隔离 |
| b9（12-03） | 专家代用户调 API、工作区按轮快照/回退、Token 四视图、脚本定时任务、WPS/KDocs/CNB 连接器、TokenHub 3D |
| 未发版（12-04～12-07） | 飞书扫码服务端绑定、审批持久化、定时任务隔离、知识库修复、前端性能、SOCKS、可选依赖自替换修复 |

版本标签：`v1.0.2b8`、`v1.0.2b9`、`v1.0.2`、`v1.0.3b1`～`v1.0.3b9`，共 12 个。`develop` 另有 19 个未发版提交。

## 2. 与本仓库问题直接相关的修复

| 本仓库遇到的问题 | 上游修复 | 依据 |
|---|---|---|
| 飞书已绑定，客户端显示失败或一直转圈 | **已修，未发版** | `0bfc1f53`（12-07）：扫码状态按进程隔离；同一 agent 只保留一次扫码；子进程拿到凭据后服务端直接建通道 |
| 删除或重建通道后，原私聊会话不回复 | **已修，b9** | `26d9e250`（11-30）：通道保存/删除时同步改写 DM 会话的 `channel_id` |
| 多个飞书通道并发时 WebSocket 退出 | **已修，gateway 1.0.6** | 网关 CHANGELOG：多飞书通道共享 lark-oapi 事件循环导致 `attached to a different loop` |
| 扫码子进程冷启动 1～2 分钟 | 本仓库已自修，上游仍有 | 本仓库 `feishu_registration.py` 本地化 device-flow，不导入 280 个 API 模块 |

上游的 `feishu_bot_creator.py` 仍然 `import lark_oapi`，移植时不要覆盖本仓库的本地化 device-flow，只取状态隔离和扫码绑定逻辑。

## 3. 移植优先级

### P0：建议下一版就做

| 顺位 | 项目 | 上游依据 | 改动面 | 依赖 | 验收 |
|---|---|---|---|---|---|
| 1 | `octop-gateway` 1.0.5 → 1.0.6 | PyPI 1.0.6，2026-12-03 | `pyproject.toml` 一行 + `uv.lock` | 无 | 多通道飞书同时在线；入站媒体空/截断不再透传；QQ 媒体重试 |
| 2 | 飞书扫码服务端自动绑定 | `0bfc1f53` 子集（未发版） | 约 300 行后端 + 80 行前端 | 无迁移 | 关闭前端轮询后通道仍创建；重复扫码不覆盖已扫码 |
| 3 | 通道变更后 DM 重绑 | `26d9e250`（b9） | 6 文件、约 220 行 | 无 | 删除/重建飞书通道后，旧私聊会话仍能回复 |
| 4 | 通道健康计数 | b6；`gateway.py` 的 `runtime_status_to_dict` | 约 60 行 | gateway 1.0.5 已提供 `health_metrics()` | 卡片显示最后入站/出站、重连、丢弃计数 |
| 5 | SQLite 损坏恢复 | `cf363790`（b8） | 18 文件、约 880 行 | 无迁移 | `octop doctor db` 能检测并恢复损坏库；`busy_timeout` 生效 |
| 6 | 四个低风险补丁 | `4a636828`、`5ff4063d`、`b27484a6`、`59b3ed5d` | 各 1～4 文件 | 无 | 元宝凭据不再打日志；可选依赖不再降级 Octop；备份跳过 `-shm`；SOCKS 可用 |

#### P0-1 gateway 1.0.6

- 网关 CHANGELOG 原文：多飞书通道并发共享 lark-oapi 事件循环；入站媒体下载增加完整性校验；QQ 媒体使用校验后的读取流程。
- 改 `pyproject.toml` 的 `octop-gateway==1.0.5` 为 `==1.0.6`。
- `uv.lock` 用 `UV_DEFAULT_INDEX=https://pypi.org/simple uv lock` 生成，确认 diff 只有网关与相关依赖，且没有 `tuna.tsinghua` 地址。
- 验收：`tests/unit/gateway`、`tests/unit/api/test_attachments.py`；再手工同时启用两个飞书通道，确认不再出现 `attached to a different loop`。

#### P0-2 飞书扫码服务端自动绑定

只取 `0bfc1f53` 中与飞书有关的部分：

| 文件 | 取什么 | 不取什么 |
|---|---|---|
| `src/octop/api/routers/channels.py` | `_feishu_finish_fields`、`_existing_feishu_open_id`、`_keep_feishu_open_id`、`_bind_scanned_feishu`、`_watch_feishu_creator`、`_schedule_feishu_watch`、start/poll/stop 的 `generation`/`replace` 逻辑 | 审批持久化、定时任务隔离、团队策略、迁移 `028` |
| `src/octop/infra/gateway/bot_creators/feishu_bot_creator.py` | `STATE_DIR = tempfile.gettempdir()`、`_state_file()` 按 `OCTOP_FEISHU_CREATOR_SCOPE` 隔离 | 不要恢复 `import lark_oapi`，不要删除 `feishu_registration.py` |
| `dashboard/src/pages/Agent/Channels/components/ChannelDrawer.tsx` | `startFeishuCreator(platform, replace)`、`open_id`、`channel_id` | 不要合并上游其它 UI 改动 |
| `tests/unit/gateway/test_channels_qr.py`、`test_feishu_bot_creator.py` | 扫码生命周期用例 | — |

行为要点：

1. 同一 agent 已有扫码在等待时，第二次 start 默认返回原 `pid`，不杀进程；只有显式 `replace=true` 才重启。
2. 后端 `_watch_feishu_creator` 持续 drain stdout，一旦拿到 `app_id`/`app_secret`，直接调用 `gateway.create_channel` 或 `update_channel` 建通道。
3. poll 在 `channel_id` 已存在时返回 `finished`，即使子进程尚未退出。
4. 保存通道时保留已扫码得到的 `open_id`，避免前端后续保存把它抹掉。
5. 本仓库的 `bot_creator_env()` 要保留，确保绿包子进程能 `import lark_oapi`。

验收：

- 扫码成功后立刻关闭抽屉/刷新页面，`channels` 表仍有飞书行。
- 二维码等待期间再次点“快速配置”，二维码不消失；点“重新生成”才换码。
- 同一 agent 连续扫码两次，旧凭据不覆盖新通道。

#### P0-3 DM 会话重绑

上游 `26d9e250` 的改动点：

- `src/octop/infra/db/repos/sessions.py`：`assign_dm_channel`、`clear_dm_channel`。
- `src/octop/infra/gateway/gateway.py`：`_sync_dm_channel_binding`，在 `create_channel`、`update_channel`、`delete_channel` 调用；`_channel_id_for_session` 改为实例方法。
- `src/octop/cli/support/offline_ops.py` 与 i18n 新增的1 条提示。

本仓库 `gateway.py` 已有飞书去重路径注入和 QQ 群命令兼容，合入时只加会话重绑的 hunk，不要回退这两处。

验收：删除飞书通道后重建，原私聊会话发消息能收到回复；群会话不受影响。

#### P0-4 通道健康计数

- 本仓库 `Gateway.runtime_status_to_dict` 现在只返回 `connected`、`error`、`updated_at`。
- 上游把通道实例的 `health_metrics()` 合并进同一个 dict：`last_inbound_at`、`last_outbound_at`、`reconnect_count`、`last_reconnect_at`、`dropped_duplicate`、`dropped_stale`。
- `octop-gateway 1.0.5` 的 `BaseChannel` 已实现这些字段，本仓库只缺合并与展示。
- 前端改 `dashboard/src/pages/Agent/Channels/components/ChannelCard.tsx` 与 `useChannels.ts` 类型；文案加到 `dashboard/src/locales/{zh,en}.json`。

验收：发一条消息后卡片出现“最后入站”；重启通道后重连计数增加；重复事件被计入 `dropped_duplicate`。

#### P0-5 SQLite 损坏恢复

上游 `cf363790` 新增 `src/octop/infra/db/sqlite_doctor.py`，并改：

- `src/octop/infra/db/pool.py`：`SQLITE_BUSY_TIMEOUT_MS = 30_000`、`PRAGMA busy_timeout`、关闭连接前 `PRAGMA wal_checkpoint(TRUNCATE)`。
- `src/octop/infra/agents/memory/sqlite_restore.py`、`src/octop/infra/knowledge/graph_store.py`、`src/octop/infra/knowledge/index.py`。
- 上游 CLI 是 `src/octop/cli/commands/db.py`；本仓库 CLI 是扁平结构（`src/octop/cli/*_cmd.py`、`cli/main.py`），需要改成 `cli/db_cmd.py` 并在 `cli/main.py` 注册。

验收：`tests/unit/db/test_sqlite_doctor.py`；在临时目录构造一个损坏的 `.db`，`doctor db` 能报告并生成备份；健康库不被误改。

#### P0-6 四个低风险补丁

| 提交 | 文件 | 改动 |
|---|---|---|
| `4a636828` | `src/octop/infra/gateway/bot_creators/yuanbao_bot_creator.py` | 去掉扫码确认路径打印 `app_secret` |
| `5ff4063d` | `src/octop/infra/utils/runtime_packages.py`、`agents/providers/onnx_service.py`、`knowledge/ocr.py` | 可选依赖安装失败时不再回退到 `octop[extra]`，避免把运行中的 Octop 换成旧版本 |
| `b27484a6` | `src/octop/infra/backup/workspace_archive.py`、i18n、测试 | 导入/导出跳过 `memory.sqlite-shm`，避免 Windows `OSError 22` |
| `59b3ed5d` | `pyproject.toml`、`uv.lock` | 依赖改为 `httpx[socks]>=0.27`，SOCKS 代理下不再 `ImportError` |

### P1：第二批

| 项目 | 上游依据 | 说明 |
|---|---|---|
| 知识库修复批 | `7d4355f9`、`f362e1de`、`53a7d7c2`、`10054515`、`d3208900`、`a502331f` | 图谱续建、文档原子写、路径校验、只检索 ready 文档、xlsx 属性容错、文档读取移出事件循环。本仓库已移植图谱（`50d3a274`、`516850b8`、`00ea2816`），这批修复直接适用 |
| 聊天写入时前端刷新卡住 | `e8d13a0b` | 轨迹序列化不再占用服务 SPA 的事件循环；改 `src/octop/infra/history/trajectory/service.py` 等 12 文件 |
| 后台注册通道 | 本仓库方案，上游未做 | `create_channel`/`update_channel` 立即返回，卡片显示“连接中”，按 `channel_id` 去重并跟踪 task；解决保存后转圈 30～60 秒 |
| 脚本定时任务 | `97910069` | 859 行、24 文件、无迁移；`infra/cron/script_policy.py`、`script_run.py`、`api/routers/agents.py`、JobDrawer |
| 前端首屏性能 | `97d447a4`、`796e1ab1` | 静态资源预压缩、路由拆分、PDF 懒加载、依赖裁剪；改 `dashboard/vite.config.ts`、`vite/precompress.ts`、`src/octop/api/app.py`、`App.tsx`。与本仓库 dashboard 改造冲突中等 |

### P2：先记录，按需求排期

| 项目 | 依据 | 判断 |
|---|---|---|
| 工作区按轮快照/回退 | `572891bb` | 2,158 行；需要 harness 1.0.12+ 的按轮文件捕获；办公场景优先级低于 coding 场景 |
| Token 四视图 | `de1b5a35` + `25364351` + 迁移 `027` | 约 8,300 行 + 前端重做；工作台入口在本仓库被隐藏，先决定入口 |
| 审批持久化/定时任务隔离/团队策略 | `0bfc1f53` 其余部分 | 5,386 行、84 文件、迁移 `028`；与无角色体系冲突，只建议取飞书子集 |
| 远程备份 WebDAV/COS/S3 | `35c92b0e` | 4,356 行；有客户需求再做 |
| WPS/KDocs 连接器 | `01e90ece` | 6,853 行；客户使用 WPS 时再评估 |
| 权限收敛 | `5670016f`、`f74e7411` | 多用户/多租户才值得；单管理员安装优先级低 |

### 不建议移植

- **Electron 桌面端**：上游 `desktop/src` 已迁 Electron（`electron-builder.config.ts`、`pnpm`），本仓库是 Wails/Go；`a9e9452f` 已评估不迁。
- **Slack/WhatsApp、Helm/多实例、CubeSandbox、CLS、TokenHub/云主机、MFA/用户组/邀请、ACP Antigravity**：与当前产品方向不符。
- **目录卡片/UI 重构**：本仓库 dashboard 已改 375 个文件（品牌、隐藏入口、导航），冲突大、收益低。

## 4. 硬约束

### 依赖版本

| 组件 | 本仓库 | 上游 1.0.3b9 |
|---|---|---|
| `octop-harness` | `1.0.5` | `1.0.14` |
| `octop-memory` | `1.0.2` | `1.0.8` |
| `octop-gateway` | `1.0.5` | `1.0.6` |
| `octop-browser` | `1.0.0` | `1.0.1` |

工作区回退、审批、IM 多模态修复依赖 harness 1.0.12+；不要把这些功能直接套在 1.0.5 上。`harness 1.0.14` 的最低依赖同时要求 memory 1.0.8。

### 数据库迁移

本仓库迁移到 `022`，但 `021/022` 是 `disable_proactive_care`、`cron_job_knowledge`；上游同号是 `skill_package_download`、`skill_package_shared`。上游已到 `028`。任何带库的功能（Token 用量、连接器凭证租约等）必须重新编号到 `023+`，并同步 `tests/unit/db/test_db_pool.py` 的版本断言。

### 桌面端

上游 `desktop/src` 是 Electron，本仓库是 Wails/Go。桌面相关提交全部不可直接 cherry-pick，只取后端与 dashboard。

### dashboard

本仓库自基线起改了 375 个 dashboard 文件，上游 dashboard 改动约 12.8 万行。优先移植后端；dashboard 只取独立组件或单点修复，避免整体 UI 重构。

### i18n

服务端文案在 `src/octop/i18n/{zh,en}.json`，dashboard 文案在 `dashboard/src/locales/{zh,en}.json`。每处新增都要同时补中英文，并跑 `tests/unit/i18n`。

## 5. 建议实施顺序

### 第一批（可出 0.12.0207）

1. `octop-gateway` 1.0.6。
2. 飞书扫码服务端自动绑定 + 状态隔离。
3. 通道变更后 DM 重绑。
4. 通道健康计数。
5. 四个低风险补丁。

这一批不需要新迁移，不碰 dashboard 大改，风险最小，直接覆盖当前飞书测试里的几类问题。

### 第二批

1. SQLite doctor / pool 加固。
2. 知识库修复批。
3. 后台注册通道（解决转圈）。
4. 聊天写入时前端刷新卡住。

### 第三批

1. 单独评估 harness 1.0.14 + memory 1.0.8 升级。
2. 升级通过后再评估工作区回退、脚本定时任务、Token 四视图。
3. 远程备份、WPS 连接器按客户需求决定。

## 6. 执行手册

### 拉取上游

GitHub 直连不通，必须走代理：

```bash
git -c http.https://github.com.proxy=http://127.0.0.1:7897 fetch upstream --prune
```

核对引用：

```bash
git log -1 --format='%h %ad %s' --date=iso upstream/main
git log -1 --format='%h %ad %s' --date=iso upstream/develop
git rev-list --count 664c1fb3..upstream/develop
```

### 查看与摘取单个提交

```bash
git show --stat --format='%s%n%b' <commit>
git show <commit> -- <path>
```

不要整提交 `git cherry-pick`。`0bfc1f53` 同时包含审批、团队策略、迁移 `028`；`de1b5a35` 依赖迁移 `027`。按文件摘取，手工适配。

### 验证

后端：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen ruff check <files>
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen ruff format --check <files>
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen mypy src/octop
UV_DEFAULT_INDEX=https://pypi.org/simple UV_NO_SYNC=1 uv run --frozen pytest tests/unit/gateway -x -q
```

前端：

```bash
cd dashboard
PATH="/d/tools/nvm/v24.9.0:$PATH" npx vitest run <test-file>
PATH="/d/tools/nvm/v24.9.0:$PATH" npx tsc -b
```

本机 Git Bash 没有 `make`，无法执行 `make all`；按上面命令逐条执行等价检查。

### 提交与打包

- 不自行提交、不推送，先向项目负责人说明改动与验证结果。
- 不自行打安装包。用户验收期间不中途重打包；问题攒一批，一次出包。
- 打包前必须跑一遍扫码子进程冷启动计时，确认绿包子进程能导入 `lark_oapi`。

## 7. 环境注意

- **`uv sync` 必须带 extra**：本机跑裸 `uv sync` 会卸掉 `knowledge-ocr` 与 `local-embedding`。需要同步时用：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple uv sync --frozen --extra knowledge-ocr --extra local-embedding
```

- **`uv lock` 必须指定 pypi**：

```bash
UV_DEFAULT_INDEX=https://pypi.org/simple uv lock
```

否则 `uv.lock` 会被重写成清华镜像地址，产生 3000+ 行噪音。

- **前端测试用 Node 24**：PATH 前置 `/d/tools/nvm/v24.9.0`。Node 26 下 vitest 的 jsdom `localStorage` 为 `undefined`。
- **Safe-Delete 护栏**：脚本内 `rm -rf` 大目录可能被拦，先把目录改名让路，再清理。
- **`package.sh` 的 zip 步骤**：可能回退到 Microsoft Store 的 `python` 别名而失败；按 runbook 用 7z 补 zip，不要改脚本逻辑。

## 8. 已覆盖，不要重复做

| 项目 | 本仓库现状 |
|---|---|
| 飞书 device-flow 冷启动 | `src/octop/infra/gateway/bot_creators/feishu_registration.py` 已本地化，不导入 `lark_oapi` 顶层；保留 |
| 飞书扫码子进程 `PYTHONPATH` | `feishu_runner.py::bot_creator_env` 已处理 |
| 思考关闭时不发送 reasoning 参数 | `cba7e041`，与上游 `83581834` 等价 |
| 知识图谱 | `50d3a274`、`516850b8`、`00ea2816` 已移植；只需补上游后续修复 |
| shell 子进程输出解码 | harness 1.0.5（`01983529`）已修 |
| 通道运行状态 connected/error | `gateway.py::runtime_status_to_dict` 已有，只缺健康计数 |
| 定时任务选择知识库 | `c8b6770d`、`377806ff` 已做 |

## 9. 未决问题

1. 第一批是否现在开始？
2. Token 四视图、脚本定时任务、工作区回退是否在本期产品范围？
3. 是否允许单独开一个 harness 1.0.14 升级验证分支？它决定第二、三批能否继续。
4. 工作台入口在本仓库被隐藏；Token 用量页面移植后放在哪里，需要产品侧决定。

## 10. 参考

- 上游变更日志：`upstream/develop:CHANGELOG.md`
- 网关变更日志：<https://github.com/TencentCloud/octop-gateway/blob/main/CHANGELOG.md>
- harness 变更日志：<https://github.com/TencentCloud/octop-harness/blob/main/CHANGELOG.md>
- 依赖锁定：`pyproject.toml`
- 迁移目录：`src/octop/infra/db/migrations/`
- 桌面端：`desktop/src/`
- 上一期飞书记录：`plan/archive/v0.1d/008-feishu-channel-restore.md`
- 上游依赖评估：`plan/upstream/README.md`
