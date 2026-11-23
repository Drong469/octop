# 打包链路

> 最后核对：2026-11-23（基线 b20 的数值未变；b24 引入内置嵌入模型，见 §2.1）

## 1. 三个版本号，别混

| 版本 | 位置 | 作用 |
|---|---|---|
| `1.0.2b9` | `pyproject.toml` 的 `version` | Python 包版本；CI 出安装器时也用它 |
| `1.0.2b20` | 绿包内 `VERSION.txt` 的 `octop_version` | **覆盖安装的判据**：只有比已装的大，才会替换 `~/.metactl/portable` |
| `0.1.0` | 安装器 `VERSION=` | 产品/安装器版本，体现在 exe 文件名 `…-0.1.0-b20.exe` 上。本地脚本固定传 `0.1.0`，CI 传 `pyproject` 的 version |

## 2. 产物链

```
dashboard/ ──npm run build──► src/octop/dashboard/
pyproject.toml ──uv build──► octop-*.whl
                   │
                   ├─ uv pip install --target packages/   （windows 另补 pywin32 DLL、officecli.exe）
                   ├─ stage_embedding_model.py → embedding_models/（仅 windows，b24 起）
                   ├─ compile_boot_path.py  → packages/__pycache__（只编启动路径）
                   ├─ prune_vendor.py       → 删 lark_oapi、botocore/data 只留 s3+sts
                   ├─ zip_modules.py        → packages/modules.zip（启动路径的 package 副本）
                   └─ VERSION.txt           → 写 octop_version
                   ▼
         Octop-portable-windows-amd64-<ver>.zip（7z，Deflate）
                   ▼
   wails3 task package VERSION=… PORTABLE_ZIP=…  ──►  内嵌 zip 的安装器 exe
```

`package.sh` 里三步的顺序是固定的，**不能换**：

| 步骤 | 脚本 | 前置条件 |
|---|---|---|
| 预编译 | `desktop/portable/compile_boot_path.py` | 只能在同一平台 staging 上跑（跨平台产物的 pyc magic 不对）；探针要 import 到 `build_app()`，否则漏掉约 581 个路由模块 |
| 裁剪 | `desktop/portable/prune_vendor.py` | **强制步骤**，失败即 `exit 1`；启动路径若 import 了 `lark_oapi` 会先断言失败再动文件 |
| 打 zip | `desktop/portable/zip_modules.py` | 名单来自上一步产出的启动路径 pyc，不写死；启动模块 <2,500 直接报错退出 |

跨平台组装（`plat != host`）时，预编译与 `modules.zip` 都自动跳过——字节码与解释器版本绑定。

### 2.1 内置嵌入模型（b24 起）

Windows 绿包自带 `fastembed` / `onnxruntime` 与 `bge-small-zh-v1.5` 的 ONNX 权重，让知识库不依赖下载（ADR 008）。

| 项 | 做法 |
|---|---|
| 依赖 | `uv export --extra local-embedding`；由 `_common.sh::green_local_embedding_enabled` 控制，未设 `GREEN_LOCAL_EMBEDDING` 时只对 `windows-*` 生效 |
| 权重 | `desktop/portable/stage_embedding_model.py` 从 COS 桶按 `files.json` 拉取，写 `embedding_models/models--Qdrant--bge-small-zh-v1.5/snapshots/cos-mirror/` 与 `refs/main`（内容 `cos-mirror`，**不带换行**） |
| 位置 | 绿包根 `embedding_models/`，**不在 `packages/`**：那里是 site-packages，会进 `sys.path`，也不该被 `modules.zip` 处理 |
| 缓存 | 下载结果缓存在 `desktop/portable/.cache/embedding`，CI 与本地重复出包都不重新下载（约 91MB） |
| 校验 | 构建后跑 `verify_embedding.py`：用包内解释器以 `local_files_only=True` 加载并 embed 一次，要求 512 维非零 |
| arm64 | `py-rust-stemmers` 无 `win_arm64` wheel，CI 的 `windows-11-arm` job 需 Rust 工具链从 sdist 编译 |

体积变化（b24 实测）：模型 90.9MB + 依赖约 35MB，绿包 zip 225.6MB → **297.9MB**，安装器 223.4MB → **295.3MB**；首次启动解压增量约 0.5s（瓶颈是文件数，模型只有一个大文件）。

## 3. 安装期解压

安装包里内嵌了整份绿包 zip（`desktop/src/bundled/portable.zip`，`go:embed`）。首次启动时按三级回退解压：

| 级别 | 实现 | b18 实测（安装版） |
|---|---|---|
| 1 | Windows 自带 `tar.exe`（微软签名，PowerShell 调用） | 34.9s（仅 Defender）/ 51s（火绒） |
| 2 | 两段式：Go 解 `runtime/`，`python.exe` 解 `packages/` | 56~82s |
| 3 | 纯 Go 解压 | 约 298s |

选择依据不是算法，是**写者身份**：同一批文件，`tar.exe` 23~26s、我们自己的实现 82s、刚下载的 `7za.exe` 112s、开发壳调用的 `tar.exe` 157s。防护对"它信任的写者"收费更低。

解压失败依次回退，保证装不坏；`tar.exe` 需要 Windows 10 1803+。

## 4. 基线（b20）

| 项 | 数值 |
|---|---|
| 绿包 zip | 223.8MB / 28,872 文件 / 669MiB |
| `packages/modules.zip` | 12.8MB / 55 包 / 3,212 启动模块 / 4,173 条目 |
| 安装器 | 221.7MB |
| 构建耗时 | 前端 264s + 预编译 57s + zip_modules 124s + 7z 26s + wails3 164s ≈ 10 分钟 |

## 5. 约束与坑

| 项 | 规则 |
|---|---|
| zip 压缩算法 | 必须 `-mm=Deflate`。7z 默认 LZMA 生成的 zip，Go `archive/zip` 读不了 → 首启报 `missing launch.py` |
| zip 目录结构 | 必须有 `Octop-<plat>/` 根层（`tar -xf --strip-components=1` 依赖它） |
| `VERSION.txt` | 覆盖安装要替换绿包就必须递增；不递增装了还是旧绿包 |
| `wails3 task package` | 会改写 `desktop/src/go.mod`，出包后 `git checkout -- desktop/src/go.mod` |
| 删大目录 | `Remove-Item -Recurse` 会被 Safe-Delete 拦（连子进程也拦），改用 `robocopy <空目录> <目标> /MIR` |
| 官方目录 | `docs/` 是上游的，本仓库的工程文档在 `plan/` |
| pyc 复用 | 复用 `__pycache__` 里的旧 pyc 前必须比对源码 hash（`UNCHECKED_HASH` 不比对） |

出一包的具体步骤见 `plan/runbooks/build-windows-amd64.md`（本机）与 `plan/runbooks/build-windows-arm64.md`（CI）。

## 附：绿包里的 `sw.js`

`packages/octop/dashboard/sw.js` 用 `desktop/portable/noop-sw.js` 覆盖，不用 Vite 产物里的 PWA
service worker：那个会缓存上一版静态资源，升级后前端仍跑旧代码（表现为"改了没生效"）。
覆盖步骤见 `../runbooks/build-windows-amd64.md`。
