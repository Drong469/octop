# 出 Windows amd64 安装包

> 适用于本机（amd64）出包。arm64 见 `build-windows-arm64.md`（必须走 CI）。
> 最后验证：2026-10-27（b20）。路径 A 与 CI 同一套脚本；路径 B 按 b18→b20 的实际操作整理，其中第 5 步（裁剪）是否要跑取决于 staging 是否已裁剪过。

## 前置

| 依赖 | 版本/位置 | 检查 |
|---|---|---|
| Node | 24（本机 `D:\tools\nvm\v24.9.0`） | `node -v` |
| Go | 1.25.x | `go version` |
| wails3 | `v3.0.0-beta.13` | `wails3 version` |
| NSIS | `makensis.exe` 在 PATH（本机 `C:\Program Files (x86)\NSIS`） | `makensis /VERSION` |
| 7-Zip | `C:\Program Files\7-Zip\7z.exe` | 存在即可 |
| uv | 任意近期版本 | `uv --version` |
| 绿包骨架 | `desktop/portable/release/Octop-windows-amd64/runtime/python.exe` 已存在 | 不存在先跑 `bash desktop/portable/bootstrap-runtime.sh windows-amd64` |

## 路径 A：从零全量（与 CI 同构，慢但最稳）

```bash
make build-frontend                              # dashboard/ → src/octop/dashboard/
bash desktop/portable/package.sh windows-amd64   # uv 装依赖 + 预编译 + 裁剪 + modules.zip + 打 zip
cd desktop/src
wails3 task package ARCH=amd64 VERSION=0.1.0 \
  PORTABLE_ZIP=../portable/release/Octop-portable-windows-amd64-<green_ver>.zip
```

`<green_ver>` 是 `VERSION.txt` 里的 `octop_version`（如 `1.0.2b20`），不是 `pyproject.toml` 的版本。

## 路径 B：本机增量（改了代码后重出包，b18→b20 实际用的）

前提：`desktop/portable/release/Octop-windows-amd64/` 已有一份完整绿包。

```powershell
# 1) 前端
cd dashboard; npm run build; cd ..

# 2) 只换 octop 自身源码（保留 runtime 与第三方 packages）
robocopy src\octop desktop\portable\release\Octop-windows-amd64\packages\octop /MIR /XD __pycache__

# 3) 递增绿包版本：编辑 desktop\portable\release\Octop-windows-amd64\VERSION.txt
#    octop_version=1.0.2bNN      ← 必须比已装的大，否则覆盖安装不替换

# 4) 预编译启动路径（必须在同平台 staging 上）
$stage = "desktop\portable\release\Octop-windows-amd64"
& "$stage\runtime\python.exe" desktop\portable\compile_boot_path.py "$stage\packages"

# 5) 裁剪 vendor（新建 staging 必做；沿用 b18 之后已裁剪过的 staging 可跳过。
#    启动路径若 import 了 lark_oapi，脚本会先断言失败再动文件）
$env:OCTOP_GREEN = (Resolve-Path $stage)
& "$stage\runtime\python.exe" desktop\portable\prune_vendor.py "$stage\packages"

# 6) 打包启动路径
& "$stage\runtime\python.exe" desktop\portable\zip_modules.py "$stage\packages"

# 7) 打绿包 zip（必须 Deflate，7z 默认 LZMA 的 zip Go 读不了）
cd desktop\portable\release
& "C:\Program Files\7-Zip\7z.exe" a -tzip -mm=Deflate -mx=5 `
  Octop-portable-windows-amd64-<green_ver>.zip Octop-windows-amd64

# 8) 出安装器（改 .artifacts\package-installer-b20.ps1 里的 PORTABLE_ZIP 与 VERSION）
powershell -File .artifacts\package-installer-b20.ps1
# 产物：desktop\src\bin\元控智能-desktop-windows-amd64-<VERSION>-<green_ver>.exe
```

第 4~6 步的顺序不能换：`zip_modules.py` 的名单来自第 4 步产出的启动路径 pyc。跳步会让 zip 里缺模块，跑到那个分支就是 `ImportError`。

## 验收（每包都过）

| 项 | 怎么查 | 期望 |
|---|---|---|
| zip 根层 | `7z l Octop-portable-*.zip \| Select-Object -First 20` | 第一层是 `Octop-windows-amd64/` |
| `modules.zip` 存在且条目合理 | `python -c "import zipfile;print(len(zipfile.ZipFile(r'…\packages\modules.zip').namelist()))"` | 4,000 上下（b20 为 4,173） |
| 界面产物在包里 | `Test-Path …\packages\octop\dashboard\index.html` | `True` |
| 安装器体积 | `Get-Item …-desktop-*.exe` | 与上一包相差 <20MB（b20 为 221.7MB） |
| 装完首启 | 干净环境安装，按 `measure-startup.md` | 不劣于上一包基线 |

## 回退

- 只想退 `modules.zip`：删掉 `packages/modules.zip` 即可，`_bootstrap()` 检测不到就跳过，不用改代码、不用重装。
- 整包回退：把 `VERSION.txt` 设成**比当前已装更大**的值再装旧包，否则用户装了还是新绿包。
- 源码级回退（撤销启动优化）：`git checkout -- desktop/src/download.go`，删 `extract_split.go` / `extract_tar.go` / `procattr_*.go`，恢复 `package.sh`，删 `compile_boot_path.py`。

## 已知坑

| 坑 | 处置 |
|---|---|
| `wails3 task package` 改写了 `desktop/src/go.mod` | 出包后 `git checkout -- desktop/src/go.mod` |
| 7z 用 LZMA 打 zip | 必须 `-mm=Deflate`，否则首启报 `missing launch.py` |
| 覆盖安装不换绿包 | 递增 `VERSION.txt` |
| `Remove-Item -Recurse` 删大目录被 Safe-Delete 拦 | 用 `robocopy <空目录> <目标> /MIR` |
| 用开发壳测解压时长 | 数字不可信（未签名构建会连带惩罚子进程）；只信安装版 |
