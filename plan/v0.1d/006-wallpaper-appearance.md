# 006 · 壁纸外观（Beta）

> 2026-12-01。给聊天主界面铺一层壁纸，作为 WorkBuddy 风格换肤的第一步。本文只记录已核实的事实与本次决策；代码未动。

## 一句话

壁纸不是叠在深浅主题上的开关，而是与「跟随系统 / 浅色 / 深色」同级的第四种外观；入口是左下角「外观」行里的一个壁纸图标，带 Beta 小标；本期只铺聊天页标题栏以下的内容区，其他面板保持实底。

## 背景

界面观感与 WorkBuddy 的差距集中在三处：没有背景层、面板不透明、排版字号偏小（见 `handoff-appearance-skin.md`）。本次只做第一项的最小验证，用一张接近纯色的测试图跑通「选中壁纸外观 → 聊天页出现背景 → 切回深色恢复原样」的链路。输入框、消息气泡、左侧导航、历史栏保持实底；不做半透明、毛玻璃、欢迎区排版调整。

## 已核实的事实

| 编号 | 事实 | 依据 |
|---|---|---|
| F1 | 左下角「外观」入口在头像菜单里：`Palette` 图标 + `account.appearance`（「外观」）+ `<ThemeSwitcher compact />`，菜单由侧栏底部头像触发 | `dashboard/src/components/AvatarDropdown.tsx:95-101`、`:200-214` |
| F2 | 外观当前是三选一：`system` / `light` / `dark`；类型定义在 `appearanceStorage.ts`，`ThemeSwitcher.tsx` 里另有一份重复声明 | `dashboard/src/styles/appearanceStorage.ts:11`、`dashboard/src/components/ThemeSwitcher.tsx:6` |
| F3 | 偏好持久化在 `localStorage` 的 `theme` 键，JSON 形状 `{ preference, palette, customColor, fontScale }`；读入兼容旧的纯字符串格式 | `dashboard/src/styles/themePalettes.ts:37`、`dashboard/src/styles/appearanceStorage.ts:65-115` |
| F4 | 首帧脚本只接受 `light` / `dark` / `system`，未知值回落 `system`；它在 React 挂载前写 `html[data-theme]`，并同步 PWA `theme-color` | `dashboard/index.html:39-107` |
| F5 | `resolveMode` 只处理 system/light/dark；`isDark` 决定 AntD 算法；只有 `preference === "system"` 时才监听系统配色变化 | `dashboard/src/context/ThemeContext.tsx:70-77`、`:137-152`；`dashboard/src/App.tsx:47` |
| F6 | 已有 `BetaBadge` 组件，文案 `Beta`、tooltip「当前版本正在内测」，但当前代码没有使用；它的药丸样式（10px 字号、3px/8px 内边距）不适合塞进 26px 图标按钮 | `dashboard/src/components/BetaBadge/index.tsx`、`index.module.less`；全局搜索 `<BetaBadge` 无命中 |
| F7 | 聊天页三层白底：`.chatPage`、`.chatMain`、`.chatContent`；标题栏 `.chatTitleBar` 单独白底；历史栏是与 `.chatMain` 同级的独立面板 | `dashboard/src/pages/Chat/index.module.less:33`、`:52`、`:113`、`:335` |
| F8 | 测试图 `pawel-czerwinski-NlQ5NBqnt9M-unsplash.jpg` 为 JPEG 8400×5600、6,481,288 字节，来自 Unsplash（照片 ID `NlQ5NBqnt9M`，Unsplash License） | 本机文件属性；Unsplash 照片页与许可页 |
| F9 | 仓库当前没有壁纸/背景图功能；`--fn-bg-glass` 已存在但本次不用 | 全局搜索 `wallpaper｜background-image｜bgImage`；`dashboard/src/styles/theme-vars.css:29` |
| F10 | 当前 `HEAD = 1a15b40b`，版本 `0.12.0103`，工作区干净 | `git log -1`、`git status`、`pyproject.toml` |
| F11 | `lucide-react` 0.562.0 自带 `Wallpaper` / `Image` 图标 | `dashboard/package.json:36`；Node 导入核对 |
| F12 | 启动脚本有独立测试 `bootTheme.test.ts`，覆盖 light/dark 两个偏好 | `dashboard/src/styles/bootTheme.test.ts` |
| F13 | 外观设置页有 `PaletteSwitcher` 与 `FontScaleSlider`，与头像菜单里的三态切换器是两处入口；本次只改头像菜单 | `dashboard/src/pages/Settings/Account/index.tsx` |
| F14 | 欢迎区标题、吉祥物、快捷卡片与折叠逻辑已具备，本次不动 | `dashboard/src/pages/Chat/components/WelcomeScreen.tsx`、`hooks/useWelcomeQuickCardsLayout.ts` |

## 决策

| 编号 | 决策 | 说明 |
|---|---|---|
| D1 | 壁纸是第四种外观，与「跟随系统 / 浅色 / 深色」同级，不是叠加在深浅上的开关 | 选中壁纸即进入壁纸外观；选中深色即普通深色，不铺壁纸。存储沿用 `theme` 键的 `preference` 字段，新增值 `"wallpaper"`；旧值与旧格式继续可读 |
| D2 | 入口放在头像菜单「外观」行：三态切换器右侧增加第四个图标按钮，图标用 `Wallpaper`，带 Beta 小标，悬停提示「壁纸」 | 默认保持现有三态；点击第四项切到壁纸外观并持久化。该形态是过渡态，正式形态以后再做 |
| D3 | 本期只铺聊天页内容区；输入框、消息气泡、左侧导航、历史栏保持现有实底 | 不做半透明、毛玻璃；不改欢迎区标题字号、chips、右上状态胶囊、吉祥物 |
| D4 | 覆盖范围是标题栏以下的整个聊天主列：欢迎页、消息区、输入框周围 | 标题栏保持白底。实现上壁纸挂到 `.chatMain` 背景，`.chatContent` 与输入区外层透明；输入卡片、消息气泡、标题栏不动 |
| D5 | 深色不叠壁纸：壁纸外观按浅色 UI 渲染，`html[data-theme]` 仍写 `light`；深色是独立外观 | 不引入 `data-theme="wallpaper"`，避免现有深色选择器与 AntD 算法分叉；需要标记时用单独的 `data-wallpaper` 属性 |
| D6 | 测试图压缩后作为临时资产：约 2560–3200 宽、JPEG q80（目标 <1 MB），放 `dashboard/src/assets/` | 原图不入库、不随包分发；Unsplash 来源与许可记在本文。正式素材到位后只换文件 |
| D7 | 首帧只保证主题不闪：启动脚本接受 `"wallpaper"`，首帧写 `data-theme="light"`；不做图片预加载 | 壁纸图作为本地资源允许加载后出现 |
| D8 | 侧栏纯白与聊天页壁纸的割裂是已知取舍，本期接受 | 侧栏配色、半透明、其他页面壁纸、欢迎区排版都留到后续 |
| D9 | 本轮只落本文档，不改代码、不改版本、不提交、不打包 | 代码、版本（下一号 `0.12.0104`）、验证、提交、打包等下一步指示；提交与打包需单独批准 |
| D10 | 不进 ADR，不新增 `CONTEXT.md` 术语 | 这是可逆的过渡态 UI 决策，不满足 ADR 的「难逆转」条件；「外观 / 壁纸」是界面词，不是产品领域词 |

## 实现要点（下一步）

1. `appearanceStorage.ts`：`ThemePreference` 增加 `"wallpaper"`，同步 `VALID_PREFERENCES` / `isPreference`；补 `appearanceStorage.test.ts`。
2. `ThemeContext.tsx`：`resolveMode("wallpaper")` 返回 `"light"`；按 `preference === "wallpaper"` 写 `html[data-wallpaper="true"]`，退出时移除；系统配色监听条件不变。
3. `ThemeSwitcher.tsx`：删除本地重复类型，改从 `appearanceStorage` 导入；`options` 增加第四项（`Wallpaper` 图标），`labelMap` 增加「壁纸」；第四项用相对定位的小角标显示 Beta，字号 8–9px，不复用现有 `BetaBadge` 药丸（尺寸不适配）。
4. `dashboard/index.html`：启动脚本的偏好判断增加 `"wallpaper"`，命中时 `mode = "light"`，并写 `html[data-wallpaper]`；`bootTheme.test.ts` 增加壁纸用例。
5. `dashboard/src/pages/Chat/index.module.less`：`html[data-wallpaper="true"] .chatMain` 设壁纸背景（`url(...)` 指向压缩后的资产，`cover` / `center` / 不重复）；`.chatContent` 与输入区外层背景透明；`.chatTitleBar`、输入卡片、消息气泡保持现有背景。
6. `dashboard/src/locales/{zh,en}.json`：新增 `header.themeWallpaper`（壁纸 / Wallpaper）；Beta 角标不单独加 tooltip，避免与图标 tooltip 嵌套。
7. 验证：`cd dashboard && npx tsc -b`；`npx vitest run src/styles/appearanceStorage.test.ts src/styles/bootTheme.test.ts`；人工看聊天页壁纸与深色切换。后端无改动。

## 被否 / 已知取舍

| 项 | 取舍 |
|---|---|
| 半透明面板 | 本期不做。输入框与气泡保持实底，避免文字压在图上影响可读性 |
| 深色叠壁纸 | 不做。深色是独立外观，选中即普通深色 |
| 只挂 Beta 标签、不给开关 | 不做。没有开关就无法关闭，出问题只能改代码 |
| 独立布尔字段 `wallpaper: boolean` | 不用。与「壁纸和深色同级」的模型不一致，切换时还要维护两个字段的一致性 |
| 原图直接入库 | 不用。6.48 MB 只服务临时验证，压缩后足够 |
| 复用现有 `BetaBadge` 药丸 | 不作为首选。它按整词「Beta」设计，塞进 26px 按钮会撑破布局；需要时再加 compact 变体 |

## 未决问题

1. 正式壁纸素材与多套主题卡（WorkBuddy 的目标态）。
2. 侧栏是否跟着换配色或半透明，何时做；其他页面是否铺壁纸。
3. 欢迎区标题字号、快捷 chips、右上状态胶囊、吉祥物是否对齐目标图。
4. 深色模式是否需要第二张深色壁纸（当前不铺）。
5. 用户自定义壁纸（上传/选择）是否要做。
6. 移动端与窄窗口下的裁切表现，待实测。
7. 第四种外观的长期命名：`preference` 字段现在承载四种外观，是否改成 `appearance`；本期沿用旧名。
8. Beta 角标的最终文案与 tooltip（「壁纸为实验功能」还是沿用「当前版本正在内测」）。

## 状态

- 2026-12-01：事实与决策记录完成。代码、版本、验证、提交、打包均未动，等下一步指示。
