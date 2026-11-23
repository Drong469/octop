# v0.1c（已冻结）

> 冻结于 2026-11-23。内容不再更新，**不保证与代码一致，不作为现状依据**。

本目录是 v0.1c 阶段的工作记录：方案稿、议题与结论、实测数据、失败的尝试。

- 想知道现在怎么工作 → `../../architecture/`
- 想知道某个方案为什么被否 → `../../adr/`
- 怎么打包、怎么测、怎么发 → `../../runbooks/`

## 文件

| 编号 | 文件 | 主题 |
|---|---|---|
| 001 | `001-changes.md` | 改动清单（含历史 D 编号对照） |
| 002 | `002-skill-package-windows.md` | 技能包在 Windows 的挂载问题 |
| 003 | `003-installer-scope.md` | 安装器安装范围与升级路径 |
| 004 | `004-model-param-preset.md` | 模型参数元数据预填 |
| 005 | `005-knowledge-embedding-bundled.md` | 嵌入模型随包内置 |
| 006 | `006-local-model-panel-bugs.md` | 本地模型面板缺陷 |
| 007 | `007-llamacpp.md` | llama.cpp 集成 |
| 008 | `008-uninstall-user-data-option.md` | 卸载时可选删除用户数据 |
| 009 | `009-brand-path-rename.md` | 数据根改名 `~/.metactl` |
| 010 | `010-cron-knowledge-bases.md` | 定时任务选择知识库 |

## 结项记录（2026-11-23）

- 001–009 状态均已收口：完成，或「暂缓并写明原因」（arm64 系列因无实机暂缓）。
- 跨期决策沉淀为 ADR 001–013，各条「资料：」已指向本目录。
- `architecture/` 的 startup、desktop-shell、packaging、dashboard-navigation 已按结项日核对。
- `runbooks/` 的路径与自校验步骤已按 0.11.2005 更新。
- 全库引用已改指 `plan/archive/v0.1c/`；结项规则本身移到 `../../README.md`。
