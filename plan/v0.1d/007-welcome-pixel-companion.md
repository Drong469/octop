# 007 · 欢迎页像素伙伴

> 2026-12-02。在新建会话的欢迎页放一个像素小人：空闲时循环待机，点击播一次反应动作，角色按专家首次随机分配后固定。本文记录已核实的事实与决策。

## 一句话

像素小人排在问候语「嗨！」之后、正文之前，48×64 原尺寸显示；空闲播 `idle`，点击在 `wave / cheer / work / coffee / read / nap` 中轮换并播一次回到 `idle`；每个专家第一次出现时随机绑定一只，后续会话沿用。

## 背景

欢迎页的形象试过两轮都不成立：3D 娃娃质感和产品不搭，扁平矢量人物缩到 40px 左右就糊成一团。C0 Studio 这套像素角色在 48×64 的格子里做了完整动作，按原尺寸显示仍然清晰，是目前最贴合的一档。

主界面只在新建会话时出现。渲染条件是 `showWelcome = !hasMessages && !awaitingThreadHistory`，第一条消息产生后欢迎页不再挂载。因此「正在生成回答」「回答完成」这类状态没有可承载的界面，不纳入动作联动。

## 已核实的事实

| 编号 | 事实 | 依据 |
|---|---|---|
| F1 | 欢迎页只在无消息时渲染；进入对话后被 `MessageList` 替代 | `dashboard/src/pages/Chat/index.tsx:1287`、`:1532-1535` |
| F2 | 素材来自 C0 Studio Pixel Cast，仓库 `https://github.com/C0Feline1/c0-studio-pixel-cast`，已克隆到 `D:\workspace\c0-studio-pixel-cast`（44 MB），不在 Octop 仓库内 | 本机目录；仓库 README |
| F3 | 许可为美术 CC BY 4.0、代码 MIT、字体 OFL；署名模板在 `ATTRIBUTION.md`，全文在 `licenses/` | 仓库 `LICENSE`、`licenses/CC-BY-4.0.txt`、`ATTRIBUTION.md` |
| F4 | 每个角色 16 个动作（13 个通用 + 3 个专属），另有 12 个表情、portrait、badge、`.aseprite` 源文件和 Godot `.tres` | `assets/manifest.json`；`assets/README.md` |
| F5 | 帧格 48×64，精灵图 576×128，12 列 × 2 行；上行朝右、下行朝左 | `assets/README.md` |
| F6 | 帧时长按动作、按角色独立，需从 `manifest.json` 读取，不能套用统一帧率 | `assets/manifest.json` → `characters[].actions[].frameMs` |
| F7 | 共 10 个角色：`C0`、`Feline1`、`X0` 为工作室原创；`claude`、`gpt`、`gemini`、`grok`、`kimi`、`deepseek`、`doubao` 为 AI 工具拟人 | `assets/manifest.json`；`portraits/` |
| F8 | 单角色目录 810 KB，含 `.aseprite` 源文件；单张动作 PNG 约 10–15 KB | `du -sh assets/C0`；`ls -l` |
| F9 | CSS `steps()` 精灵动画可在 Chromium 正常播放；实测计算样式为 `animation-name: play-2x`、`duration: 2s`、`iteration: infinite`、`background-position: -768px 0px`、`96×128`、`image-rendering: pixelated` | 本机原型 + CDP 读取计算样式 |
| F10 | 欢迎页组件为 `WelcomeScreen.tsx`，样式在 `chatWelcome.partial.less`；标题、副标题、快捷卡片、折叠逻辑都在其中 | `dashboard/src/pages/Chat/components/WelcomeScreen.tsx`、`dashboard/src/pages/Chat/chatWelcome.partial.less` |
| F11 | 另有一套空状态吉祥物 `OctopEmptyMascot`（`/octop-mascot-empty-v2.png`），用于列表空状态，与欢迎页是两处，本次不改 | `dashboard/src/components/EmptyState/OctopEmptyMascot.tsx`、`dashboard/src/assets/mascot.ts` |
| F12 | 仓库没有「关于」页；版本号显示在 `Settings → AdvancedSettings → UpdateConfig` 的版本卡片里 | `dashboard/src/routes/index.tsx:223-224`；`pages/Settings/AdvancedSettings/UpdateConfig.tsx:360-370` |
| F13 | 动作时长分两组：`C0`/`Feline1`/`X0` 为 wave 920、cheer 880、work 1000、coffee 1600、read 1440、nap 2000 ms；其余七个为 wave 1000、cheer 920、work 800、coffee 1400、read 1600、nap 1840 ms；`idle` 均为 2000 ms | `assets/manifest.json` 逐角色计算 |
| F14 | 欢迎页标题文案只在 `WelcomeScreen.tsx` 使用；dashboard 只有 `zh` / `en` 两种语言 | `dashboard/src/locales/`；`grep chatWelcome.greeting` |
| F15 | `activeAgent` 暴露 `agent_id`（公共字符串 id），可作为每专家的持久化键 | `dashboard/src/context/AgentContext.tsx:27-31`；`pages/Chat/index.tsx:1535` |
| F16 | 24px / 600 字重下，全角「！」advance 为 24px，墨迹右缘在 9px，右侧留白 15px；十个角色全部动作的左右透明边分别只有 0–4px 与 0–5px | Canvas `measureText`；Pillow 逐帧 `getbbox` |

## 决策

| 编号 | 决策 | 说明 |
|---|---|---|
| D1 | 本期做三件事：`idle` 循环、点击播一次反应动作、角色按专家固定 | 不做生成中 / 完成联动，不做表情切换 |
| D2 | 显示尺寸 48×64，即源帧格 1 倍 | 2 倍会把整行标题撑到 128px 高，比例失衡；48 是该素材不失真的下限，非整数倍缩放会破坏像素边缘 |
| D3 | 中文「嗨！」之后左 `-0.5em`、右 0；英文左 0；团队标题放行首、右 `0.25em` | 全角「！」字身框右侧有 15px 留白，左移半个字身刚好收掉；英文 `!` 是半角、留白只有 2–3px，不能套同一个负值 |
| D4 | 使用全部 10 个角色 | 7 个 AI 工具拟人是原作者的非官方创作，CC BY 4.0 允许商用；品牌联想风险由产品侧承担 |
| D5 | 每个角色拷 7 张：`idle` + `wave`、`cheer`、`work`、`coffee`、`read`、`nap` | 共 70 张、约 1.1 MB；专属动作（`c0_debug` 等）各角色不同，不参与轮换 |
| D6 | 不做「生成中 / 完成」联动 | 欢迎页在第一条消息后不再渲染，动作没有承载页面 |
| D7 | 点击在 6 个反应动作里顺序轮换，每次播一遍回到 `idle` | 用 `onAnimationEnd` 回到待机，不写定时器；动作播放中再次点击直接切下一个 |
| D8 | 减少动效时忽略点击 | 动画被禁用时 `onAnimationEnd` 不会触发，若仍切换会卡在该动作第一帧 |
| D9 | 角色按专家首次随机分配，写 `localStorage`，键为 `octop.companion.<agent_id>` | 同一专家后续会话沿用；删除专家会生成新的 `agent_id`，因此重新随机 |
| D10 | 署名落 `dashboard/src/assets/companion/ATTRIBUTION.md`，写明作者、来源、许可链接与「未修改」 | 满足 CC BY 的署名义务；仓库没有「关于」页，界面内署名位置仍待定 |
| D11 | 标题文案拆成 `greetingLead` / `greetingRest` 两段，角色插在中间 | 团队标题是 `#{{name}}`，没有「嗨！」，那一路把角色放在行首 |
| D12 | 不改副标题、快捷卡片、输入框与折叠逻辑 | 只改标题行内的排布 |
| D13 | 版本顺延到 `0.12.0202` | 12 月 2 日第 2 次构建 |
| D14 | 本轮实现但不提交、不打包 | 需要同步绿包时单独执行 |

## 实现要点（已完成）

1. 素材落 `dashboard/src/assets/companion/<角色>-<动作>.png`，10 个角色 × 7 个动作。
2. `PixelCompanion.tsx` 用 `import.meta.glob` 收集图片 URL；动作时长按 F13 的两组表读取。
3. 分配逻辑：组件初始化时读 `localStorage`，没有则随机一只并写回；`WelcomeScreen` 用 `key={agentId}` 保证切换专家时重新读取。
4. `WelcomeScreen.tsx` 标题拆成三段：`greetingLead` + `<PixelCompanion />` + `greetingRest`；团队路径把角色放行首。
5. `Chat/index.tsx` 向 `WelcomeScreen` 传 `agentId={activeAgent?.agent_id ?? null}`。
6. i18n 新增 `chatWelcome.greetingLead`、`greetingRest`、`companionAction`，中英各一份。
7. 样式核心：

```less
.companion {
  display: inline-block;
  width: 48px;
  height: 64px;
  margin: 0 6px;
  vertical-align: -14px;
}
.sprite {
  display: block;
  width: 100%;
  height: 100%;
  background-position: 0 0;
  background-size: 576px 128px;
  image-rendering: pixelated;
  animation: companion-idle 2s steps(12) infinite;
}
@keyframes companion-idle {
  from { background-position: 0 0; }
  to   { background-position: -576px 0; }
}
@media (prefers-reduced-motion: reduce) {
  .sprite { animation: none; }
}
```

8. 验证：`tsc -b`、`eslint`、`prettier --check`、`lessc`、`npm run build`；浅色与深色各看一次 idles 与点击动作。

## 被否 / 已知取舍

| 项 | 取舍 |
|---|---|
| 点击切换角色 | 改为点击播放动作。角色改为按专家固定，用户不能手动更换 |
| 只用 3 个中性角色 | 改为全部 10 个。7 个 AI 工具拟人的品牌联想风险已知，接受 |
| 生成中 / 完成的动作联动 | 不做。欢迎页在第一条消息后消失，没有挂载时机 |
| 把角色放在标题上方 | 不用。改为「嗨！」之后内联，比例更接近 CodeBuddy |
| 非整数倍缩放 | 不用。40px、1.5 倍会让像素宽度忽大忽小，动起来更明显 |
| 生成式头像（DiceBear 等） | 不用。需要成品素材，生成结果风格不可控 |
| 3D 表情、低模渲染角色 | 不用。本期限定 2D |
| 在欢迎页显示作者署名 | 不做。避免打扰主流程 |

## 未决问题

1. 角色能否手动更换（当前只能清缓存或删除专家重新随机）。
2. 是否需要 hover 提示（`title` 或 tooltip）；当前只有 `aria-label`。
3. 反应动作清单是否调整（当前 6 个，`nap` 与 `read` 时长偏长）。
4. 是否接入 `expressions`（12 个表情），按状态换表情。
5. 是否同步改造列表空状态的 `OctopEmptyMascot`。
6. 正式品牌形象仍缺位；本项是欢迎页装饰，不替代品牌资产。

## 状态

- 2026-12-02：事实与决策记录完成。原型验证了 CSS 精灵动画、48/96 两档清晰度与浅色/深色显示。
- 2026-12-02：第一版实现。三只中性角色、标题前内联、点击换角色；版本 `0.12.0201`。
- 2026-12-02：第二版实现。角色扩到 10 只，位置改到「嗨！」之后，点击改为播放反应动作，分配按专家固定；版本 `0.12.0202`；`tsc`、`eslint`、`prettier`、`lessc`、`npm run build` 均通过；已同步到已安装绿包与 staging。未提交、未打包。
- 2026-12-02：间距收紧。间距主因是「！」的全角字身（右侧留白 15px），不是精灵图；外边距由左右 6px 改为左 `-0.5em`、右 0，视觉间隔剩 3–9px。重建后入口 `index.Vq7uZhGn.js`，已同步两处绿包。
- 2026-12-02：代码审查与修正。审查发现四处在收尾前修掉：英文隐藏角色时会拼成 `Hi!Your…`（补回整句 `greeting` 作无角色回退）；英文套用 `-0.5em` 会压到半角 `!`（改为按语言分别取外间距）；团队标题行首负边距会贴住 `#`（行首改用 `0.25em`）；移动端快捷卡片仍按旧吉祥物高度预留空间（改为直接测量标题高度）。
- 2026-12-02：出包。版本 `0.12.0202`；绿包 `Octop-portable-windows-amd64-0.12.0202.zip`（308,015,611 B），安装器 `元控智能-desktop-windows-amd64-0.12.0202.exe`（305,742,980 B），归档到 `desktop/src/bin/new/v0.1d/`。绿包校验：32,606 条目、testzip ok、no-op `sw.js`、70 张角色图、内置模型 1 个 onnx。
