# 001 · 本期改动台账（v0.1c）

> 定位：v0.1c 期间所有改动的总台账。零散条目追加到 §2；成体系的需求单列专题文档，在 §0 登记。

## 0. 文档索引

| 文档 | 范围 |
|---|---|
| `001-changes.md`（本文件） | 本期零散改动台账 |
| `002-skill-package-windows.md` | Windows 上技能包无法挂载的根因、实测与修复 |
| `003-installer-scope.md` | 安装包安装范围（仅为我 / 所有用户 / 静默参数）的决策与实测 |
| `004-model-param-preset.md` | 模型参数预置：五家厂商的官方数据、映射取舍与防护手段 |
| `005-knowledge-embedding-bundled.md` | 嵌入模型与依赖随 Windows 绿包内置：查找顺序、离线加载、失败归因、打包与 CI 接线 |
| `006-local-model-panel-bugs.md` | 本地模型面板四处缺陷：inline 判定、`local_models` 语义、预设示例模型、失败静默 |
| `007-llamacpp.md` | 本地推理引擎 llama.cpp 接入：router 模式实测、上下文下限、方案决策与交付边界 |
| `008-uninstall-user-data-option.md` | Windows 卸载器“可选删除用户数据”：方案、边界与验收矩阵 |
| `009-brand-path-rename.md` | 数据根目录去 Octop 品牌：`~/.octop` → `~/.metactl`、首次启动迁移、卸载器双根、文件名与前端路径标记 |

## 1. 使用规则

| 项 | 规则 |
|---|---|
| 需求编号 | `R1, R2…` 按到达顺序，一条一行，不合并语义 |
| 决策编号 | 2026-11-04 起不再新发 `D` 号，决策直接用 `adr/` 编号引用（见 `../adr/README.md`）；历史 `D` 号留在 §3 末列，不删不改 |
| 升格标准 | 满足任一即单列专题：跨端（前端 + 后端 / 壳 / 打包 ≥ 2 项）、需要数据模型或接口契约、预计 > 5 个文件或 > 1 个工作日 |
| 范围列 | 前端 / 后端 / 壳 / 打包 / 跨端 |
| 非显然结论 | 只写「下次会踩同一个坑」的内容：根因、查证过的结论、副作用；纯删减与改文案不写，验证通过数不进文档 |
| 拆分时机 | §2 超过 80 行或单模块超过 30 条才拆，按用户可见功能面拆，不按前端 / 后端 |

状态列：`✅` 已完成；`⛔` 实施后回退（原因见对应决策）；`▶` 进行中。

## 2. 改动清单

| # | 范围 | 需求或问题 | 触及模块 | 处置 | 状态 |
|---|---|---|---|---|---|
| R1 | 前端 | 主界面侧边栏「远程桌面」入口不再对用户可见 | `layouts/sidebarNav.tsx`、`layouts/sidebarNav.test.ts` | 注释 control 分组条目，路由与页面保留；同步「故意隐藏项」守卫测试 | ✅ 2026-11-02 |
| R2 | 前端 | 聊天模型选择器去掉「自动」，默认直接使用偏好模型（星标） | `pages/Chat/components/ChatInputActionsRow.tsx`、`pages/Chat/hooks/useChatComposerResources.ts`、`locales/{zh,en}.json` | 删除自动项；初值改为 会话覆盖 → 会话记录 → 偏好模型 → 首个可用模型；窗口 focus 时刷新偏好 | ✅ 2026-11-02 |
| R3 | 前端 | 模型配置表单打开时不显示已存 API Key | `pages/Settings/Models/components/modals/ProviderConfigModal.tsx`、`components/cards/ProviderCard.tsx`、`apiKeyMask.ts`、`locales/{zh,en}.json` | 表单回填掩码；眼睛切换完整值；保存与测试连接把掩码视为未改动 | ✅ 2026-11-02 |
| R4 | 前端 | 模型配置的「备注」字段无实际用途，界面臃肿 | `components/modals/ProviderConfigModal.tsx`、`components/forms/ProviderFormPanel.tsx`、`components/cards/ProviderCard.tsx`、`locales/{zh,en}.json` | 移除编辑 / 新建的备注输入与卡片展示；后端 `note` 字段与历史数据保留 | ✅ 2026-11-02 |
| R5 | 前端 | 单账号部署下「用户」管理入口无使用场景 | `layouts/sidebarNav.tsx`、`layouts/settingsNav.ts`、`sidebarNav.test.ts`、`settingsNav.test.ts` | 注释主侧边栏与设置中心两处入口；`/admin/users` 路由与页面保留 | ✅ 2026-11-02 |
| R6 | 前端 + 后端 | 记忆的「情绪日记」「主动关心」两个入口冗余，且主动关心默认开启 | `pages/Agent/Memory/MemoryPanel.tsx`、`infra/db/repos/proactive_care_config.py`、`infra/proactive/scheduler.py`、`db/migrations/021_disable_proactive_care.*`、`tests/unit/proactive/test_scheduler.py` | 隐藏两个 tab；默认值改为关闭、仅显式 `enabled=1` 才调度；迁移把存量置 0 | ✅ 2026-11-02 |
| R7 | 前端 | 记忆页「用户画像」tab 冗余，入口移到账户菜单 | `pages/Agent/Memory/MemoryPanel.tsx`、`pages/Agent/Memory/index.tsx`、`pages/Agent/Memory/ProfileOverview.tsx`、`pages/Agent/Profile/index.tsx`、`routes/index.tsx`、`components/AvatarDropdown.tsx`、`locales/{zh,en}.json` | 新建 `/profile` 独立页 + 记忆页 `?tab=` / `?entity=` 深链 | ⛔ 2026-11-02 已实施后回退（见 ADR 004） |
| R8 | 前端 | 记忆树 tab 与用户画像入口重复，页面顶部 tab 过多 | `pages/Agent/Memory/MemoryPanel.tsx`、`locales/{zh,en}.json` | 隐藏 tab；记忆树改为独立视图，只从画像「去记忆库」进入，顶部给「返回用户画像」 | ✅ 2026-11-02 |
| R9 | 前端 | 概览页四个统计卡片不可点，看不出数据去哪查 | `pages/Agent/Memory/Overview.tsx`、`pages/Agent/Memory/Overview.module.less`、`pages/Agent/Memory/MemoryPanel.tsx`、`locales/{zh,en}.json` | 卡片可点：长期记忆→列表视图、关键主题→主题视图、对话记忆→原始素材、待处理→记忆沉淀；记忆树记录来源页，返回按钮随之变化 | ✅ 2026-11-02 |
| R10 | 前端 | 记忆流水线与统计卡片是两个同名入口，目标页还不同；记忆沉淀 tab 与「待处理」卡片重复 | `pages/Agent/Memory/Overview.tsx`、`pages/Agent/Memory/Overview.module.less`、`pages/Agent/Memory/MemoryPanel.tsx` | 流水线取消跳转回归纯展示；卡片悬停改为位移 + 品牌阴影；记忆沉淀 tab 隐藏，改由待处理卡片进入 | ✅ 2026-11-03 |
| R11 | 前端 | 记忆页「整理记录」「对话记录」两个 tab 没有使用场景 | `pages/Agent/Memory/MemoryPanel.tsx` | 注释两个 tab、内容分支与组件导入；顶部只剩 概览 / 用户画像 / 设置 | ✅ 2026-11-03 |
| R12 | 后端 + 前端 | Windows 上技能包无法启用，提示「存储根目录须为 / 或工作区根目录」 | `infra/agents/manager.py`、`infra/agents/workspace/dir.py`、`tests/unit/agents/*`、`locales/{zh,en}.json` | 判定改为「技能包目录在 root_dir 之下即可」（盘符根、家目录、`~/.octop` 均可）；skills_dir 改传虚拟路径；提示语改为引导语。详见 `002-skill-package-windows.md` | ✅ 2026-11-03 |
| R13 | 前端 | 设置中心左栏「知识库」挂在「个人」组，与模型、插件同属资源管理 | `layouts/settingsNav.ts`、`layouts/settingsNav.test.ts`、`../architecture/dashboard-navigation.md` | 条目移入「管理」组，排在「模型」之后、「插件」之前；补分组归属断言 | ✅ 2026-11-03 |
| R14 | 前端 | 技能包与连接器是两个独立入口，技能包在高频使用场景之外 | `layouts/settingsNav.ts`、`layouts/sidebarNav.tsx`、`pages/Agent/Connectors/{index.tsx,index.module.less}`、`pages/SkillPackages/index.tsx`、`locales/{zh,en}.json`、`sidebarNav.test.ts`、`settingsNav.test.ts` | 两处导航入口合并为「技能·连接器」；连接器页新增第 4 个 tab「技能包」，复用抽出的 `SkillPackagesPanel`；`/skill-packages` 路由保留直输可达 | ✅ 2026-11-03 |
| R15 | 前端 | 聊天输入区工具条过重：快捷指令、上传、AI 润色三个按钮常驻 | `pages/Chat/components/{ChatInputActionsRow.tsx,ChatInputActionsRow.test.tsx,ChatInput.tsx}`、`chatInputCore.partial.less`、`chatThemeOverrides.partial.less` | 隐藏快捷指令与润色入口；文件/文件夹上传并入「+」菜单；模型按钮外显当前模型短名；工具条按钮收为 32px 无描边、发送键改圆形 | ✅ 2026-11-03 |
| R16 | 前端 | 侧边栏「对话」点击无反应；工具条另有重复的「新建对话」按钮 | `layouts/Sidebar.tsx`、`pages/Chat/index.tsx`、`pages/Chat/components/{ChatInputActionsRow.tsx,ChatInputActionsRow.test.tsx,ChatInput.tsx}`、`chatInputCore.partial.less`、`chatThemeOverrides.partial.less` | 「对话」改为新建会话动作；移除工具条新建按钮及其 prop 链与 `.newChatBtn` 样式。归属规则见 `../adr/006-chat-nav-is-new-session.md` | ✅ 2026-11-03 |
| R17 | 前端 | 安全防护页有 6 个 tab，普通用户看不懂命令防护、文件访问、敏感信息、技能扫描、审计日志 | `pages/Settings/Security/index.tsx`、`locales/{zh,en}.json` | 整条 tab 栏去掉，只留「工具审批」；其余 tab 保留、`?tab=` 直连可达；副标题与页脚按单功能页收敛（见 §4） | ✅ 2026-11-03 |
| R18 | 前端 | 改一个模型要先点供应商的修改、再进「管理模型」、再点该模型的修改，三层跳转 | `pages/Settings/Models/{index.tsx,components/sections/ActiveModelPool.tsx,components/modals/ProviderConfigModal.tsx,components/modals/ModelListEditor.tsx,components/modals/ModelListEditor.test.tsx}`、`locales/{zh,en}.json` | 可用模型池每行加「编辑模型」，打开同一面板并直接展开该模型表单（见 §4） | ✅ 2026-11-03 |
| R19 | 前端 | 智能体设置的三张身份卡片（称呼 / 名字 / 人设）要点「编辑」弹窗才能改，多一步且与「自定义指令」的直改式不一致 | `pages/Agent/Personalization/components/ProfilePanel.{tsx,test.tsx}`、`locales/{zh,en}.json` | 三张卡片改为框内直接输入，右上角按钮变「保存」（未修改时禁用）；移除 Modal 与 `editing` / `draft` 旧 state；人设用 2–6 行自适应 textarea；清理 `profile.edit/cancel/empty` 三个失效文案 | ✅ 2026-11-04 |
| R20 | 前端 | 技能包空态把「创建」当主操作，但市场导入才是更常用路径；「创建技能包」叫法普通用户不知道指自建 | `pages/SkillPackages/index.tsx`、`locales/{zh,en}.json` | 两个按钮互换位置与主次色：市场导入改主操作并换 `+` 图标；「创建技能包」改名「自定义技能包」并换 `Pencil` 图标；列表头部同一文案的按钮图标同步 | ✅ 2026-11-04 |
| R21 | 打包 | 安装包固定装到 `C:\Program Files` 且强制管理员；产品按 Windows 账号隔离数据，老板要求像常规软件那样可选安装范围 | `desktop/src/build/windows/nsis/{project.nsi,wails_tools.nsh}` | 单包多范围：默认「仅为我安装（推荐）」→ `%LOCALAPPDATA%\Programs\MetaControl`；「本机所有用户」→ Program Files，未提权时 `runas` 自我重启。升级沿用原范围与目录、不显示选择页；`/S` 默认机器级并支持 `/currentuser`、`/allusers`；卸载器按范围自我提权。详见 `003-installer-scope.md` | ✅ 2026-11-04 |
| R22 | 前端 | 侧边栏「工作台」入口暂不使用 | `layouts/sidebarNav.tsx`、`layouts/sidebarNav.test.ts`、`layouts/sidebarNavLayout.test.ts` | 注释 control 分组的工作台条目与 `PanelsTopLeft` import；`/workbench` 路由、页面与常驻挂载保留。守卫测试把 `workbench` 列入故意隐藏项；布局测试改用 `acp` 验证分组渲染 | ✅ 2026-11-04 |
| R23 | 前端 | 专家页「我的团队」tab 上的 BETA 角标不对外展示 | `pages/Experts/index.tsx` | 注释角标 span；`.tabBetaBadge` 样式与 `experts.teams.betaBadge` 文案保留，恢复只需取消注释 | ✅ 2026-11-04 |
| R24 | 后端 + 前端 | 预置供应商的模型参数空白或不准确：上下文显示假兜底值导致真按 128k 截断，推理未开，思考强度为空，支持视觉的模型读不了图 | `infra/agents/providers/{model_metadata.py,data/model_metadata.json,probe.py,presets.py,resolved.py}`、`api/routers/setup.py`、`api/types/provider.ts`、`pages/Settings/Models/{modelDraft.ts,providerApi.ts,providerConnection.ts,useProviders.ts,modelMeta.tsx,components/modals/*,components/forms/ProviderFormPanel.tsx}`、`pages/Setup/{wizardClient.ts,steps/ModelStep.tsx}`、`pages/Chat/hooks/useChatContextWindow.ts` | 建本地元数据表按 host+model_id 查参数，`fetch-models` 返回时附带，新建条目直接落上下文/模态/最大输出/思考档位；预置卡片同步改官方模型名（`deepseek-v4-flash`→`deepseek-flash`）；占比图兜底改为在线 200k、本地 128k。决策见 `../adr/007-model-param-metadata.md`，过程见 `004-model-param-preset.md` | ✅ 2026-11-04 |
| R25 | 后端 + 前端 | 第二批厂商（MiMo / 智谱）需要参数预填；且拉取后「思考强度」保存不住 | `infra/agents/providers/data/model_metadata.json`、`tests/unit/agents/test_model_metadata.py`、`pages/Settings/Models/components/forms/ProviderFormPanel.tsx`、`plan/archive/v0.1c/004-model-param-preset.md` | 表内新增 MiMo（按量付费 + Token Plan 中国区两个 host）与智谱 GLM-5.3 系列 4 个 + GLM-5V-Turbo；修复 `handleSubmit` 保存时漏传 `reasoning_config` 的缺陷（此前只落 `reasoning:true`，重开编辑时回退成「自动 / 无档位」） | ✅ 2026-11-05 |
| R26 | 前端 | 同一品牌的海外站点（Z.AI / Singapore / International）国内用不到，却与国内站点并列展示 | `pages/Settings/Models/presetUtils.ts`、`presetUtils.test.ts`、`components/preset/PresetProviderSelect.test.tsx` | `groupPresets` 跳过 `variant` 含 intl / international 的变体；只剩一个国内变体时自动退化为单卡片。已配置的海外 provider 行不受影响 | ✅ 2026-11-05 |
| R27 | 后端 | Kimi 模型参数缺失：只覆盖到 DeepSeek / MiMo / 智谱，Kimi 拉下来是空白 | `infra/agents/providers/data/model_metadata.json`、`tests/unit/agents/test_model_metadata.py`、`plan/archive/v0.1c/004-model-param-preset.md` | 只收 K3 及以上三个模型（k3.1-pro / k3.1-pro-highspeed / k3），1M 上下文、输出 131072、文本+图片；K3 系列不接受 `thinking`，统一用 `openai_reasoning_effort` 只发顶层 `reasoning_effort`（low/high/max，默认 max），toggle 关闭。hosts 为 `api.moonshot.cn` 与 `api.kimi.com`（Coding Plan） | ✅ 2026-11-05 |
| R28 | 后端 | MiniMax 模型参数缺失（DeepSeek / MiMo / 智谱 / Kimi 已覆盖，MiniMax 仍是空白） | `infra/agents/providers/data/model_metadata.json`、`tests/unit/agents/test_model_metadata.py`、`plan/archive/v0.1c/004-model-param-preset.md` | 收 MiniMax-M3.1-Flash 与 MiniMax-M3：1M 上下文、文本+图片；M3.1-Flash 用 `openai_reasoning_effort` （low/medium/high/xhigh/max，默认 max，不可关），M3 用 `status_only`（官方只认 adaptive/disabled，我们的 thinking adapter 会发 enabled 导致 400）。输出上限官方未公布故不填；hosts 含 `api.minimaxi.com` 与 `api.minimax.cn` | ✅ 2026-11-05 |
| R29 | 跨端 | 启用知识库要求用户自己下载嵌入模型（92MB）；脱网机器上连 FastEmbed 依赖都装不上，本地嵌入实际不可用 | `infra/agents/providers/onnx_service.py`、`infra/knowledge/gate.py`、`api/routers/knowledge_bases.py`、`desktop/portable/{_common.sh,package.sh,vendor-wheels.sh,stage_embedding_model.py,verify_embedding.py,requirements-windows-amd64.txt,requirements-windows-arm64.txt,templates/launch.py}`、`.github/workflows/octop-desktop.yml`、`pages/KnowledgeBases/{index.tsx,index.module.less,embeddingModelState.ts}`、`locales/{zh,en}.json` | ① fastembed/onnxruntime 作为绿包固定依赖（`uv export --extra local-embedding`）；② `bge-small-zh-v1.5` 权重随包放绿包根 `embedding_models/`，查找顺序「用户目录 → 内置目录」，写操作只落用户目录；③ 命中内置目录时以 `local_files_only=True` 加载，用户自下载的模型保持联网；④ 能力上报增加 `embedding_source` 与四类 `failure_reason`，抽屉按三态渲染、默认选中内置模型、底部常显状态行；⑤ 失败不自动下载，给「重新下载 / 改用在线 Embedding」两个出口。详见 `005-knowledge-embedding-bundled.md`、ADR 008 | ✅ 2026-11-06 |
| R30 | 前端 | 模型设置的内联编辑面板下，本地运行时的模型列表、下载目录回填、下载任务轮询全都不加载（b23/b24 实机） | `pages/Settings/Models/components/modals/ProviderConfigModal.tsx` | 新增 `isActive = inline 或 open`，两处只认 `open` 的 effect 与依赖数组改用它。详见 `006-local-model-panel-bugs.md` | ✅ 2026-11-09 |
| R31 | 后端 | ONNX 内置嵌入模型在模型编辑器里被判「未下载」，启用开关与测试连接被拦；知识库页同一个模型显示「内置」 | `infra/agents/providers/onnx_service.py`、`tests/unit/agents/test_onnx_bundled_model.py` | `status_payload.local_models` 去掉 `has_user_cache_copy` 过滤，改为返回所有可用模型（含内置） | ✅ 2026-11-09 |
| R32 | 后端 | Ollama 预置自带 `llama3` / `mistral` 两个示例模型，落库后永久「未下载」，「测试连接」按第一条探测必然 404 | `infra/agents/providers/presets.py`、`tests/unit/test_provider_preset_expansion.py` | 注入预置时把 ollama 的 `models` 清空；ONNX 预置不动 | ✅ 2026-11-09 |
| R33 | 前端 | 本地模型列表请求失败被静默吞掉（只对含 `503` / `connect` 的错误给提示），异常时界面与「没有模型」无法区分 | `ProviderConfigModal.tsx`、`locales/{zh,en}.json` | 任何失败都置不可用状态；文案改为「无法读取本机模型列表，请确认 Ollama 已安装并正在运行。」 | ✅ 2026-11-09 |
| R34 | 跨端 + 打包 | 版本号与运行时替换不一致：同版本重打、arm64 旧 b9 覆盖安装都会“装完仍跑旧代码” | `pyproject.toml`、`desktop/src/download.go`、`desktop/portable/package.sh`、`desktop/src/build/windows/nsis/project.nsi`、`desktop/src/build/stamp_version.py`、`dashboard/src/components/CurrentVersionBadge` | 改用 `0.MM.DDNN` 单一版本源；`VERSION.txt` 增加 `build_id`；安装器检测旧版后弹框确认覆盖，选否则退出，并拒绝日期版本降级；内部包精确 pin，`PORTABLE_ZIP` 与 `VERSION` 交叉校验。见 ADR 009，规则 `.codebuddy/rules/版本号规则.mdc` | ✅ 2026-11-12 |
| R35 | 安装器 | 卸载默认保留用户数据，领导要求由用户选择是否删除 | `desktop/src/build/windows/nsis/project.nsi`、`plan/archive/v0.1c/008-uninstall-user-data-option.md` | 新增卸载选项页：默认不勾选；勾选后删除 `.octop` 数据根目录，不勾选只删除 `portable`；静默 `/S` 保留；删除前校验数据标记与危险路径；失败提示并返回 1。机器级换账号限制保留 | 🟡 待实机验收 |

## 3. 决策记录

> 决策的身份是 ADR 编号（索引见 `../adr/README.md`），`D1…D12` 是 2026-11-04 之前的历史编号，只保留在末列供查旧账，不再新增。D2 / D3 / D7 / D9 属单点取舍，改动即回退，未单列 ADR。本表只保留一句话结论，展开以 ADR 为准。

| # | 日期 | 决策 | 理由 | ADR |
|---|---|---|---|---|
| D1 | 2026-11-02 | 隐藏入口不等于删除功能：`/remote-desktop` 路由、页面、后端与权限一律保留，只注释导航项 | 与存储、云端协同等入口的既有处置一致；恢复只需取消注释；不触碰后端与权限 | [004](../adr/004-hidden-entry-points.md) |
| D2 | 2026-11-02 | 删除「自动」项；历史会话若手选过模型则继续沿用，仅新会话取默认模型 | 「自动」只是一层界面壳，后端在无显式模型时本就按 thread → 专家默认 → 偏好模型 → 兜底解析，且解析后仍执行多模态切换；保留会话记忆符合每个会话有独立模型的直觉 | — |
| D3 | 2026-11-02 | API Key 回填掩码而非留空；卡片用固定 6 点、表单按真实长度铺点；值含圆点即视为「未改动」，手滑改了几位则阻止保存 | 留空看不出已配置，易被当成 key 丢失；表单固定 6 点显得比真 key 短，等长更贴近真实形态；掩码若当作新 key 提交会写坏配置，提交前必须判定 | — |
| D4 | 2026-11-02 | 主动关心默认关闭，并用迁移把存量 `enabled` 一次性置 0 | 入口隐藏后用户再也关不掉；若保留开启状态，功能会在后台继续往会话里推消息，界面上却没有任何地方可以停。功能尚未交付客户，覆盖成本为零 | [004](../adr/004-hidden-entry-points.md) |
| D5 | 2026-11-02 | ~~画像移出记忆页后，「整理画像」「查看全部」不删除，改为深链~~ **已撤销**：画像入口留在记忆页 tab 内 | 原考虑是保留「看结论 → 核对源头」的回路；实施后独立页 + 账户菜单入口的跳转体验割裂（多一步、离开上下文），整批回退 | [004](../adr/004-hidden-entry-points.md) |
| D6 | 2026-11-02 | 记忆树隐藏 tab，但内容保留为带返回按钮的独立视图 | antd Tabs 的 `items` 同时决定头与内容，直接删 tab 会让画像里的「去记忆库」跳进空白页；拆出内容渲染是成本最低且可回退的做法 | [004](../adr/004-hidden-entry-points.md) |
| D7 | 2026-11-03 | 记忆流水线的「对话记忆」「待处理」取消跳转，入口只保留统计卡片 | 同屏两个同名入口指向不同页面（流水线跳对话记录、卡片跳原始素材），保留两个只会造成歧义；流水线回归纯展示 | — |
| D8 | 2026-11-03 | 技能包挂载改按「包目录能否表达为 backend 虚拟路径」判断，不再看 root 的字面值 | 只要包目录在 root_dir 之下就能挂（盘符根、家目录、`~/.octop` 都行），跨盘明确拒绝；工作区受限的后端不再假性通过（原实现能过校验，但运行时抛 `PermissionError`） | [005](../adr/005-skill-package-mounting.md) |
| D9 | 2026-11-03 | 技能包并入连接器页做第 4 个 tab，入口改名「技能·连接器」；隐藏导航入口但保留 `/skill-packages` 路由 | 技能包与连接器都服务「专家能力装配」，分列两个入口让用户在设置之间来回跳；页面路由保留可直输，回退只需取消两处导航注释 | — |
| D10 | 2026-11-03 | 聊天工具条只留高频入口：快捷指令靠 `/` 唤出、上传并入 `+` 菜单、润色入口隐藏但保留后端接口 | 三个按钮都能用一次键位或一次点开替代，常驻只增加视觉重量；判据是「入口是否有等价替代」，没有替代的功能只注释不删实现 | [004](../adr/004-hidden-entry-points.md) |
| D11 | 2026-11-03 | 侧边栏「对话」= 新建会话动作；归属沿用「最近使用的专家」，已在空白会话时不重复建 | 会话必须挂在专家下（各自 workspace），所以「点一下就聊」只能落在某个专家；最近使用即"你正在看的那个"，无需新设置项 | [006](../adr/006-chat-nav-is-new-session.md) |
| D12 | 2026-11-03 | 安全防护只暴露「工具审批」一个 tab，连整条 tab 栏一起去掉；其余 tab 用 `?tab=` 仍可直连 | 客户是普通用户，「命令防护 / 文件访问 / 敏感信息 / 技能扫描 / 审计日志」这些词他们判断不了；只藏导航不删实现，回退只需把 `tabBar` 传回并恢复 `TabBar` 导入 | [004](../adr/004-hidden-entry-points.md) |

## 4. 非显然结论

> 决策本身在 `../adr/004-hidden-entry-points.md`、`../adr/005-skill-package-mounting.md` 与 `../adr/006-chat-nav-is-new-session.md`；本节只留实现约束与查证过的事实。

### R5 · 隐藏用户入口的副作用

`/admin/users` 页面里还挂着角色管理、OIDC/LDAP 等六个登录方式 tab。入口隐藏后这些只能直输 URL 进入；将来接单点登录前，需要先把入口恢复或另做入口。

### R6 · 情绪日记只服务主动关心

`EpisodesList.tsx` 的注释与后端调用点都确认：episode 不参与对话召回，唯一消费者是 `infra/proactive`（scheduler 取最近 N 天、picker 挑 3 条、service 生成关心消息）。因此两个入口必须一起隐藏——只藏主动关心、留下情绪日记，等于留一个没有任何用途的列表。

### R6 · 改后端 `.py` 后在绿包里何时生效

两条独立的坑，都会让"文件已覆盖但行为没变"：

1. **模块是否在 `packages/modules.zip` 里**：启动路径导入到的模块会被收进 zip 且优先于磁盘，改了必须重新打包。本次的 `proactive_care_config` 与 `proactive/scheduler` 不在启动路径上（zip 列表零命中），覆盖磁盘即可。
2. **`packages/octop/**/__pycache__/*.pyc` 是 unchecked-hash 预编译**（`flags=1`）：Python 不校验源文件，覆盖 `.py` 后旧字节码仍生效。改完必须删掉对应 `__pycache__/*.pyc`。详见 `002-skill-package-windows.md`。

### R11 · 隐藏后完全不可达

`JournalList`（整理记录）与 `ConversationRecords`（对话记录）在代码里只被记忆页的 tab 引用，隐藏后没有任何入口可达，数据仍留在库里。恢复时取消 `TABS` 与 `switch` 两处注释即可；`MemoryTab` 类型保留这两个值，不影响编译。

### R14 · 把自带 `PageShell` 的页面塞进 tab

`SkillPackagesPage` 拆成 `SkillPackagesPanel`（内容本体）与薄壳（`PageShell` 提供标题、副标题与 `fill`）。嵌入 tab 时由连接器页提供外层 `PageShell`，高度要自己补：`PageShell.Tabbed` 的 `.tabbedBody` 是普通块级滚动容器，不是 flex 容器，只挂 `pageShellStyles.fillChild`（`flex:1`）撑不开；`Connectors/index.module.less` 的 `.fillTab` 补 `height:100%`，移动端回落 `auto`。同类页面（Channels、Memory）能直接用 `fillChild`，是因为它们的内容容器本身就是 `display:flex` 的 `PageShell` 内容区。

### R15 · 聊天工具条隐藏入口的恢复点

润色入口分散在四处，恢复要一起改：`ChatInputActionsRow` 里「新建对话」之后的按钮块与该组件的 `polishing` / `onPolish` 两个 prop；`ChatInput` 里的 `polishing` state、`handlePolish` 函数，以及 `agentChatApi` / `stripThinkingTags` 两个 import。这几段按本文档惯例以块注释留在源码里，取消注释即可。

快捷指令不是"注释待恢复"，而是**已删除**：按钮、弹层、专属样式（`.shortcutPickerPanel`、`.shortcutPickerIcon*`、`utils/slashShortcutStyles.ts`）都不在了，因为输入框里的 `/` 内联菜单是等价入口（判据见 `../adr/004-hidden-entry-points.md`）。要重新做成工具条按钮，属于按新需求实现，不是取消注释。`slashPickerGroups` / `slashMenuItems` 来自 `useSlashMentionInput`，同时服务内联菜单，恢复时不要动 hook 的返回值。

### R16 · `/chat` 不是"新建会话"

只 `navigate("/chat")` 不等于开新会话：Chat 挂载后 `useChatNavigation` 的初次导航会用 `pickPreferredSession` 把用户送回**上次的会话**（它优先选 `isActive` 的那条）。要真落到空白会话，必须带 `state: { newChat: true }`（`useChatNavigation` 会把它消费成一次性的 `preferEmptyChat`，并清掉 state）。侧边栏点「对话」时 Chat 未挂载就靠这个意图过去；已挂载则由 `new-chat` 命令自行处理。

### R17 · 去掉 tab 栏后仍走 `PageShell.Tabbed`

用 `tabBar={null}` 而不是换成普通 `PageShell`：`.tabbed` / `.tabbedBody` 提供的是「顶部钉住 + 主体内部滚动」，换壳要自己补滚动容器，风险大于收益。页头 `TabPanelHeader`（图标 + 「工具审批」标题）随 tab 栏一起隐藏，只留一行描述（`.panelIntro`）——标题与页面大标题重复，描述解释的是开关本身。

### R18 · 模型池「编辑」要跳过一次滚动

面板是页内内联的：打开时原逻辑先把它滚到视野顶部（`block:"start"`），编辑器再把表单滚到中间（`block:"center"`），两段 smooth 叠在一起会「先闪一下再滑」。带 `focusModelId` 时跳过前者，只留一次滚动。同一模型重复点击要能再次展开，靠 `focusNonce`（每次 +1）驱动 effect，而不是靠 `key` 重挂载——重挂载会把基础配置里的未保存改动一起丢掉。

### R19 · 在 effect 里写新对象会自激

`ProfilePanel` 拉取偏好后要把结果铺进草稿 state。第一版写成 `setDrafts(draftsFromPrefs(data))`——每次都是新对象，React 无法 bail out；只要 effect 依赖（这里是 `t`）在测试环境下每次 render 都换身份，就会「effect → setState → 重渲染 → 再触发 effect」无限循环（React 报 *Maximum update depth exceeded*，vitest 直接挂住）。改成按字段比较、内容相同就返回旧引用即可。教训：**effect 里的 setState 要能收敛**，需要返回结构体时先比内容再决定换不换引用。

### R21 · NSIS 做"多范围安装"的三个坑

1. **`Unicode true` 要求脚本是 UTF-8 带 BOM**。加了中文注释却没 BOM 时，`makensis` 报 `Bad text encoding: project.nsi:N`，指向的行号就是第一条含中文的行——不要误判成语法错误。
2. **`MUI_UNGETLANGUAGE` 不能放全局**。它内部有 `ReadRegStr`，只能在函数里展开，否则 `command ReadRegStr not valid outside Section or Function`；正确位置是 `un.onInit` 第一行。
3. **`ExecShell "runas"` 是异步的**。父进程调用后必须立刻 `Quit`，否则会出现两个安装器窗口同时推进；代价是静默安装时父进程先以 0 退出，真正的安装在提权子进程里继续——批量部署若用退出码判断成败，要以管理员身份直接运行。

另外两条实现事实：卸载器与安装器同源编译，`RequestExecutionLevel user` 对它同样生效，所以机器级卸载必须自己提权（否则删不掉 `Program Files`）；卸载器的范围只能靠注册表判断（`InstallScope` 值优先，旧版本没这个值时按"键在 HKLM"推断）。

