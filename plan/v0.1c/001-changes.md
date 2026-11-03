# 001 · 本期改动台账（v0.1c）

> 定位：v0.1c 期间所有改动的总台账。零散条目追加到 §2；成体系的需求单列专题文档，在 §0 登记。

## 0. 文档索引

| 文档 | 范围 |
|---|---|
| `001-changes.md`（本文件） | 本期零散改动台账 |

## 1. 使用规则

| 项 | 规则 |
|---|---|
| 需求编号 | `R1, R2…` 按到达顺序，一条一行，不合并语义 |
| 决策编号 | `D1, D2…` 跨需求连续；被推翻的标注「修订 + 日期 + 原因」，不删原文 |
| 升格标准 | 满足任一即单列专题：跨端（前端 + 后端 / 壳 / 打包 ≥ 2 项）、需要数据模型或接口契约、预计 > 5 个文件或 > 1 个工作日 |
| 范围列 | 前端 / 后端 / 壳 / 打包 / 跨端 |
| 非显然结论 | 只写「下次会踩同一个坑」的内容：根因、查证过的结论、副作用；纯删减与改文案不写，验证通过数不进文档 |
| 拆分时机 | §2 超过 80 行或单模块超过 30 条才拆，按用户可见功能面拆，不按前端 / 后端 |

## 2. 改动清单

| # | 范围 | 需求或问题 | 触及模块 | 处置 | 状态 |
|---|---|---|---|---|---|
| R1 | 前端 | 主界面侧边栏「远程桌面」入口不再对用户可见 | `layouts/sidebarNav.tsx`、`layouts/sidebarNav.test.ts` | 注释 control 分组条目，路由与页面保留；同步「故意隐藏项」守卫测试 | ✅ 2026-11-02 |
| R2 | 前端 | 聊天模型选择器去掉「自动」，默认直接使用偏好模型（星标） | `pages/Chat/components/ChatInputActionsRow.tsx`、`pages/Chat/hooks/useChatComposerResources.ts`、`locales/{zh,en}.json` | 删除自动项；初值改为 会话覆盖 → 会话记录 → 偏好模型 → 首个可用模型；窗口 focus 时刷新偏好 | ✅ 2026-11-02 |
| R3 | 前端 | 模型配置表单打开时不显示已存 API Key | `pages/Settings/Models/components/modals/ProviderConfigModal.tsx`、`components/cards/ProviderCard.tsx`、`apiKeyMask.ts`、`locales/{zh,en}.json` | 表单回填掩码；眼睛切换完整值；保存与测试连接把掩码视为未改动 | ✅ 2026-11-02 |
| R4 | 前端 | 模型配置的「备注」字段无实际用途，界面臃肿 | `components/modals/ProviderConfigModal.tsx`、`components/forms/ProviderFormPanel.tsx`、`components/cards/ProviderCard.tsx`、`locales/{zh,en}.json` | 移除编辑 / 新建的备注输入与卡片展示；后端 `note` 字段与历史数据保留 | ✅ 2026-11-02 |
| R5 | 前端 | 单账号部署下「用户」管理入口无使用场景 | `layouts/sidebarNav.tsx`、`layouts/settingsNav.ts`、`sidebarNav.test.ts`、`settingsNav.test.ts` | 注释主侧边栏与设置中心两处入口；`/admin/users` 路由与页面保留 | ✅ 2026-11-02 |
| R6 | 前端 + 后端 | 记忆的「情绪日记」「主动关心」两个入口冗余，且主动关心默认开启 | `pages/Agent/Memory/MemoryPanel.tsx`、`infra/db/repos/proactive_care_config.py`、`infra/proactive/scheduler.py`、`db/migrations/021_disable_proactive_care.*`、`tests/unit/proactive/test_scheduler.py` | 隐藏两个 tab；默认值改为关闭、仅显式 `enabled=1` 才调度；迁移把存量置 0 | ✅ 2026-11-02 |
| R7 | 前端 | 记忆页「用户画像」tab 冗余，入口移到账户菜单 | `pages/Agent/Memory/MemoryPanel.tsx`、`pages/Agent/Memory/index.tsx`、`pages/Agent/Memory/ProfileOverview.tsx`、`pages/Agent/Profile/index.tsx`、`routes/index.tsx`、`components/AvatarDropdown.tsx`、`locales/{zh,en}.json` | 新建 `/profile` 独立页 + 记忆页 `?tab=` / `?entity=` 深链 | ⛔ 2026-11-02 已实施后回退 |
| R8 | 前端 | 记忆树 tab 与用户画像入口重复，页面顶部 tab 过多 | `pages/Agent/Memory/MemoryPanel.tsx`、`locales/{zh,en}.json` | 隐藏 tab；记忆树改为独立视图，只从画像「去记忆库」进入，顶部给「返回用户画像」 | ✅ 2026-11-02 |
| R9 | 前端 | 概览页四个统计卡片不可点，看不出数据去哪查 | `pages/Agent/Memory/Overview.tsx`、`pages/Agent/Memory/Overview.module.less`、`pages/Agent/Memory/MemoryPanel.tsx`、`locales/{zh,en}.json` | 卡片可点：长期记忆→列表视图、关键主题→主题视图、对话记忆→原始素材、待处理→记忆沉淀；记忆树记录来源页，返回按钮随之变化 | ✅ 2026-11-02 |
| R10 | 前端 | 记忆流水线与统计卡片是两个同名入口，目标页还不同；记忆沉淀 tab 与「待处理」卡片重复 | `pages/Agent/Memory/Overview.tsx`、`pages/Agent/Memory/Overview.module.less`、`pages/Agent/Memory/MemoryPanel.tsx` | 流水线取消跳转回归纯展示；卡片悬停改为位移 + 品牌阴影；记忆沉淀 tab 隐藏，改由待处理卡片进入 | ✅ 2026-11-03 |
| R11 | 前端 | 记忆页「整理记录」「对话记录」两个 tab 没有使用场景 | `pages/Agent/Memory/MemoryPanel.tsx` | 注释两个 tab、内容分支与组件导入；顶部只剩 概览 / 用户画像 / 设置 | ✅ 2026-11-03 |

## 3. 决策记录

| # | 日期 | 决策 | 理由 |
|---|---|---|---|
| D1 | 2026-11-02 | 隐藏入口不等于删除功能：`/remote-desktop` 路由、页面、后端与权限一律保留，只注释导航项 | 与存储、云端协同等入口的既有处置一致；恢复只需取消注释；不触碰后端与权限 |
| D2 | 2026-11-02 | 删除「自动」项；历史会话若手选过模型则继续沿用，仅新会话取默认模型 | 「自动」只是一层界面壳，后端在无显式模型时本就按 thread → 专家默认 → 偏好模型 → 兜底解析，且解析后仍执行多模态切换；保留会话记忆符合每个会话有独立模型的直觉 |
| D3 | 2026-11-02 | API Key 回填掩码而非留空；值含圆点即视为「未改动」，手滑改了几位则阻止保存 | 留空看不出已配置，易被当成 key 丢失；掩码若当作新 key 提交会写坏配置，提交前必须判定 |
| D4 | 2026-11-02 | 主动关心默认关闭，并用迁移把存量 `enabled` 一次性置 0 | 入口隐藏后用户再也关不掉；若保留开启状态，功能会在后台继续往会话里推消息，界面上却没有任何地方可以停。功能尚未交付客户，覆盖成本为零 |
| D5 | 2026-11-02 | ~~画像移出记忆页后，「整理画像」「查看全部」不删除，改为深链~~ **已撤销**：画像入口留在记忆页 tab 内 | 原考虑是保留「看结论 → 核对源头」的回路；实施后独立页 + 账户菜单入口的跳转体验割裂（多一步、离开上下文），整批回退 |
| D6 | 2026-11-02 | 记忆树隐藏 tab，但内容保留为带返回按钮的独立视图 | antd Tabs 的 `items` 同时决定头与内容，直接删 tab 会让画像里的「去记忆库」跳进空白页；拆出内容渲染是成本最低且可回退的做法 |
| D7 | 2026-11-03 | 记忆流水线的「对话记忆」「待处理」取消跳转，入口只保留统计卡片 | 同屏两个同名入口指向不同页面（流水线跳对话记录、卡片跳原始素材），保留两个只会造成歧义；流水线回归纯展示 |

## 4. 非显然结论

### R2 · 删掉「自动」不影响多模态切换

后端 `gateway/process/processor.py:537-566` 先按 thread → 专家默认 → 偏好模型 → 兜底解析出模型，再统一调用 `resolve_model_for_multimodal_turn`。显式指定模型不会丢掉「发图片自动切兼容模型」，所以前端可以放心删掉自动项。

### R3 · 两种掩码与「未改动」判定

卡片用固定 6 点（不暴露 key 长度），表单用等长铺点（视觉接近真实 key），两者共用 `apiKeyMask.ts`。判定规则：值含圆点即视为未改动；含圆点但不等于掩码（手滑改了几位）时阻止保存，否则会把 `sk-a••••••454a` 这样的串写成新 key。

### R5 · 隐藏用户入口的副作用

`/admin/users` 页面里还挂着角色管理、OIDC/LDAP 等六个登录方式 tab。入口隐藏后这些只能直输 URL 进入；将来接单点登录前，需要先把入口恢复或另做入口。

### R6 · 情绪日记只服务主动关心

`EpisodesList.tsx` 的注释与后端调用点都确认：episode 不参与对话召回，唯一消费者是 `infra/proactive`（scheduler 取最近 N 天、picker 挑 3 条、service 生成关心消息）。因此两个入口必须一起隐藏——只藏主动关心、留下情绪日记，等于留一个没有任何用途的列表。

另一个坑：改后端 `.py` 后能否只同步磁盘，取决于模块是否在 `packages/modules.zip` 里——启动路径导入到的模块会被收进 zip 且优先于磁盘。本次改的 `proactive_care_config` 与 `proactive/scheduler` 都不在启动路径上（已查 zip 列表，零命中），直接覆盖磁盘即可生效；改启动链路相关的模块则必须重新打包。

### R7 · 画像独立成页没有通过（已回退）

试过的形态：`/profile` 独立路由 + 账户菜单入口 + 记忆页读 `?tab=` / `?entity=` 承接「整理画像」「查看全部」。链路本身能跑通（`tsc` 与构建均通过），但入口离开记忆上下文后体验割裂，整批撤回，画像继续留作记忆页的一个 tab。

可复用的结论：记忆页 tab 是组件内 state，跨页指定只能靠 URL 参数 + `initialTab` / `initialEntityId` 一类初值入参，且只在首次挂载生效。将来再考虑迁移入口时，先判断入口位置与使用上下文是否值得拆开。

### R8 · 隐藏 tab 必须同时拆出内容渲染（补充：R9 之后有两个入口）

antd `Tabs` 的 `items` 同时决定 tab 头和面板内容，没有「隐藏头、保留内容」的开关。所以不能只把 `library` 从 `TABS` 里注释掉——画像里的「去记忆库」会 `setActiveTab("library")` 跳进一个不存在的面板。

做法：内容单独用 `libraryContent` 渲染，`activeTab === "library"` 时不走 `Tabs`，直接出独立视图并配一个返回按钮（R9 之后入口有两个，按钮文案随来源变化：画像 → 「返回用户画像」，概览 → 「返回概览」）。将来若要恢复 tab，取消 `TABS` 与 `MemoryTab` 类型的注释，把 `libraryContent` 接回 `items` 即可。

R10 之后同一套机制也承接了「记忆沉淀」：`hiddenViewContent` 按 `activeTab` 在记忆树与候选列表之间切换，`returnTab` 记录来源页。两处共用一份返回按钮，新增隐藏视图时只需在 `hiddenViewContent` 里加一个分支。`pendingCount` 目前没有 badge 宿主（candidates tab 已隐藏），保留请求与状态，恢复 tab 时直接可用。

### R11 · 隐藏后完全不可达

`JournalList`（整理记录）与 `ConversationRecords`（对话记录）在代码里只被记忆页的 tab 引用，隐藏后没有任何入口可达，数据仍留在库里。恢复时取消 `TABS` 与 `switch` 两处注释即可；`MemoryTab` 类型保留这两个值，不影响编译。
