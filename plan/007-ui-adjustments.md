# 007 · UI 调整

> 状态：需求与决策已定稿，待方案确认后进入实施（2026-10-19）
>
> 本文件按 006 惯例组织：需求分诊 → 技术方案 → 步骤执行表 → 问题与改动记录。
> 所有与本次 UI 调整相关的原始反馈、决策与实施记录，一律记在此文件。

## 1. 需求原文与分诊

### 1.1 领导反馈（用户转述，2026-10-19）

| # | 反馈 | 截图位置 |
|---|---|---|
| R1 | 模型设置页「预置提供商」的**卡片形式太占地方**，优化为**下拉列表**（用户要求：下拉也要美观） | `Settings > 模型`：19 张卡片网格 |
| R2 | **不要默认模型**——"模型更迭速度快，默认模型跟不上速度" | `配置 Xiaomi MiMo` 抽屉：「默认模型」下拉 |
| R3 | 「**测试连接**」与「**获取模型列表**」**合二为一**：表面测试连接，实则同时拉取模型列表 | 同抽屉「兼容性」区两个按钮 |

### 1.2 分诊

- R1：期望调整（UI 重构，无后端行为变化）
- R2：期望调整（纯前端删字段——后端 providers 表本无 `default_model` 列，见 1.3）
- R3：期望调整（交互合并，两个 API 串行协调）

### 1.3 现状关键事实（2026-10-19 探索）

1. **卡片网格两套独立实现**：主界面 `Settings/Models/index.tsx:338-365`（复用 `PresetGroupCard`/`PresetProviderCard`/`ProviderCard`/`LocalServiceCard`）；Setup 向导 `Setup/steps/ModelStep.tsx:793-877` 自写 DOM，不复用。
2. **页面已有「自定义提供商」区域**（`index.tsx:367-413`）：`+ 添加自定义提供商` → `CustomProviderModal`（**Drawer**，365 行，含类型/Base URL/API Key/备注/模型列表管理/测试与拉列表）；已配置项用 `ProviderCard` 网格展示。
3. **「默认模型」是前端假字段**：`ProviderConfigModal.tsx:1041-1079`，antd Form 字段 `model`，提交时被 `ProviderPatchBody`（`providers.py:64-72`）忽略、不落库；**唯一用途是测试连接时选模型**（`form.model || 第一个 enabled 模型 || models[0]`）。真正的"当前模型"是 settings 表 `active_model`（`PUT /api/providers/active-model`）。
4. **相关 API**：`POST /api/admin/providers/test-draft`（未保存配置）、`POST /api/admin/providers/{id}/test`（body `model_id?`）、`POST /api/admin/providers/fetch-models`（仅 `kind=="openai"`，返回 `{ok, models:[{id,name}]}`）；响应统一 `{ok, latency_ms?, error?}`。
5. 抽屉三处：`ProviderConfigModal`（编辑已配置）、`PresetProviderModal`（新建预置）、`CustomProviderModal`（新建自定义）；后两者功能重叠。

### 1.4 决策记录（grilling 结论）

| # | 决策点 | 结论 |
|---|---|---|
| D1 | 预置列表形态 | **下拉选择器**：展开面板内为**小卡片网格，只显示 logo + 名称**（不再显示站点数/模型数/base_url/配置按钮等卡片详情） |
| D2 | 点击预置卡片后 | **不使用弹窗**（领导要求）：详情配置在**页面下方内联展开**（位置在「自定义提供商」区域），预置信息已预填 |
| D3 | 改造范围 | **只改 `Settings > 模型` 页**；Setup 向导模型步保留卡片，后续再统一 |
| D4 | 多站点品牌 | 品牌一张小卡（带"N 个站点"小字）→ 点击先走现有 `VariantPickerDrawer` 选站点 → 再内联展开详情 |
| D5 | 已配置的预置 | 小卡片显示**已配置角标**（绿点）；点击编辑。**2026-10-19 修订**：编辑统一为**页面内联面板**（`ProviderConfigModal inline`），不再用抽屉——与新建体验一致（原「编辑抽屉」决策作废，用户实测后要求统一） |
| D6 | 合并按钮行为 | 点一下：「测试连接」→ 先测连通（快失败）→ 成功再拉模型列表 → 一条汇总提示「连接成功 · 延迟 Xms · 新增 N 个模型」；失败只报错不拉列表 |
| D7 | 新模型状态 | **2026-10-19 修订**：拉取到的新模型**默认全部关闭（未启用）**，由用户自行勾选要用的模型；保存时若存在启用模型则设为当前模型（全关闭则不设）。原「默认启用」决策作废 |
| D7b | 预置预填范围 | **2026-10-19 修订**：预置提供商点击后**不预填任何模型**（"管理模型"为空列表），只预填名称/类型/Base URL；模型由「测试连接」从官网自动拉取 |
| D8 | 默认模型字段 | `ProviderConfigModal` 与新建表单中**全部删除**；测试连接改用**第一个启用模型**（无启用则 `models[0]`，无模型则跳过模型参数） |

## 2. 技术方案

### 2.1 页面新结构（Settings > 模型）

```
ActiveModelPool（当前模型池）                    ← 不变
──────────── Divider ────────────
预置提供商  [ 选择一个提供商 ▾ ]                 ← R1：下拉替代 19 卡网格
           ↓ 展开面板：小卡片网格（logo+名称）
             · 多站点品牌：一张卡 + "N 个站点"小字
             · 已配置：右上角绿点/已配置角标
──────────── Divider ────────────
自定义提供商 [+ 添加自定义提供商]                ← 已配置项 Keep 现有 ProviderCard 网格
  ┌──────────────────────────────────────┐
  │ 配置 Xiaomi MiMo          [取消][保存] │   ← D2：内联详情页（预置点击后在此展开）
  │  类型 / Base URL / API Key / 备注      │      预填预置内容，用户只填 Key
  │  兼容性：[⟳ 测试连接]  ← 合并按钮      │      ← D6
  │  管理模型：[搜索][模型行 启用/编辑/删除] │      ← 新模型默认启用（D7）
  └──────────────────────────────────────┘
```

点击预置（未配置）→ 在「自定义提供商」区域顶部展开该面板；再次点击其他预置 → 切换预填内容（带未保存提醒）。

### 2.2 组件改动清单

| 文件 | 动作 | 说明 |
|---|---|---|
| `components/preset/PresetProviderSelect.tsx`（新） | 新增 | 下拉选择器（antd Select/Dropdown 自定义面板）+ 小卡片网格 + 已配置角标 + 点击分发（单站点/多站点/已配置三路） |
| `components/preset/PresetMiniCard.tsx`（新） | 新增 | 小卡片：logo + 名称 + 可选角标与"N 个站点" |
| `components/forms/ProviderFormPanel.tsx`（新） | 新增 | **内联详情表单**：从 `CustomProviderModal` 抽出表单主体（类型/Base URL/API Key/备注/模型列表管理/合并按钮/保存取消）；受控 `initialValues` + `onSubmit` + `onCancel` |
| `pages/Settings/Models/index.tsx` | 改造 | 预置区换成 `PresetProviderSelect`；删除 `renderCloudPresetGrid`/`renderPresetGrid`/`renderPresetCards` 及 `Tabs`（云端/本地 tab 并入下拉面板分区）；新增内联面板 state 与接线；`+ 添加自定义提供商` 也改为展开同一面板（去掉 Drawer） |
| `components/modals/CustomProviderModal.tsx` | 删除（或改薄壳） | 功能并入 `ProviderFormPanel`；删除前确认无其他引用 |
| `components/modals/PresetProviderModal.tsx` | 删除 | 同上；站点选择保留 `VariantPickerDrawer` |
| `components/modals/ProviderConfigModal.tsx` | 改造 | ① 删除「默认模型」Form.Item 与 `model` 回填（:1041-1079、:656-678）② `handleTest` 改「第一个启用模型」③ `handleTest`+`handleFetchModels` 合并为 `handleTestAndFetch`④ 新增模型默认 `enabled:true` |
| `components/modals/*` 与 `api/providerApi.ts` | 微调 | 合并后的调用封装可复用现有 `testProviderDraft`/`fetchProviderModels` |
| i18n `zh.json`/`en.json` | 新增/调整 | 下拉占位、已配置角标、站点数、合并按钮提示、详情页标题等；删除废弃 key（谨慎：`presets` 其他页可能复用） |
| 样式 `index.module.css` 等 | 新增 | 下拉面板、小卡片、内联面板样式（与现有视觉体系一致） |

### 2.3 合并按钮实现（统一逻辑，两处复用）

```ts
async function handleTestAndFetch() {
  // 1) 组装 draft：kind/base_url/api_key + model_id = 第一个 enabled 模型（无则跳过）
  // 2) 未保存 → test-draft；已保存 → {id}/test
  // 3) 失败：message.error(error)；return
  // 4) 成功且 kind==="openai" → fetch-models → 缺失项 append（enabled:true）
  // 5) 汇总：连接成功 · 延迟 Xms · 新增 N 个模型（N=0 则省略后半句）
}
```

保存后设当前模型：`保存成功 → 若存在新启用模型 → PUT /providers/active-model {provider_name, model: 第一个启用模型}`（仅当当前 active 为空或该 provider 为本次新建时）。

### 2.4 不做的事（边界）

- 不动 Setup 向导（D3）
- 不动后端 API / 表结构（`default_model` 本就无）
- 不动聊天选模型链路（`active_model` 语义不变）
- 不重构 `ProviderCard`（已配置列表继续用卡片）

### 2.5 工作量评估

| 块 | 量级 |
|---|---|
| 内联详情页（弹窗→页面） | **中**：抽取 `ProviderFormPanel` + 页面状态接线 + 删除两个 Drawer（约 365+400 行代码重组，无后端） |
| 预置下拉 + 小卡片 | 小-中：新组件 2 个 + 样式 |
| 删默认模型 + 合并按钮 | 小：单文件内两处逻辑收束 |
| i18n + 自测 | 小 |
| **合计** | 后端 0；前端约 **1~1.5 天**（含 tsc/手工自测），打包验证另计 |

## 3. 步骤执行表

| 编号 | 事项 | 实施要点 | 验证口径 | 状态 |
|---|---|---|---|---|
| S1 | 抽取 `ProviderFormPanel` + `PresetMiniCard` | 表单主体从 `CustomProviderModal` 抽出（受控 initialValues/onSubmit/onCancel）；小卡片组件 | `npx tsc -b` 绿；Render 冒烟（预填值正确） | ✅ 2026-10-19（tsc CLEAN；见 4.1） |
| S2 | 预置下拉选择器 | `PresetProviderSelect`（分区分组：云端/本地；多站点"N 个站点"；已配置角标；站点选择联动 `VariantPickerDrawer`） | 点击三路分发正确：单站点→展开/多站点→选站点→展开/已配置→编辑抽屉 | ✅ 2026-10-19（轻量 TDD：5 测试红→绿；tsc CLEAN；见 4.2） |
| S3 | 页面接线 | `index.tsx`：替换预置区、内联面板展开逻辑、`+ 添加`复用面板、清理旧网格代码 | 页面无旧卡片残留；未保存切换有提醒 | ✅ 2026-10-19（tsc CLEAN + 构建同步用户绿包，待用户目验；见 4.3） |
| S4 | 删默认模型 + 合并按钮 | `ProviderConfigModal` 与 panel 同步：删字段、`handleTestAndFetch`、新模型默认启用 | 测试连接一次点击产出 汇总提示；无 model 字段回显 | ✅ 2026-10-19（TDD 7 测试 + 回归 12/12 绿；tsc CLEAN；产物已同步绿包 10:40:32；见 4.4） |
| S5 | i18n + 样式 | 新文案 zh/en；面板与下拉样式对齐设计体系 | 中英文切换无 missing key | ✅ 2026-10-19（5 key 补齐 zh/en，校验 PASS；fallback 清理；产物同步 11:16:02） |
| S6 | 验证 + 打包 | `npx tsc -b`；相关 vitest；本机壳内目验；绿包 zip（7z）→ wails3 → NSIS | 用户验收通过 + 安装包落 `bin/new` 且 zip 结构校验过 | ✅ 2026-10-19（用户全部验收通过；打包 12:03:50，见 4.7） |
| S7 | 本地与在线形态统一 | 本地 Tab 改小卡片下拉 + 内联编辑面板 + 紧凑服务开关行（新增 `LocalServiceToggle`/`LocalPresetTab`） | 本地：点卡片自动建 provider → 内联面板；开关行启停；面板内 Ollama/ONNX 专属区保留 | ✅ 2026-10-19（tsc CLEAN；产物同步 11:26:24；见 4.5） |
| S8 | 对话界面模型选择 + 语音/模型入口互换 | 模型选择移到输入框右下角（复用现有 modelMenu），语音移入「+」菜单；本地面板 footer 间距修复 | 底部模型按钮打开面板（搜索/分组/reasoning/管理模型）；「+」菜单含语音项；测试 13/13 | ✅ 2026-10-19（tsc CLEAN；测试 13/13；产物同步 11:55:34；见 4.6） |

## 4. 问题与改动记录（随做随记）

### 2026-10-19 · S1 组件抽取完成

**新增**：
- `components/forms/ProviderFormPanel.tsx`：内联表单面板（承接 `CustomProviderModal` 全部逻辑：name/kind/base_url/api_key/note/stream_usage + models 列表管理 + 测试连接/获取模型列表 + 保存）。受控入参 `initialValues`/`initialModels`/`title`/`apiPrefix`/`setActiveOnSave`。**父级切换预置时用 `key` 强制重挂载**（S3 接线）。
- `components/preset/PresetMiniCard.tsx`：下拉用小卡片（logo 28px + 名称 + 可选「N 个站点」+ 已配置绿点角标），复用 `models.sitesCount` 文案与 `getProviderLogo`。

**改造**：
- `components/modals/CustomProviderModal.tsx`：365 行 → 48 行薄壳，Drawer 内渲染 `ProviderFormPanel`（调用方 props 不变，index.tsx 零改动）。
- `index.module.less`：+81 行（`.miniCard*` 系列、`.formPanel*` 系列）。

**行为差异（可接受，S4/S5 收口）**：Drawer 底部按钮由固定 footer 的「创建」变为面板底部的「保存」（`common.save`）；语义一致。

**验证**：`npx tsc -b` CLEAN（首轮 1 个 `string | undefined` 类型错，已修）。

### 2026-10-19 · S2 预置下拉选择器（轻量 TDD）

**新增**：`components/preset/PresetProviderSelect.tsx`——antd `Popover`（受控 open）+ 触发器按钮；面板内小卡片网格（4 列，featured 区 + 「更多提供商」分区，复用 `partitionCloudPresets`）；点击三路分发（多站点品牌 → `VariantPickerDrawer` 选站点 → `onSelectPreset(variant)`；未配置单站点 → `onSelectPreset(preset)`；已配置 → `onEditConfigured(provider)`）。

**改造**：
- `cards/PresetGroupCard.tsx`：导出 `VariantPickerDrawer`（原私有，复用需要，无行为变化）
- `preset/PresetMiniCard.tsx`：已配置绿点加 `data-testid="preset-configured-dot"`
- less：`.presetPanel` / `.presetPanelGrid` / `.presetPanelSection`

**TDD**：`PresetProviderSelect.test.tsx` 5 用例（触发器渲染 / 面板展开列出预设 / 未配置点击分发 / 已配置角标+编辑分发 / 多站点→站点抽屉→选站点分发）先红（模块不存在）后绿 5/5（356ms）。注：多站点分组依赖 `groupPresets` 的 ≥2 站点规则，测试用 2 个 kimi 变体构造。

**i18n 占位**：`models.presetSelectPlaceholder`、`models.moreProvidersTitle` 暂以 `t(key, fallback)` 形式引用，S5 补 zh/en 条目。

**验证**：`npx tsc -b` CLEAN。

### 2026-10-19 · S3 页面接线

**`pages/Settings/Models/index.tsx` 改动**：
- 删除 19 卡网格渲染链（`renderCloudPresetGrid`、`showMoreProviders` 折叠、`cloudFeatured/cloudMore/moreProvidersCount` 分区缓存）
- 预置区 = 「预置提供商」标题 + `PresetProviderSelect`（云端）+ 本地预设网格（保留 `renderPresetGrid(localPresets…)`，仅 2 张卡不占空间）
- **已配置的预置 provider 保留完整 `ProviderCard` 网格**（启用开关/测试/编辑/删除入口不丢；未配置的才收起进下拉）
- 「+ 添加自定义提供商」→ 内联 `ProviderFormPanel`（`mode:"custom"`，空白表单）；原 `CustomProviderModal` 引用移除
- 预置点击 → 内联 `ProviderFormPanel`（`mode:"preset"`，预填 name/kind/base_url + `presetInitialModels`；新模型默认 `enabled:true`；`setActiveOnSave` 启用 D7）；`key=preset.id` 切换预置时强制重挂载
- 已配置预置点击 → `ProviderConfigModal`（`editProvider` state）
- 新增 `presetInitialModels()` 转换（`ProviderPresetModel` → `ProviderModel`）

**验证**：`npx tsc -b` CLEAN；`npm run build` 产物已 `robocopy /MIR` 同步至用户绿包（10:15:11，174 个 js 资产），待用户重启壳目验第一波。

**已知待收口**：内联面板切换预置时未加"未保存提醒"（S6 验收时评估是否必要）；i18n 新 key 仍为 fallback 形式（S5 统一）。

### 2026-10-19 · S3 修正（用户首轮目验反馈，D9/D10）

**D9 · 恢复云端/本地分区**：S3 首版把本地（Ollama/ONNX）与云端混在一处、丢了原有「云端 / 本地」Tabs。修正：
- 恢复 `Tabs`（`models.presetCloud` / `models.presetLocal`）
- 云端 Tab：`PresetProviderSelect` 下拉 + 已配置云预置的 `ProviderCard` 网格（`configuredCloudRows`，`isLocalProviderRow` 排除本地）
- 本地 Tab：新增 `LocalPresetSelect`——antd `Select` 下拉（Ollama (Local) / ONNX (Local)，已配置项带「· 已配置」后缀），选中后渲染原有 `LocalServiceCard`（服务开关、模型列表、设置抽屉全部保留）
- 删除不再使用的 `renderPresetCards` / `renderPresetGrid` / `PresetGroupCard` / `PresetProviderCard` 引用（组件文件保留，供其他页复用）
- 新增 `.localCardSlot` 样式

**D10 · 下拉面板高度与方向（用户反馈「上拉框、看不全、是否有滚动条」）**：首版无 max-height、无滚动，且 antd 自动翻转在下方空间不足时向上弹出。修正：
- `.presetPanel` 加 `max-height: 420px; overflow-y: auto`（8px 细滚动条 + `overscroll-behavior: contain`）——**此前确实没有滚动条**
- Popover `autoAdjustOverflow={false}` 强制向下展开；`getPopupContainer` 锚定父容器使其随页面滚动
- 弹层 `overlayStyle maxWidth: 720` 保留

**验证**：`tsc` CLEAN；`PresetProviderSelect` 测试 5/5 回归通过；构建产物已同步绿包（10:27:53），待用户二次目验。

### 2026-10-19 · S4 删默认模型 + 合并「测试连接」（TDD）

**新增可测契约**：`pages/Settings/Models/providerConnection.ts`——`checkConnectionAndMaybeFetchModels(input)`：
- 有 `test`：先测连通（快失败，失败不拉列表）；成功且 `kind==="openai"` → 拉列表；拉列表失败**不改变连接成功结论**（返回 `fetchError`）
- 无 `test`（新建时模型列表为空）：拉列表即连通性检查，其失败视为连接失败
- 非 openai（anthropic/bedrock）：只测连通，不拉列表
- 异常一律转 `{ok:false,error}`

**测试**：`providerConnection.test.ts` 7 用例（失败短路 / 成功拉列表 / 非 openai 跳过 / 列表失败不翻案 / 抛错归失败 / 无模型直拉 / 无模型+拉列表失败=连接失败），先红后绿 7/7；与 `PresetProviderSelect` 回归合计 12/12。

**`ProviderFormPanel`（内联新建/预置）**：删除独立的「获取模型列表」按钮（表单内 + 底部两处），只留「测试连接」走合并逻辑；拉取到的新模型 **`enabled:true`**（D7）；汇总提示三态：`连接成功{{latency}}，新增 N 个模型` / `连接成功{{latency}}，但获取模型列表失败：{{error}}` / 纯连接成功。`fetchingModels` state 与 `Download` 图标清理。

**`ProviderConfigModal`（编辑已配置抽屉）**：删除「默认模型」Form.Item 与 `model` 表单字段、打开时回填、提交时的 `payload.model`、`enableModelAfterDownload` 里的 `form.getFieldValue("model")`（PATCH 只带 models）；`handleTest` 改为合并逻辑（保留 ONNX 只测不通用的分支、draft/已存两路测试）；删除 `handleFetchModels`（101 行）与「获取模型列表」按钮；新模型默认启用；`Select`/`fetchingModels` 清理。

**决策记录（D11）**：`ProviderTestDraftBody.model_id` 后端必填 → 新建时若无模型，合并按钮跳过 test、直接拉列表（拉列表本身验证连通），避免"必须先有模型才能测"的死锁。

**验证**：`tsc` CLEAN；构建产物同步用户绿包（10:40:32），待用户实测（建议用已配置的 MiMo 编辑抽屉验证真实链路，无需提供新 key）。

### 2026-10-19 · S4 修正（用户实测反馈，D7 修订 / D7b 新增）

**用户反馈**：删除已配置的 MiMo 后模拟"新配置提供商"，发现预置点击后「管理模型」仍带着预置的 4 个模型且默认启用——领导说的"不要默认模型"指的就是**管理模型下的预置模型列表**。

**修正**：
1. `index.tsx`：删除 `presetInitialModels()`，预置点击**不再传 `initialModels`**（管理模型为空）——只预填 name/kind/base_url；模型等「测试连接」拉取
2. `ProviderFormPanel` / `ProviderConfigModal`：拉取合并的模型 **`enabled:false`**（推翻原 D7"默认启用"）
3. 汇总提示改为「连接成功 · 延迟 Xms · 新增 N 个模型（默认未启用）」
4. `setActiveOnSave` 语义自然兜底：全未启用时 `find(enabled!==false)` 为空 → 不写 active_model

**验证**：`tsc` CLEAN；构建产物同步绿包（10:48:18）。

**待用户确认**：Base URL 仍保留预填（免用户查官网地址）；若领导要求 Base URL 也留空手填，再调整。

### 2026-10-19 · 007 双轴 code-review 与修复（提交 8144d9f6 回溯评审）

**评审基点**：`45265826` → `8144d9f6`（20 文件 +2206/−849，diff `.artifacts/review-007.diff`）。Spec 源：本文档；Standards 源：AGENTS.md / CONTRIBUTING.md / CONTEXT.md + Fowler 坏味道基线（Matt Pocock 技能，双 sub-agent 并行）。

**Spec 轴发现与修复**：
| # | 发现 | 处置 |
|---|---|---|
| 1 | **R3 汇总计数恒为 0**（`addedCount` 在 `setModels` updater 内累加，读取时 React 尚未执行 updater） | ✅ 改为在 updater 外对当前 `models` 求差集 |
| 2 | 多站点品牌全部已配置时抽屉条目全 disabled，无编辑出口 | ✅ 抽独立 `preset/VariantPickerDrawer.tsx`，已配置项可点击 → `onEditConfigured` |
| 3 | 非 openai 且无模型时返回英文 `no model to probe` | ✅ 改 `NO_MODEL_TO_PROBE` 哨兵常量，调用方映射 `models.testDraftNeedModel`；补 1 条测试 |
| 4 | 「新增 0 个模型」应省略计数 | ✅ 新 key `models.testAndFetchNoNew`（内联面板与编辑抽屉都改用） |
| 5 | 切换预置/自定义/编辑时的未保存提醒未做（2.1） | ✅ `ProviderFormPanel.onDirtyChange` + `index.tsx` 守卫（`window.confirm` + key `models.discardUnsavedConfirm`） |
| 6 | `ProviderFormPanel.initialModels` 无人用（D7b 已否决预填） | ✅ 删除 prop 与内部逻辑 |
| 7 | `PresetProviderModal` 文档称删除但仍在 | ✅ 删除文件（含 `PresetGroupCard`、`PresetProviderCard`、`LocalServiceCard` 三个孤儿），barrel 同步 |
| 8 | S8 残留：`showOverflowMenu` 仍含 `showModelPicker` | ✅ 移除 |

**Standards 轴发现与修复**：
| 发现 | 处置 |
|---|---|
| CHANGELOG 未记录（CONTRIBUTING 硬要求） | ✅ 已在 008 期间补 `[Unreleased]`（含 007 条目） |
| 孤儿组件/i18n/样式（AGENTS §1） | ✅ 删 4 个组件文件 + `showMoreProviders`/`hideMoreProviders`/`noPresetProvidersInTab`/`defaultModelExtra` 双语 key + `.showMoreProvidersBtn` |
| `LocalServiceToggle` 与 `LocalServiceCard` 196 行重复 | ✅ 删除旧卡片；`presetModelsToRows` 与自动建 provider 抽到 `localProviderSetup.ts`（`createLocalProvider`） |
| 中文兜底（语音文案 / `t("settingsCenter.title","设置")`） | ✅ 全部改纯 key |
| compact picker 的 `"model"` 分支不可达 | ✅ `CompactPickerKey` 去 model，删 case/标题/openCompactPicker 特判 |
| `ProviderConfigModal` open+inline 双开关 | ✅ `open` 改可选（inline 时忽略），父级不再传 |
| 误导注释（byte-for-byte / LocalServiceCard） | ✅ 更正 |
| 注释死代码（规范建议删） | ⚠️ 保留（用户要求可逆，用户指令优先） |

**验证**：`tsc` CLEAN；6 个测试文件 **39/39 绿**（providerConnection 8 + PresetProviderSelect 5 + ChatInputActionsRow 13 + settingsNav 5 + layoutMode 5 + AvatarDropdown 3）；`JSON OK`（双语文件语法）；构建产物同步绿包（15:14:46）。

### 2026-10-19 · 修复「保存后仍弹未保存提示」（用户实测反馈）

**现象**：配置完成后点「保存」，仍弹出浏览器原生「有未保存的修改，确定放弃并继续吗？」。

**根因**：`ProviderFormPanel` 保存成功顺序为 `markDirty(false)` → `await onSaved()` → `onCancel()`（= 父级 `closeInline`）。`markDirty(false)` 走的是 React state，**同一事件循环内 `closeInline` 读到的仍是旧值 `true`** → 误判弹窗。同类隐患也存在于打开新面板时（`updateInlineDirty(false)` 后立刻判断）。

**修复**：`index.tsx` 的脏标记改为 **ref 单一事实源**（`inlineDirtyRef`，无需驱动渲染）；`confirmDiscardInline`/`closeInline`/`openInline`/`openEditProvider` 全部读 ref；`onSaved` 包装成「清 ref → fetchAll」，双重保证保存成功后不再弹。

**验证**：`tsc` CLEAN；构建产物同步绿包（15:23:40）。

**追加（同日用户决策）**：**「取消」不再弹确认**——取消按钮本身就是"放弃修改"的明确表达（用户原话：点了取消说明不想改）。`closeInline` 直接关闭并清脏标记；切换预置/打开其他编辑仍保留提醒（避免误丢未保存内容）。产物同步绿包（15:29:55）。

**再追加（同日用户决策）**：**切换预置 / 打开其他编辑也不再弹**——「未保存提醒」机制整体移除（用户明确不需要任何确认弹窗）。清理：`index.tsx` 的 `inlineDirtyRef/confirmDiscardInline/updateInlineDirty` 全部删除（打开/关闭/编辑直接执行）；`ProviderFormPanel` 删除 `onDirtyChange` prop、`dirtyRef/markDirty` 及 4 处调用；i18n 删除 `models.discardUnsavedConfirm`（zh/en）。`tsc` CLEAN；产物同步绿包（15:58:29）。

### 2026-10-19 · S4 二次修正：编辑统一内联（D5 修订，用户实测反馈）

**反馈**：配置完成的卡片点「笔」打开的是抽屉，而新建是页面内联——体验不统一。

**改动**：
- `ProviderConfigModal`：新增 `inline?: boolean`——把 Drawer 里的内容与 footer 抽成 `content`/`footerNode`，`inline` 时渲染 `.formPanel` 页面内面板（标题 + 内容 + 底部按钮），否则仍渲染 Drawer；hydrate effect 条件由 `open` 放宽为 `open || inline`
- `ProviderCard`：新增 `onEdit?: (provider) => void`——有回调时笔按钮委托页面（**不再渲染内部抽屉**），无回调时保持原抽屉（`LocalServiceCard` 等宿主不受影响）
- `index.tsx`：所有 `ProviderCard`（预置已配置 + 自定义）传 `onEdit={(p) => setEditProvider(p)}`；`editProvider` 面板改在「自定义提供商」区域**内联渲染**（`key=id`，与新建面板同位置同外观）；删除原页面级抽屉渲染

**未覆盖**：本地运行时（Ollama/ONNX）的编辑仍在 `LocalServiceCard` 自身抽屉内（S6 验收时评估是否也统一）。

**验证**：`tsc` CLEAN；测试回归 12/12；构建产物同步绿包（10:59:39）。

### 2026-10-19 · 面板自动滚动 + 互斥（用户确认编辑内联后追加）

**需求**：点「笔」时自动滚动到内联面板位置；**初次配置（点预置小卡片）时也要同样滚动**。

**实现**（`index.tsx`）：
- `inlinePanelRef` + `useEffect([inlineForm, editProvider])`：面板出现后 `requestAnimationFrame` → `scrollIntoView({ behavior:"smooth", block:"start" })`；卸载时取消 rAF
- 两个面板容器（新建/预置、编辑）共用该 ref（同一时刻只渲染其一）
- **新建与编辑互斥**：`onSelectPreset`/`+ 添加` 会先清 `editProvider`；两处 `onEdit` 会先清 `inlineForm`——避免两个面板同时展开

**验证**：`tsc` CLEAN；构建产物同步绿包（11:05:55）。

### 2026-10-19 · S5 i18n 收口

**新增 key（zh/en 同步，插入 models 段 `sitesCount` 之后）**：
| key | zh | en |
|---|---|---|
| `models.presetSelectPlaceholder` | 选择一个提供商… | Select a provider… |
| `models.moreProvidersTitle` | 更多提供商 | More providers |
| `models.configurePresetTitle` | 配置 {{name}} | Configure {{name}} |
| `models.testAndFetchSuccess` | 连接成功{{latency}}，新增 {{count}} 个模型（默认未启用） | Connected{{latency}} · {{count}} new model(s) added (disabled by default) |
| `models.testOkFetchFailed` | 连接成功{{latency}}，但获取模型列表失败：{{error}} | Connected{{latency}}, but fetching the model list failed: {{error}} |

**清理**：组件里 6 处 `t(key, fallback)` 的临时 fallback 全部改回纯 key 调用（key 已存在，fallback 不再需要）。

**校验**：`.artifacts/check-i18n-007.py` —— 5 key 双语存在且非空 + models 段 zh/en key 集合一致 → **PASS**。`tsc` CLEAN；测试 12/12 绿；构建产物同步绿包（11:16:02）。

**样式**：S2/S3 已随组件落地（`.miniCard*`/`.presetPanel*`/`.formPanel*`/`.localCardSlot`），本轮无追加。

### 2026-10-19 · S7 本地运行时形态统一（用户新增需求）

**需求**：本地（Ollama / ONNX）也要和在线一样的形式（小卡片下拉 + 内联面板），不是原来的完整卡片 + 抽屉。

**新增组件**：
- `components/preset/LocalServiceToggle.tsx`：紧凑服务开关行（logo + 名称 + 状态文案 + Switch + 笔）；承接 `LocalServiceCard` 的全部服务逻辑（`getService`/`setService`/自动建 provider 占位 api_key/`PATCH enabled`/ONNX 依赖提示）
- `components/preset/LocalPresetTab.tsx`：本地 Tab 内容 = `PresetProviderSelect`（复用线上下拉，小卡片 + 已配置角标）+ 已配置项的开关行；未配置点击 → **自动创建 provider**（name/kind/base_url/api_key=preset.id/models 占位/enabled=false）→ `onEditProvider` 打开内联面板

**index.tsx**：
- 本地 Tab children 换为 `LocalPresetTab`（`onEditProvider` 与云共用 `editProvider` 状态）
- **编辑面板位置调整**：从 `canProviders` 块内上移到「预置区之后、自定义区之前」——本地用户可能无 providers 权限，面板不能被该权限块包住
- 删除 `LocalPresetSelect.tsx`（被 `LocalPresetTab` 取代）

**保留能力**：服务启停、Ollama 本地模型列表/下载/目录设置、ONNX 模型目录/下载（都在 `ProviderConfigModal` 的 isOllama/isOnnx 专属区，内联模式下同样渲染）。

**样式**：`.localToggleRow/List/Logo/Name/Status/Hint/Spacer`、`.localEmptyHint`。

**未清理**：`LocalServiceCard.tsx` 文件保留但已无引用（后续可删或供他处复用）。

**验证**：`tsc` CLEAN；构建产物同步绿包（11:26:24）。

### 2026-10-19 · S8 对话界面模型选择 + 语音/模型入口互换（用户需求）

**用户判断**：语音输入频率低，把底部语音位置让给模型选择，语音移入「+」菜单——两个入口互换。

**改动（`pages/Chat/components/ChatInputActionsRow.tsx`）**：
- **模型选择移到底部工具栏**：新增受控 `Popover`（`modelPopoverOpen`，placement=topRight）+ `Cpu` 图标按钮（tooltip 显示当前模型名，有选择时高亮），content 直接复用现有 `modelMenu`（搜索/Auto/按 provider 分组/reasoning 二级/管理模型入口）。`showModelPicker` 门控。
- **语音移入「+」菜单**：`renderPlusMenu` 删除「Model」项，新增「语音输入」项（`_sttAvailable` 门控；菜单项点击：hold-to-talk 模式按 `recording` 切换 start/stop，否则 `onToggleVoice`；`disabled/transcribing` 禁用；transcribing 时显示「识别中…」）。
- **`showOverflowMenu` 判定追加 `|| _sttAvailable`**：语音迁入后，即使其它菜单项都不可用，「+」入口也不能消失。
- **清理**：删除 `handleVoicePressStart/End`、`voiceHeldRef`（press-and-hold 仅适用于实体按钮，菜单项无法按住）。
- **模型面板关闭逻辑**：新增 `closeModelSurfaces()`（同时关 plus 菜单与新模型 Popover），modelMenu 内 3 处 `closePlusMenu` 替换。

**附带修复（用户反馈"本地配置页局促"）**：`.formPanel` 内 `.modalFooter` 加 `margin-top:20px; padding-top:14px; border-top`（内联面板的 footer 不再紧贴"下载模型"行）。

**测试**：`ChatInputActionsRow.test.tsx` 更新——"模型从底部按钮打开"2 例（含搜索过滤）、"语音在 + 菜单内"3 例（click-to-toggle / hold 模式点按 start / streaming 时可用）、"+ 菜单 flyout 含语音项"1 例；合计 **13/13 绿**（先因断言旧位置红 6 例，按新位置重写后全绿）。

**验证**：`tsc` CLEAN；构建产物同步绿包（11:55:34）。

### 2026-10-19 · S6 打包（7z 流程）

| 步骤 | 结果 |
|---|---|
| staging 同步（src/octop → `desktop/portable/release/Octop-windows-amd64/packages/octop`，/MIR + 排除 `__pycache__`） | 前端 index.html 11:55:34、174 个 js 资产 |
| 绿包 zip（`.artifacts/pack-zip-7z.bat`，Deflate + 根层 + 删除校验） | **31 秒**，214MB（Python 方案需 10+ 分钟） |
| zip 校验（`check-zip.py` + 根层/前端断言） | 40505 条目、`bad_entry=None`、root_launch/root_python/dashboard_index 全部 True |
| wails3 + NSIS（`run_wails_package.ps1`） | 141 秒 |
| 产物 | `desktop/src/bin/new/元控智能-desktop-windows-amd64-0.1.0.exe`，**219,674,614 字节（210MB），12:03:50** |

**噪音处理**：wails3 打包改写了 `desktop/src/go.mod`（已知坑），需在提交前 `git checkout -- desktop/src/go.mod` 还原（本次曾尝试但审批超时，留待提交时处理）。

### 2026-10-19 · 覆盖安装支持（用户提出「不卸载能否直接装」）

**发现**：新旧包的绿包版本标记都是 `1.0.2b7`，而壳只在「内嵌版本 > 已装版本」时替换绿包 → **不卸载覆盖安装会保留旧绿包（旧前端）**，用户感知为"装了但没变化"。

**修复**：staging `VERSION.txt` → `octop_version=1.0.2b8`（b8 > 已装 b7，触发升级）→ 重打 7z zip（29 秒）→ 校验包内 VERSION=b8 → 重打安装包（95 秒）→ **`bin/new/…0.1.0.exe` 219,691,537 字节，13:16:02**。

**机制要点（已同步 005 打包坑清单）**：覆盖安装 = NSIS 杀旧进程 + 覆盖 exe；新壳首启比对版本 → 备份数据库（`~/.octop/backups/`）→ 解压替换 `portable/`；用户数据（db/agents/settings/secret）不动。**规则：每次发版必须递增 VERSION.txt 的 `octop_version`**。
