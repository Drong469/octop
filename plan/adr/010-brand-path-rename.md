# 010 · 用户可见数据目录改为 `~/.metactl`，老数据在首次启动时整体改名迁移

## 背景

产品要求自有品牌不再使用 Octop，而用户在资源管理器里一眼能看到三个以 `octop` 命名的目录：

```text
~/.octop            我们的数据根（数据、库、日志、运行时、智能体工作区）
~/.octop-browser    octop_browser 包的默认状态目录（实际只剩 record-replay）
~/.octop-harness    octop_harness 的模块级脚手架目录（App 链路不触发）
~/.local            uv 官方安装器，与产品无关，不在范围内
```

改造前，数据根名硬编码在三处等价实现里（`infra/utils/paths.py::PathLayout.from_env`、`infra/setup/service.py`、`infra/desktop/setup.py`），桌面壳另有 `desktop/src/settings.go::octopHome`；根内库与日志叫 `octop.db` / `octop.log`，备份文件名前缀 `octop-desktop-pre-upgrade-*`；`config.json` 的 `database.sqlite_path` 与数据库里 `agents.config_json.workspace_dir` 都记着旧根的绝对路径。

同一品牌名还散布在容器与 fnOS 部署脚本里（`docker/docker-entrypoint.sh` 导出 `OCTOP_HOME` 后检查 `octop.db`）、卸载器数据标记、以及前端三处「剥掉宿主绝对路径前缀」的字符串匹配。

## 决策

1. 数据根改为 `~/.metactl`；根内库与日志改 `metactl.db` / `metactl.log`；备份前缀改 `metactl-pre-upgrade-*`。
2. 老数据由**桌面壳**在 `boot()` 中、`ensurePortable` 之前迁移一次：`rename` 整个目录；失败则复制（排除 `portable`）。全部破坏性动作发生在 `~/.metactl.migrating`，最后一步才改名为 `~/.metactl`。据此「新根存在」才是可信的完成判据，后续启动只需一次 `stat`。
3. 迁移三步：(a) rename 或复制到临时目录；(b) 在临时目录内把 `octop.db` / `-wal` / `-shm` 改名、改写 `config.json` 的 `sqlite_path`；(c) 一次性落地。任一步失败则回滚，不在残缺数据上启动。
4. `~/.octop-browser`：空则删除；非空整体搬进 `~/.metactl/browser` 后删旧目录。同时通过 `BROWSER_RECORD_REPLAY_DIR` 把录制目录指到新根，三个消费者（profiles / screenshots / record-replay）全部被环境变量接管，不再需要 fork 外部包。
5. 数据库里 `agents.config_json.workspace_dir` 的旧根前缀由 Python 侧一次性归一化并写回；`config.json` 的 `sqlite_path` 由 Go 侧在迁移时改写（纯 JSON，不依赖解释器）。
6. 卸载器同时处理新旧两个根，各自独立过安全校验：不勾选只删两边的 `portable`，勾选则两边整根删除；数据标记认 `metactl.db` / `octop.db` / `config.json`。
7. 前端依赖数据根路径的四处（`workspacePath`、`toolMediaBlocks`、`dockFilePath`、`useChatFileDetection`）直接改标记，不做新旧双标记兼容。
8. 容器与 fnOS 部署形态一并改名（`~/.metactl`、容器内 `/data/.metactl`、库名 `metactl.db`）；应用包名、share 名、镜像名等标识不动。
9. 代码侧标识一律不动：`OCTOP_HOME` 环境变量名、单实例锁 `com.yuankong.octop.desktop`、manifest `com.tencent.octop`、CLI 名、Python 包名。工作区内 `{workspace}/.octop/`（agent 虚拟路径约定，硬编码在外部包）不动。
10. 不 fork、不打补丁修改四个外部包。

## 理由

- **迁移必须由壳做**：壳是唯一注入 `OCTOP_HOME` 的进程，执行时后端尚未启动，不存在并发写库；服务器侧从零安装，不存在旧目录，因此 Python 侧只认新根，不写「认旧根」的回退分支。
- **中间态不可省**：若直接 rename 成 `~/.metactl` 再改库名，中途失败会让下次启动命中「新根已存在」而跳过迁移，随后面对一个库名对不上的根，新建空库——这种残缺用户不会察觉。
- **复制回退排除 `portable`**：830.7MB / 30,525 个文件，随后必然被 `ensurePortable` 整体替换；排除后只剩约 13MB / 400 个文件，秒级完成，不需要进度条，也不需要照抄 `replacePortable` 的退避重试。代价是该路径没有「升级前数据库备份」，由保留旧根兜底。
- **`workspace_dir` 必须在 Python 侧修**：库里的值是权威值、原样交给 harness；不修则智能体启动时会去旧路径 `mkdir -p`，既丢工作区又把 `~/.octop` 建回来。放 Python 侧还能同时覆盖 rename 与复制两条路径（复制路径的新根里没有解释器，壳没法执行 SQLite 改写）。
- **前端不改会静默失效**：宿主绝对路径靠字符串剥前缀转成工作区相对路径，标记不改则文件卡片、图片预览、附件下载全部拿不到内容，且不报错。
- **容器不改会重复初始化**：入口脚本导出 `OCTOP_HOME` 后按 `octop.db` 判断是否首启；库名改了而脚本没改，容器每次重启都会再跑一次 `octop init`。
- **不 fork 外部包**：`~/.octop-browser` 与 `~/.octop-harness` 的默认目录都在外部包里，但前者的三个消费点都能被 env 覆盖，后者在 App 链路不触发（只有 harness 独立 CLI 会写）。为一个不出现的目录维护打包期补丁不划算。

## 什么情况下重开

- 需要彻底去品牌（Python 包名、CLI 名、`OCTOP_*` 环境变量、四个 PyPI 包名）时，这是另一件事，需单独立项；本决策只处理用户可见磁盘路径。
- 需要迁到 Windows 规范位置（`%LOCALAPPDATA%\MetaControl`）时，「隐藏式家目录」这个前提变了，迁移与卸载逻辑都要重做。
- 上游 harness / browser 提供正式的数据目录开关时，可用配置替代 `BROWSER_RECORD_REPLAY_DIR` 这类 env 约定。
- 服务器侧真的出现「先装旧版再升级」的部署形态时，需要补 Python 侧的旧根兼容分支（当前明确不写）。
- 若将来要求历史会话里的旧绝对路径媒体仍可预览，需要在迁移时洗库；当前选择不洗。

## 后果

- 首次启动会多一个不可跳过的迁移动作；已迁移机器只多一次 `stat`，全新安装多两次。
- 复制回退路径会同时留下旧根与新根，磁盘多占约 13MB（不含运行时）；卸载器已覆盖两边。
- 历史会话中以 `.octop` 绝对路径记录的图片、附件、生成文件，迁移后预览失效（文件在，路径对不上）。
- 同机若另装开源版 Octop，其 `~/.octop` 无法区分归属，勾选删除用户数据时会被一并删除。
- 工作区内部仍存在 `{workspace}/.octop/` 目录，用户若深入查看仍会看到该名字；改名需连带修改外部包的虚拟路径约定。
- 依赖 `OCTOP_HOME` 的部署文档、systemd/launchd 单元、容器编排都跟随新默认值，旧值不再是默认。

**资料：** `plan/archive/v0.1c/009-brand-path-rename.md`（20+ 条施工决策与验收矩阵）、`plan/upstream/2026-11-18-harness-console-decode.md`（同期发现的上游问题，与本决策无关）。
