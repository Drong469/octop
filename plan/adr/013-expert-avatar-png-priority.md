# 013 · 内置专家头像 PNG 优先，旧 SVG 长期保留

## 背景

17 个内置专家换成 192×192 水彩 PNG；此前仓库里是 SVG。已创建的智能体在 `agents.icon_url` 里存的是 `/experts/avatars/<id>.svg` 绝对 URL，直接删旧文件会让这些头像 404，且前端只有 `onError` 回落，用户看到的是图标而不是破图提示。

## 决策

1. 同一 id 同时存在 png 与 svg 时优先 png；解析统一走 `catalog.py::bundled_avatar_suffix`，调用方不再自己拼后缀。
2. 头像目录探测同时认两种布局：`dashboard/public/experts/avatars`（Vite 源）与 `octop/dashboard/experts/avatars`（安装包产物）。
3. 17 个旧 SVG 文件保留，不删。
4. 团队头像的「旧值判定」同步补 `.png`，否则从协作编排建的团队会显示专家头像。

## 理由

- 保留 SVG 的成本约 100KB，删掉的代价是存量智能体全部换回默认图标。
- PNG 优先让新安装与新建智能体直接拿到新肖像，不需要洗库。
- 后端正则同时认两种后缀，避免「同一 id 两个 URL 都能渲染」这类分叉。

## 什么情况下重开

- 决定统一资源格式时，可删 SVG 并做一次性 URL 归一化（洗 `agents.icon_url`）。
- 内置头像一个 id 多张图（多风格可选）时，后缀优先级不够用，需要显式资源 id。

## 后果

- 仓库内同一 id 存在两套资源，新增专家时要同时提供 png（并保留无 svg 也能工作）。
- 任何绕过 `bundled_avatar_suffix` 自行拼路径的新代码都会踩后缀不一致，评审时需盯。

**资料：** `plan/archive/v0.1c/001-changes.md`（专家头像预设一节）、`plan/architecture/dashboard-navigation.md`
