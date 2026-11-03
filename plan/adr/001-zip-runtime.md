# 启动路径的模块改从 `packages/modules.zip` 读，磁盘源码保留

**Status:** Accepted
**Date:** 2026-10-27
**资料：** `plan/archive/v0.1b/007-zip-runtime.md`（方案与实测）、`plan/archive/v0.1b/007-s0-manifests.md`（三张清单）

## 背景

冷启时 `import octop.infra.server` 要 18.44s、打开 7,646 个文件，其中 5,587 个是第三方包。装了第三方杀软的机器上，这段时间基本等于"文件数 × 单文件扫描价"，与代码本身无关。

同一批文件、同一台机器、只差读取方式：

| 方式 | 仅 Defender | 火绒运行 |
|---|---|---|
| 磁盘（1,814 个模块 / 4,805 个文件） | 1.9s | **36.6s** |
| zip | 2.5s | **2.2s** |

全量候选包、冷态副本：磁盘 **54.57s** vs zip **3.96s**（13.8×）。热态 zip 反而慢 0.1~0.3s（解压开销）。

## 决策

打包时把**启动路径实际导入到的包**编译成 legacy 布局 pyc，打进 `packages/modules.zip`。运行时 `desktop/portable/templates/launch.py` 的 `_bootstrap()` 把这个 zip 插进 `sys.path`。

三条边界：

1. **磁盘上的源码与 pyc 一个不删。** 子进程、CLI、agent 现场生成的 skill 脚本继续读磁盘（B1「删磁盘」已否决，见下）。
2. **只收纯 Python 包。** 含 `.pyd`/`.dll` 的包、或用 `__file__`/`importlib.resources` 读包内数据的包，整包留盘；粒度是包，不是模块。
3. **名单不写死。** 由 `compile_boot_path.py` 产出的启动路径 pyc 反推，依赖变化后自动跟随；少于 2,500 个启动模块直接报错退出，防止探针失败时产出残缺 zip。

## 为什么否决 B1（删掉磁盘、只留 zip）

| 问题 | 事实 |
|---|---|
| 子进程是开集 | skill 脚本内容由 agent 现场生成，`import requests` 完全合法，无法用黑名单枚举 |
| 数据文件读不到 | 包进 zip 后 `__file__` 指向 zip 内，落盘的数据文件（certifi 的 `cacert.pem`、`tiktoken` 的编码表）直接失效 |
| 排障变难 | traceback 里没有源码行号 |
| 换来的收益很小 | 候选包在磁盘约 6,427 个文件，删掉只省约 10s 的一次性解压 |

B2 形态（磁盘不删）让前三个风险同时消失。

## 关键约束（每一条都踩过）

- **zip 不能插到 `sys.path[0]`。** 绿包 `runtime/Lib/site-packages` 自带一套 anyio / httpx / certifi / typing_extensions；在磁盘形态下它天然排在 `packages/` 之前。zip 插到最前会让 `packages/` 里的旧 `typing_extensions` 胜出，anyio 找不到 `sentinel` 直接 ImportError。
  正确位置：`sys.path.insert(sys.path.index(str(packages)), zip)` —— 领先 `packages/`，落后 runtime 自带 site-packages。
- **zip 内必须是 legacy 布局** `<pkg>/<mod>.pyc`。`__pycache__/` 结构 zipimport 不认，现有 5,135 个 pyc 一个都复用不上。
- **命名空间包要补空 `__init__.pyc`。** 没有 `__init__.py` 的目录（`langgraph`、`langgraph.store`、`langsmith._internal.otel` 等 8 处）在 zip 里必须注入空 `__init__.pyc`，否则 `ModuleNotFoundError`。
- **复用旧 pyc 前必须比对源码 hash。** `UNCHECKED_HASH` 不比对，staging 里残留的旧 pyc 会被原样打进 zip（b18 出现过 `typing_extensions` 源码与 pyc 不同版本）。

## 后果

- 磁盘文件数不变；zip 本体 12.8MB（55 包 / 3,212 个启动模块 / 4,173 条目），安装包同等增加。
- 回退只需删掉 `packages/modules.zip`：`_bootstrap()` 检测不到就跳过，不删源码、不改代码、不重装。
- runtime 自带的约 185 个文件仍从磁盘读，zip 对它们无效（占比约 4%，不处理）。
- Defender-only 客户轻微变慢（+0.6s / 1,814 模块），接受，不做按环境开关。
- 未验证项：双平台构建、干净机、360 机器；"重启后第一次启动"连基线都还没有。
