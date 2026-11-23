# 架构决策记录（ADR）

本目录保存仍在生效、或被明确否决的架构决策。一件事一个文件，文件名 `NNN-主题.md`：**编号只追加，不复用、不重排**；作废不改号，用 `Status: Superseded` 指向取代它的编号。

| 编号 | 标题 | 状态 | 日期 |
|---|---|---|---|
| [001](001-zip-runtime.md) | 启动路径的模块改从 `packages/modules.zip` 读，磁盘源码保留 | Accepted | 2026-10-27 |
| [002](002-reasoning-adapter.md) | 思考强度走既有 provider adapter 映射，落点在 `configurable.model_settings` | Accepted | 2026-10-26 |
| [003](003-no-ui-skeleton.md) | 不做「界面先出」：首屏仍等后端就绪 | Rejected | 2026-10-28 |
| [004](004-hidden-entry-points.md) | 隐藏功能入口而非删除：路由与页面一律保留 | Accepted | 2026-11-03 |
| [005](005-skill-package-mounting.md) | 技能包挂载按「目录可达」判定，不再看根目录字面值 | Accepted | 2026-11-03 |
| [006](006-chat-nav-is-new-session.md) | 侧边栏「对话」是动作：点了就新建会话 | Accepted | 2026-11-04 |
| [007](007-model-param-metadata.md) | 模型参数由本地元数据表预填，不从远程取也不推断 | Accepted | 2026-11-04 |
| [008](008-embedding-model-bundled.md) | 嵌入模型与运行时随包内置，不再要求用户下载 | Accepted | 2026-11-06 |
| [009](009-versioning-and-upgrade.md) | 版本号用日期构建号 + build_id，安装器显示升级确认并强制替换运行时 | Accepted | 2026-11-12 |
| [010](010-brand-path-rename.md) | 用户可见数据目录改为 `~/.metactl`，老数据在首次启动时整体改名迁移 | Accepted | 2026-11-18 |
| [011](011-uninstall-optional-user-data.md) | 卸载时可选删除用户数据，默认保留 | Accepted | 2026-11-23 |
| [012](012-cron-knowledge-selection.md) | 定时任务的知识库用可空三态列，未配置才继承默认 | Accepted | 2026-11-23 |
| [013](013-expert-avatar-png-priority.md) | 内置专家头像 PNG 优先，旧 SVG 长期保留 | Accepted | 2026-11-23 |

## 怎么写

- 标题写成一句判断，不是名词短语：「入口隐藏而非删除」比「入口策略」有用。
- 固定五节：背景、决策、理由、什么情况下重开、后果。前三节回答「当时为什么」，后两节给后来的人重新评估的依据。
- `**资料：**` 指向过程材料（方案稿、实测、台账）。ADR 本身不写命令、不贴日志——那些会过期。
- 状态只有三种：`Accepted` / `Rejected`（当时否决并保留原因）/ `Superseded`（被更高编号取代）。
- 一条 ADR 只讲一个决策。出现「顺便还定了一件事」时，另起一条。

## 怎么引用

在代码评审、计划、工单里写 `ADR 005`；正文第一次出现时补标题：`ADR 005（技能包挂载按目录可达）`。文件路径引用写成 `plan/adr/005-skill-package-mounting.md`。

> 2026-11-04 起不再新发 `D1, D2…` 这套并行编号：决策的身份就是 ADR 编号。历史 `D` 号保留在 `plan/archive/v0.1c/001-changes.md` §3 的最后一列，只作查旧账用。
