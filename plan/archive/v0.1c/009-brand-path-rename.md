# 009 · 数据根目录去 Octop 品牌

**状态：** 已实施并随 0.11.2005 出包（提交 173b7568 / 3467de85）
**关联：** `../adr/009-versioning-and-upgrade.md`、`003-installer-scope.md`、`008-uninstall-user-data-option.md`

## 1. 背景

领导要求自有品牌不再使用 Octop 名称。界面在 v0.1b 已完成品牌替换；用户主目录下的数据目录仍叫 `octop`，在资源管理器里直接可见。

本专题只处理**磁盘上用户可见的路径与文件名**。代码侧的包名、CLI 名称、环境变量不改（决策 8）。

## 2. 现状（2026-11-17 本机实测）

| 路径 | 归属 | 定义位置 | 本机现状 |
|---|---|---|---|
| `~/.octop` | 本仓库 | `infra/utils/paths.py:20`，`OCTOP_HOME` 优先 `:17-19` | 存在，844.0MB / 30,922 文件 |
| `~/.octop-browser` | 外部包 `octop_browser` | `packages/octop_browser/settings.py:74` | 存在，只剩空的 `record-replay\recordings` |
| `~/.octop-harness` | 外部包 `octop_harness` | `packages/octop_harness/init.py:36`、`:206` | 不存在。写入点属模块级 `init_workspace()`（CLI / 脚手架路径）；App 创建智能体走 `HarnessAgent.init_workspace()`（`agent.py:317`）→ `BackendWorkspace.init_workspace()`（`backends/workspace.py:1272`），不经过该行。实测新建两个专家后仍不生成 |
| `~/.octop-memory` | 外部包 `octop_memory` | `packages/octop_memory/_config_io.py:19` | 不存在。主链路由 `agents/memory/backend.py:48,86` 显式传 `db_path` |
| `~/.local` | uv 官方安装器 | — | 与 Octop 无关，不在本专题范围 |

体积分布：

```text
octop 合计      844.0 MB   30,922 files
  portable      830.7 MB   30,525 files   ← 运行时，随后必被替换
  agents         11.8 MB      385 files   ← 真正的用户数据
  backups         0.9 MB        2 files
  其余             ≈0 MB
```

`octop.db` 全表扫描（33 张表、所有文本列、`like '%octop%'`）只有一处命中：

```text
agents.config_json: 3 行
  "workspace_dir": "C:\\Users\\Admin\\.octop\\agents\\main"
```

`dir.py:6-8` 声明该值是权威值并**原样**交给 harness，因此不改写会在启动时按旧路径重建空工作区，并把 `~/.octop` 建回来。

`config.json` 另存 `"database": {"sqlite_path": "octop.db"}`。

## 3. 已定决策

| # | 决策 | 日期 |
|---|---|---|
| 1 | 数据根目录改为 `~/.metactl` | 2026-11-17 |
| 2 | 老数据自动搬迁，不做新旧并存 | 2026-11-17 |
| 3 | 迁移时 `~/.octop-browser` 为空则删除，非空按决策 15 处理 | 2026-11-17 |
| 4 | 根内文件名改 `metactl.db` / `metactl.log`，随迁移一并改名（含 `-wal` / `-shm`） | 2026-11-17 |
| 5 | `rename` 失败时改为复制到新根，旧根保留，界面给出提示 | 2026-11-17 |
| 6 | 不为外部包 fork 或打补丁 | 2026-11-17 |
| 7 | 工作区内部 `agents/<id>/.octop`（agent 虚拟路径约定）本期不动 | 2026-11-17 |
| 8 | 代码侧标识一律不动：`OCTOP_HOME`、单实例锁 `com.yuankong.octop.desktop`、manifest `com.tencent.octop`、CLI 名、Python 包名。单实例锁保持不变，同时装了新旧两版时旧实例会占住锁，天然挡住并发迁移 | 2026-11-17 |
| 9 | 复制回退路径排除 `portable`（830.7MB / 30,525 文件）。代价是该路径没有“升级前数据库备份” | 2026-11-17 |
| 10 | 迁移以新根为第一判据：`~/.metactl` 存在就整段跳过，不再看 `~/.octop` | 2026-11-17 |
| 11 | 迁移只由桌面壳执行；Python 侧 `PathLayout` 只认 `~/.metactl`，不写“认旧根”的回退分支，仅在新根缺失而旧根存在时打日志。服务器侧将来从零安装，不存在“先装旧版再升级”的路径 | 2026-11-17 |
| 12 | `os.Rename` 失败即转复制（不做退避重试）；复制写入 `~/.metactl.migrating`；启动时发现残留先删除重来 | 2026-11-17 |
| 13 | 卸载器同时处理新旧两个根，各自独立过安全校验：不勾选时两个根都只删 `portable`，勾选时两个根都整根删除。标记文件认 `metactl.db` / `octop.db` / `config.json` | 2026-11-17 |
| 14 | 迁移分三步，以 `.migrating` 为唯一中间态：① rename 或复制到临时目录；② 在临时目录内完成 db 三件套改名；③ 一次性改名为 `~/.metactl`。任一步失败回滚临时目录，不在残缺数据上启动 | 2026-11-17 |
| 15 | `~/.octop-browser` 非空时整体搬到 `~/.metactl/browser`（保留原结构）后删除旧目录；`BROWSER_RECORD_REPLAY_DIR` 指向 `~/.metactl/browser/record-replay` | 2026-11-17 |
| 16 | 显式设置了 `OCTOP_HOME` 的机器整段跳过迁移，只记日志 | 2026-11-17 |
| 17 | 前端 `workspacePath.ts:28`、`toolMediaBlocks.ts:123-124,132` 直接改成 `metactl`，不做双标记兼容；不在迁移时改数据库里存的会话媒体路径。已知副作用：历史会话中以 `.octop` 绝对路径记录的媒体预览失效 | 2026-11-17 |
| 18 | 迁移失败路径只由单测覆盖，用函数变量注入模拟（`var renamePath = os.Rename`，先例见 `runSQLiteBackup`）；实机只验正常路径与卸载 | 2026-11-17 |
| 19 | 全部改动一个包发布，不拆中间版本（否则会出现“数据已改名、卸载器不认新根”的中间态） | 2026-11-17 |
| 20 | 数据库 `agents.config_json.workspace_dir` 的旧根前缀由 Python 侧一次性修正：读取时若值落在旧根下则改为新根并写回。`config.json` 的 `sqlite_path` 由 Go 在迁移时改写（纯 JSON，不依赖解释器） | 2026-11-17 |
| 21 | 容器与 fnOS 部署形态一并改名（不是只修功能）：`docker/`、`fnos/`、`scripts/` 里的数据目录统一为 `~/.metactl` / 容器内 `/data/.metactl`，库名 `metactl.db`。原 `docker-entrypoint.sh` 导出 `OCTOP_HOME` 后检查 `octop.db`，改名不同步会导致容器每次重启都重新 `octop init`。应用包名、share 名（`octop`、`octop/data`、镜像名 `octop`）属标识，不动 | 2026-11-17 |
| 22 | `octop.__version__` 不再手写：绿包优先读 `OCTOP_GREEN_ROOT/VERSION.txt` 的 `octop_version`，其余场景读安装元数据。此前写死 `1.0.2b7`，导致备份清单、`/version` 与自更新探测都拿到错误版本 | 2026-11-17 |

## 4. 改动清单

### 4.1 数据根与文件名

| 文件 | 改动 |
|---|---|
| `src/octop/infra/utils/paths.py:20` | 默认根 `~/.metactl` |
| `src/octop/infra/utils/paths.py:24,33` | `metactl.db`、`metactl.log` |
| `src/octop/infra/setup/service.py:233` | systemd / launchd 场景的 `_account_home(user) / ".octop"` |
| `src/octop/infra/desktop/setup.py:149` | 同上 |
| `desktop/src/settings.go:56-65` | Go 侧默认根 |
| `desktop/portable/templates/start.bat:15,27`、`start.sh:10,21,61` | 裸绿包默认 `%ROOT%\data` 不变，仅核对 `OCTOP_HOME` 注释与回退值 |
| `src/octop/infra/utils/host_dirs.py:291` | 写权限探针临时文件改 `.metactl-root-probe-<uuid>` |

### 4.2 迁移（Go 壳，新增 `desktop/src/migrate.go` + `migrate_test.go`）

```text
migrateHome():
  if os.Getenv("OCTOP_HOME") != "":                 return 跳过（决策 16）
  if exists(~/.metactl):                            return 跳过（决策 10）
  if !safeMigratable(~/.octop):                     处理 browser 目录后 return（按全新安装）
  removeAll(~/.metactl.migrating)                   清理上次残留（决策 12）
  if rename(~/.octop, ~/.metactl.migrating) 失败:
      copyTree(~/.octop → ~/.metactl.migrating, 排除 portable)   失败则删除临时目录并报错
  renameDBFiles(~/.metactl.migrating)               octop.db/-wal/-shm → metactl.db …
  rewriteConfigSQLitePath(~/.metactl.migrating/config.json)
  if rename(~/.metactl.migrating, ~/.metactl) 失败:
      回滚：改回 ~/.octop（rename 路径）/ 删除临时目录（复制路径），本次启动报错
  migrateBrowserDir()                               ~/.octop-browser → ~/.metactl/browser，完成后删
```

失败信息通过现有 `main.go:183-186` 的 `a.setStatus(err.Error())` 展示，不新增对话框。

### 4.3 备份、探针与安装器

| 文件 | 改动 |
|---|---|
| `desktop/src/portable_upgrade.go:32` | `desktopSQLitePath` 默认 `sqlitePath = "metactl.db"` |
| `desktop/src/portable_upgrade.go:84-116` | 备份文件名前缀 `octop-desktop-pre-upgrade-` → `metactl-pre-upgrade-` |
| `desktop/src/build/windows/nsis/project.nsi:219,224` | 安装探测文件 `.octop-install-probe` → `.metactl-install-probe` |
| `project.nsi:252` | 升级读 `VERSION.txt` 的路径 |
| `project.nsi:541-555` | `un.ResolveUserDataRoot` 默认根 |
| `project.nsi:558-600` | `un.IsSafeDataRoot` 标记文件认 `metactl.db` / `octop.db` / `config.json` |
| `project.nsi:711,716` | 卸载探测文件 |
| `project.nsi` 卸载主体 | 双根处理（决策 13）：先新根，再旧根 |

### 4.4 浏览器目录

| 文件 | 改动 |
|---|---|
| `infra/utils/browser_media.py` | 增加 `BROWSER_RECORD_REPLAY_DIR=<root>/browser/record-replay`，与现有 `BROWSER_USE_PROFILES_DIR`、`BROWSER_USE_SCREENSHOTS_DIR` 同处设置 |

### 4.5 数据库一次性修正

| 文件 | 改动 |
|---|---|
| `infra/agents/workspace/dir.py`（或 manager 载入处） | `workspace_dir_from_config_json` 读取时，若值是绝对路径且以 `<home>/.octop/` 开头，替换为新根前缀并写回 `config_json` |

### 4.6 前端

| 文件 | 改动 |
|---|---|
| `dashboard/src/utils/workspacePath.ts:28` | `agentMarker` 改 `/.metactl/agents/<id>/` |
| `dashboard/src/utils/toolMediaBlocks.ts:123-124,132` | 两个标记与正则改 `metactl` |
| 对应测试 | 样本路径 `/.metactl/agents/...` |

## 5. 迁移时序

```text
安装器覆盖升级
  taskkill /F /T /IM ${PRODUCT_EXECUTABLE}      project.nsi:515-517，卸载 :725-727
        ↓
新版首次启动 · 桌面壳
        ↓
OCTOP_HOME 未设 → 目标根 %USERPROFILE%\.metactl
        ↓
.metactl 存在 → 直接 ensurePortable
        ↓ 不存在 · .octop 存在且有标记
rename/copy → .metactl.migrating → 改 db 名 → 改 config.json → 落地 .metactl
        ↓
browser 目录迁移
        ↓
ensurePortable：备份数据库 + 替换运行时
        ↓
后端启动 · config_json.workspace_dir 一次性归一化
```

## 6. 未触发迁移时的开销

迁移整段由一次 `stat` 门控：

| 场景 | 常态开销 |
|---|---|
| 全新安装 | 2 次 `stat` 后建新根 |
| 已迁移后每次升级 | 1 次 `stat` 后整段跳过 |
| 迁移真正触发（仅老用户第一次装新版） | rename 瞬时；复制约 13MB / 约 400 文件，秒级 |
| `BROWSER_RECORD_REPLAY_DIR` | 启动时设一个环境变量，无 IO |
| 卸载器双根判定 | 只在卸载时，两次文件存在性检查 |

不需要迁移进度条；失败才出提示。

## 7. 测试

| 层 | 用例 |
|---|---|
| Go 单测 `migrate_test.go` | ① 无 `OCTOP_HOME` + 新根缺失 + 旧根存在 → rename 成功，旧根消失、db 三件套改名、`config.json` 的 `sqlite_path` 改写<br>② `renamePath` 注入失败 → 走复制，旧根保留、`.migrating` 无残留、`portable` 未被复制<br>③ 预置 `.migrating` 残留 → 先清理再重来<br>④ `OCTOP_HOME` 已设 → 一个文件都不动<br>⑤ 新旧都不存在 → 不创建任何目录<br>⑥ 落地 rename 失败 → 回滚，不在残缺目录上继续 |
| Python 单测 | `PathLayout.from_env()` 默认 `~/.metactl`；`OCTOP_HOME` 仍优先；`workspace_dir` 归一化含"不在旧根下则不动"的反例 |
| 前端单测 | `workspacePath` / `toolMediaBlocks` 样本路径 |
| 实机 | 开发机（真实 844MB 数据）升级、全新安装、卸载两种勾选、静默 `/S` |

## 8. 风险与取舍

1. 复制回退期间磁盘上同时存在旧根（844MB）与临时目录（13MB），成功后旧根保留至用户自行删除。
2. 旧版本（0.11.1209 及以前）不认 `~/.metactl`，重新运行旧包会在原路径重建 `~/.octop`。降级已被安装器拦截，手动装旧包拦不住。
3. 绿包手工替换目录时没有 taskkill 保护，`rename` 可能因句柄失败 → 走复制回退。
4. 卸载器会一并删除 `~/.octop`（含开源版 Octop 的数据），无法区分归属。
5. 历史会话中以 `.octop` 绝对路径记录的媒体预览失效（决策 17）。
6. `~/.metactl/backups/` 下的历史备份文件名仍带 `octop-` 前缀，不重命名（历史产物）。

## 9. 后续

- 结项时补 ADR：数据根品牌化与首次启动迁移（跨期决策）。
- 卸载速度优化（`un.RemoveTree` / `SetDetailsPrint none`）未包含在本专题，仍待做。
