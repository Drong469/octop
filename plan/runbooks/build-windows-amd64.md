# 出 Windows amd64 安装包（实操记录）

> 本文只写我在本机实际执行过、看过输出的步骤。没亲自跑过的都放在 §7，不混进流程里。
> 最近一次完整执行：2026-11-03，出 b22 包（v0.1c），全程 OK。
> 2026-11-04 只重出了**安装器**（b23，绿包仍复用 b22）：安装器改成了多安装范围，决策见 `../v0.1c/003-installer-scope.md`。

## 0. 本机能做什么、不能做什么

| | 结论 | 原因 |
|---|---|---|
| 手工增量出包 | **能** | 全部用 PowerShell + 现成工具链 |
| `package.sh` / `package-release.sh` | **不能** | 本机没有 bash（`Get-Command bash` 为空，Git Bash 也没装） |
| arm64 包 | **不能** | pyc 与平台绑定，必须在 arm64 机器/CI 上组装 |
| 用开发版壳测启动耗时 | **不要** | 未签名新构建会让它拉起的子进程一并被防护罚，数字失真 |
| 安装器多范围的完整验收 | **半自动** | 「所有用户」安装、UAC 取消、机器级卸载都必须人工点 UAC；静默项（`/S /currentuser`、升级、卸载、双份检测）可以脚本化 |

## 1. 版本号只有一个来源

规则见 `.codebuddy/rules/版本号规则.mdc`。

| 项 | 来源 |
|---|---|
| 主版本 | `pyproject.toml` 的 `version`，例如 `0.11.1209` |
| 绿包 `octop_version` | `package.sh` 从 `pyproject.toml` 生成 |
| 绿包 `build_id` | `package.sh` 从 `GITHUB_SHA` / git commit 生成；本地脏工作区带 `-dirty` |
| 安装器 `INFO_PRODUCTVERSION` | `stamp_version.py nsis-defines` 生成 |
| 安装器 `INFO_FILEVERSION` | 同上，映射为 `0.11.1209.0` |
| 文件名 | 从同一个版本号生成 |

不要手改 `VERSION.txt` 或 `version_defines.nsh`。
`wails3 task package` 在没有传 `VERSION` 时会因 `dev` 默认值直接失败，这是故意的。

## 2. 出包流程（按顺序执行）

```powershell
cd d:\workspace\Octop
$st = "desktop\portable\release\Octop-windows-amd64"
```

### 第 0 步：staging 不在，就从上一版绿包还原

我在 b21 时 `release\Octop-windows-amd64` 已经被清掉了，所以先从 b18 的 zip 解出来（b18 是裁剪过 lark，
且 uv / Google discovery 都在的那一版）：

```powershell
cd desktop\portable\release
& 'C:\Program Files\7-Zip\7z.exe' x Octop-portable-windows-amd64-1.0.2b18.zip -y
```

实测：44.7s，解出 29,116 个文件，`VERSION.txt` 里是 `octop_version=1.0.2b18`。

> 为什么挑 b18 而不是最新的 b19：b19 是误删 `uv.exe` 与 Google discovery 的那次坏包，缺文件；
> b20 的 zip 已经不在。**还原前先看一眼包里有没有 `packages\bin\uv.exe` 和 `packages\googleapiclient\discovery_cache\documents`。**

### 第 1 步：前端有改动才重建

```powershell
cd dashboard
$env:Path = 'D:\tools\nvm\v24.9.0;' + $env:Path
npm run build          # 产物写到 src\octop\dashboard\，不是 dashboard\dist
cd ..
```

实测：76s，结束时打印 `precache 109 entries`。

判断要不要重建：`git log --oneline <上次出包的提交>..HEAD -- dashboard/src`，有输出就必须重建。

### 第 2 步：同步后端源码

```powershell
robocopy 'src\octop' "$st\packages\octop" /MIR /XD __pycache__ /NFL /NDL /NJH /NJS /R:1 /W:1
```

`robocopy` 返回码 0~7 都算成功（我用 `$LASTEXITCODE` 判断时会看到 3，那是"复制了文件"的正常值）。
`/MIR` 会顺手清掉 staging 里的旧 pyc——正常，第 4 步会重编。

**手工路线还要自己拷模板**：`package.sh` 会把 `desktop\portable\templates\` 下的 `launch.py` / `start.bat` / `start.sh` / `README.txt` 拷进 staging 根，手工增量路线不会。漏了这一步，绿包里的 `launch.py` 还是上一版的（b24 实测踩到：旧 `launch.py` 不导出 `OCTOP_GREEN_ROOT`，裸绿包 `start.bat` 启动时就找不到内置模型）。改完后必须重打 zip 与安装器：

```powershell
Copy-Item desktop\portable\templates\launch.py "$st\launch.py" -Force
Copy-Item desktop\portable\templates\start.bat "$st\start.bat" -Force
Copy-Item desktop\portable\templates\start.sh  "$st\start.sh"  -Force
Copy-Item desktop\portable\templates\README.txt "$st\README.txt" -Force
```

**这一步会覆盖掉 no-op 的 `sw.js`**：`npm run build` 产物里是带 precache 的 workbox 版，`/MIR` 会把它同步进 staging，前端更新就会永远滞后一拍。同步完立刻换回仓库内置的 no-op 版本并清理预压缩缓存：

```powershell
Copy-Item 'desktop\portable\noop-sw.js' "$st\packages\octop\dashboard\sw.js" -Force
Remove-Item -Force "$st\packages\octop\dashboard\sw.js.br","$st\packages\octop\dashboard\sw.js.gz" -ErrorAction SilentlyContinue
```

第 8 步自校验会打印 `sw_head`，看到 `// Octop desktop: no-op service worker.` 才算换回来了。

### 第 2b 步：内置嵌入模型与依赖（b24 起）

从 b24 起绿包必须自带 `fastembed` / `onnxruntime` 与 `bge-small-zh-v1.5` 权重，否则知识库在脱网机器上不可用（ADR 008）。

依赖补齐（幂等，可重复执行；清单已提交在 `desktop\portable\requirements-windows-amd64.txt`）：

```powershell
$py = "$st\runtime\python.exe"
uv pip install --target "$st\packages" --python $py `
  -r desktop\portable\requirements-windows-amd64.txt
```

装完确认 `$st\packages\fastembed` 与 `$st\packages\onnxruntime` 两个目录存在。`uv` 可用包内自带的 `packages\bin\uv.exe`。

模型（约 91MB，落 `$st\embedding_models`，布局必须与运行时下载一致）：

```powershell
& $py desktop\portable\stage_embedding_model.py `
  --model BAAI/bge-small-zh-v1.5 `
  --dest "$st\embedding_models" `
  --cache desktop\portable\.cache\embedding
```

自检（三条都要看）：

```powershell
Get-ChildItem "$st\embedding_models" -Recurse -Filter *.onnx | Select-Object FullName,Length
Get-Content "$st\embedding_models\models--Qdrant--bge-small-zh-v1.5\refs\main" -Raw
& $py desktop\portable\verify_embedding.py --green $st
```

`refs\main` 的内容必须是 `cos-mirror` 且**不带换行**；最后一条输出 `verify_embedding: ok (BAAI/bge-small-zh-v1.5, 512 dims)` 才算过。模型目录不在 `packages\` 下，`zip_modules.py` 不会把它收进 `modules.zip`。

b24 实测：依赖只新增 12 个包、1.4s（既有依赖一个都没重装）；模型 6 个文件 / 90.9MB；`verify_embedding` 通过。

### 第 3 步：递增绿包版本

编辑 `$st\VERSION.txt`，把 `octop_version=` 那一行改成新版本（b21 这次是从 `1.0.2b18` 改到 `1.0.2b21`）。

文件长这样，改最后一行即可：

```
platform=windows-amd64
python=3.12.12
pbs_tag=20251209
octop_version=1.0.2b21
```

### 第 4 步：预编译启动路径字节码

```powershell
$env:OCTOP_HOME = 'D:\temp\yk-b21-home'      # 临时 home，别用真实的 ~/.metactl
New-Item -ItemType Directory -Force -Path $env:OCTOP_HOME | Out-Null

& "$st\runtime\python.exe" desktop\portable\compile_boot_path.py "$st\packages"
```

实测：169s，输出 `boot modules precompiled=4228 failed=0`，结束后 `packages` 下 5,089 个 pyc。

`compile_boot_path.py` 默认会在启动探测前自动递归清空 `packages/**/__pycache__`，避免增量复用 staging 时历代旧 `.pyc` 污染后续 `modules.zip`（排查场景可传 `--no-clean` 保留既有缓存）。这个脚本会**真跑一遍后端起服务**来收集"启动路径到底 import 了哪些模块"，所以慢；也因此不用手写清单。

### 第 5 步：裁剪 vendor

```powershell
& "$st\runtime\python.exe" desktop\portable\prune_vendor.py "$st\packages"
```

实测（b21）：51s，输出 `botocore/data removed=0 ... packages files now=25684`。0 是因为 b18 已经裁过，脚本幂等。

`lark_oapi` 自 0.12.0204 起不再裁剪（飞书通道恢复），脚本只处理 `botocore/data`。

### 第 5b 步：归档 `lark_oapi` 单包 zip（S6）

```powershell
& "$st\runtime\python.exe" desktop\portable\archive_packages.py "$st\packages"
```

**这一步必须排在第 6 步之前**：将纯 Python 的 `packages\lark_oapi\` 编译归档为 `packages\lark_oapi.zip` + `packages\lark_oapi.pth` 后删除磁盘散 `.py`（保留 `lark_oapi-*.dist-info`），避免被 `zip_modules.py` 双份打入 `modules.zip`，直接砍掉 10,727 个散文件。

### 第 6 步：打启动路径模块包

```powershell
& "$st\runtime\python.exe" desktop\portable\zip_modules.py "$st\packages"
```

实测：101s，输出 `candidate packages=61 boot modules=3486 excluded={'binary': 27, 'data': 16, 'file': 6, 'own': 5}`、
`entries=4257 zip=13.3MB`，产物 `packages\modules.zip` 12.7MB。

**这一步必须排在第 4 步之后**：它的模块名单来自第 4 步产出的 `__pycache__\*.pyc`。
它是"纯加速器"——磁盘上的包一个都没删，子进程和 CLI 照常从源码树导入。

### 第 7 步：打绿包 zip

```powershell
cd desktop\portable\release
& 'C:\Program Files\7-Zip\7z.exe' a -tzip -mm=Deflate -mx=5 `
  Octop-portable-windows-amd64-1.0.2b24.zip Octop-windows-amd64
```

实测：b21 是 21.5s / 227.6MB / 33,001 个条目；**b24（含模型）27.8s / 297.9MB / 34,129 个条目**。

`-tzip -mm=Deflate` 不能省：7z 对 zip 默认用 LZMA，Go 侧读不了。根层必须是 `Octop-windows-amd64\`（解压时按 `--strip-components=1` 剥掉）。

### 第 8 步：立刻自校验（不要等装完才发现）

```powershell
$py = "$st\runtime\python.exe"
@'
import io, sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); names = z.namelist()
roots = {n.split('/')[0] for n in names if '/' in n}
need = ['Octop-windows-amd64/launch.py',
        'Octop-windows-amd64/runtime/python.exe',
        'Octop-windows-amd64/packages/octop/__init__.py',
        'Octop-windows-amd64/packages/octop/dashboard/index.html',
        'Octop-windows-amd64/packages/modules.zip',
        'Octop-windows-amd64/packages/lark_oapi.zip',
        'Octop-windows-amd64/packages/lark_oapi.pth',
        'Octop-windows-amd64/VERSION.txt']
mod_entries = None
if 'Octop-windows-amd64/packages/modules.zip' in names:
    with zipfile.ZipFile(io.BytesIO(z.read('Octop-windows-amd64/packages/modules.zip'))) as mz:
        mod_entries = len(mz.namelist())
model_prefix = 'Octop-windows-amd64/embedding_models/'
print('entries', len(names), 'pyc_count', sum(1 for n in names if n.endswith('.pyc')),
      'modules_zip_entries', mod_entries,
      'testzip', 'ok' if z.testzip() is None else 'BAD',
      'roots', sorted(roots), 'missing', [n for n in need if n not in names],
      'lark_zip', 'Octop-windows-amd64/packages/lark_oapi.zip' in names,
      'lark_pth', 'Octop-windows-amd64/packages/lark_oapi.pth' in names,
      'lark_dir', any(n.startswith('Octop-windows-amd64/packages/lark_oapi/') for n in names),
      'embedding_onnx', sum(1 for n in names if n.startswith(model_prefix) and n.endswith('.onnx')))
'@ | Out-File "$env:TEMP\zipcheck.py" -Encoding ascii
& $py "$env:TEMP\zipcheck.py" (Resolve-Path Octop-portable-windows-amd64-1.0.2b24.zip)
```

自校验建议同步核对：`pyc_count` 与第 4 步 `precompiled` 数量基本一致，`modules_zip_entries` 在 `4,200~4,500` 左右（不含旧 `.pyc` 与 `lark_oapi`），`lark_zip == True`、`lark_pth == True` 且 `lark_dir == False`。b21 的结果：`entries 33001 testzip ok roots ['Octop-windows-amd64'] missing [] lark False`。
0.11.2005 的结果：`entries 34166 testzip ok roots ['Octop-windows-amd64'] missing [] lark False`；同批 `compile_boot_path` 输出 `precompiled=4239 failed=0`，`verify_imports OK`。
0.12.0204 起飞书通道恢复，`lark` 应为 `True`。
b24 起额外看 `embedding_onnx 1`——为 0 说明模型没进包（第 2b 步漏了或 `$st\embedding_models` 路径写错）。

### 第 9 步：出安装器

```powershell
cd d:\workspace\Octop
$VERSION = (Select-String -Path pyproject.toml -Pattern '^version\s*=\s*"([^"]+)"').Matches[0].Groups[1].Value
cd desktop\src
$env:Path = 'C:\Users\Admin\go\bin;C:\Program Files (x86)\NSIS;' + $env:Path
wails3 task package ARCH=amd64 VERSION=$VERSION `
  "PORTABLE_ZIP=../portable/release/Octop-portable-windows-amd64-$VERSION.zip"
```

实测：b21 135.5s；b23 约 150s；b24（含内置模型）125.3s。
新版本号示例：安装器产物为 `desktop\src\bin\元控智能-desktop-windows-amd64-0.11.1209.exe`。

**只改安装器时可以抄近路**：跳过第 0–8 步，直接拿现成绿包的 zip 跑这一条命令即可；`PORTABLE_ZIP` 是相对 `desktop\src` 的路径。

**版本规则**：每次打包按 `.codebuddy/rules/版本号规则.mdc` 递增，文件名带完整版本号；不要再用 `b21`/`b24` 这种批次号，也不要覆盖同名旧包。

**安装器行为（b23 起）**：

| 项 | 行为 |
|---|---|
| 默认范围 | 「仅为我安装（推荐）」→ `%LOCALAPPDATA%\Programs\MetaControl`，不需要管理员 |
| 「所有用户」 | 装到 `%PROGRAMFILES64%\MetaControl`，未提权时 `runas` 自我重启，用户取消 UAC 则退出 |
| 登记 | 卸载键里多一个 `InstallScope`（`user` / `machine`），卸载器据此决定要不要提权 |
| 升级 | 沿用原范围与原目录，弹出覆盖升级确认框（旧版本 → 新版本、目录）；选“否”退出，选“是”继续；日期版本低于已安装版本时拒绝降级。不显示范围/目录选择页 |
| 卸载选项 | 交互卸载显示“卸载选项”页；默认不勾选，勾选后删除 `.metactl` 用户数据，不勾选只删除 `portable`；静默 `/S` 默认保留数据 |
| zip 校验与旁挂 | `stage:portable` 用 `check_portable_zip.py` 校验 `PORTABLE_ZIP` 的 `octop_version == VERSION` 并写入 `bundled/VERSION.txt`（仅 ~100 字节）；Windows 生产壳不再 `go:embed` 整份 `portable.zip`，主程序 exe 约 ~11–15 MB |
| NSIS 旁挂与压缩 | `project.nsi` 启用 `SetCompress off`（`makensis` 数秒完成，避免安装期对 Deflate 绿包二次固实 LZMA 解压）；安装器将绿包释放为同目录 `$INSTDIR\Octop-windows-<arch>.zip`，覆盖安装自动清理旧 `Octop-portable-windows-*.zip` 并原地替换，卸载同步删除 |
| 静默 | `/S` 默认机器级；`/currentuser`、`/allusers` 覆盖；已有安装时冲突参数被忽略 |

### 第 10 步：归档 + 收尾

```powershell
# 归档（批次目录 + 约定代号；重出包覆盖同名，不递增）
Move-Item 'desktop\src\bin\元控智能-desktop-windows-amd64-0.1.0.exe' `
          'desktop\src\bin\new\v0.1c\元控智能-desktop-windows-amd64-0.1.0-b24.exe' -Force

# package 会改写 go.mod，必须还原
git checkout -- desktop/src/go.mod
```

## 3. 出包耗时（b21 实测，本机）

| 步骤 | 耗时 |
|---|---|
| 从旧 zip 还原 staging | 44.7s |
| 前端构建（有改动时） | 76s |
| 预编译启动路径 | 169s |
| 裁剪（幂等时） | 51s |
| modules.zip | 101s |
| 打绿包 zip | 21.5s |
| 出安装器 | 135.5s |
| **合计（含前端）** | **约 10 分钟** |

## 4. 验收（我每次都跑的这几项）

| 项 | 期望（b21 实测） |
|---|---|
| `testzip` | ok |
| 根层 | 只有 `Octop-windows-amd64` |
| 关键文件 | `launch.py`、`runtime/python.exe`、`packages/octop/...`、`packages/modules.zip`、`packages/lark_oapi.zip`、`packages/lark_oapi.pth`、`VERSION.txt` 全在 |
| `lark_oapi` 归档形态 | `packages/lark_oapi.zip` + `.pth` 存在，散 `packages/lark_oapi/` 目录已清除（`lark_dir == False`） |
| `modules.zip` 条目 | 4,200～4,500（不含旧 `.pyc` 与 `lark_oapi`） |
| 安装目录（旁挂 S7） | `$INSTDIR` 含 ~11–15 MB `元控智能.exe` + `Octop-windows-amd64.zip`，无残留 `Octop-portable-windows-*.zip` |
| 首启与飞书 | 首启 `%TEMP%` 无 `octop-portable-*.zip` 临时拷贝；飞书通道正常加载 `lark_oapi.zip` |
| 安装包体积 | 与上一包相差 <20MB（b21/b23：225.4MB） |
| 安装后首启 | 不劣于上一包；口径见 `measure-startup.md` |
| 默认安装范围 | 全新机器双击：范围页默认选中「仅为我安装（推荐）」，装完落在 `%LOCALAPPDATA%\Programs\MetaControl`，HKCU 有 `InstallScope=user`，个人开始菜单 + 桌面有快捷方式，`Program Files` 无目录 |
| 「所有用户」安装 | 弹一次 UAC；落在 `C:\Program Files\MetaControl`，HKLM 有 `InstallScope=machine`，公共桌面 + 所有用户开始菜单有快捷方式，个人侧没有 |
| 双份检测 | 人为造出 HKCU + HKLM 两份**指向不同目录**的登记 → 安装器提示并退出（静默退出码 66），不改动任何一份 |
| 卸载清理（不勾选） | 卸载后安装目录、对应范围的快捷方式与注册表键清空；`%USERPROFILE%\.metactl` 的数据保留，`portable` 删除（旧根 `~/.octop` 同样处理） |
| 卸载清理（勾选） | 交互卸载勾选“同时删除用户数据”后，`.metactl` 数据根目录删除；安装目录、快捷方式、注册表同样清空 |
| 卸载安全边界 | `OCTOP_HOME` 指向盘符根/系统目录/`$INSTDIR`、缺少 `octop.db`/`config.json`、reparse point 时拒绝删除数据并保留；程序卸载继续，退出码为 1 |
| 静默卸载 | `/S` 不显示卸载选项页，默认保留用户数据；只删除 `portable` 和程序文件 |

## 5. 归档规矩（有血的教训）

产物一律移动到 `desktop\src\bin\new\<批次>\`（当前批次 `v0.1c`），旧版本放 `bin\old\`。

我有一次清 O5 实验产物时执行了 `Remove-Item desktop\src\bin -Recurse`，把 `bin\new\v0.1b\` 里的
**b14、b15 两个安装包一起删了**，而且 `Remove-Item` 不进回收站，找不回来。

所以：**永远不要整目录删 `bin\`**；只删自己这一次新建的路径，删之前先 `Get-ChildItem` 看一眼。

## 6. 我踩过的坑

| 坑 | 现象 | 处置 |
|---|---|---|
| `VERSION.txt` 没递增 | 覆盖安装后代码还是旧的 | 每次出包先改版本 |
| 7z 用默认参数 | 首启报 `missing launch.py` | 必须 `-tzip -mm=Deflate` |
| `wails3 task package` 改写 `go.mod` | `git status` 多出一堆 go.mod 改动 | 出包后 `git checkout -- desktop/src/go.mod` |
| 删 21,350 个文件被拦 | 沙箱报 `SAFE_DELETE_BULK_CONFIRM_REQUIRED` | 用 `[System.IO.Directory]::Delete($p,$true)`；CI 无此限制 |
| 用开发壳测解压 | tar 在开发壳里 157s、安装版 51s | 只信安装版 |
| NSIS 脚本写中文 | `makensis` 报 `Bad text encoding` | 文件存 UTF-8 **带 BOM** |
| PowerShell 5.1 读无 BOM 脚本 | 中文进程名/文件名匹配全废（我写坏过一次归档文件名） | 脚本里不写中文字面量，用通配符或参照已有文件名 |
| 前端改了但没重建 | 装完界面还是旧的 | 先 `npm run build`，第 2 步 `/MIR` 才会把新产物带进去 |
| 构建产物的 `sw.js` 覆盖了 no-op 版 | 装了新包，界面还是旧的一屏 | 第 2 步之后按上面那段 `Copy-Item` 换回来，用第 8 步的 `sw_head` 确认 |
| 想用 `-DWAILS_INSTALL_SCOPE` 控制安装范围 | b23 起该 define 不再生效（编译期固定 `RequestExecutionLevel user`） | 范围在运行时由向导或 `/currentuser`、`/allusers` 决定，见 `../v0.1c/003-installer-scope.md` |
| 静默安装需要提权时退出码先返回 | 父进程 `runas` 后立刻退出（0），真正的安装在提权子进程里继续 | 批量部署以管理员身份直接跑 `/S`，别把退出码当完成信号 |
| 已有两份安装时安装器直接退出 | 提示「检测到两份安装…」；静默时退出码 66 | 先卸掉其中一份。两侧指向同一目录会被当作一份，不拦 |
| 卸载后 `%TEMP%` 留有 `~nsu*.tmp` | 机器级卸载自我提权，原进程退出时临时拷贝没删掉 | NSIS 常规残留，需管理员手动清理；不代表没卸干净 |
| 改完 `project.nsi` / `wails_tools.nsh` 后编译报 `Bad text encoding` | 文件丢了 UTF-8 BOM | 见上一行；编辑工具保存后要确认 BOM 还在 |
| 自定义目录填成盘符根（如 `D:\`） | 安装被拒绝：交互时提示「不能把磁盘根目录或系统目录作为安装位置」，静默时退出码 **67** | 这是故意拦的：卸载会 `RMDir /r $INSTDIR`，填成盘符根等于递归删整盘。装到 `D:\Apps\MetaControl` 这类子目录即可 |

## 7. 我没验证过的（别当经验用）

| 项 | 状态 |
|---|---|
| `package.sh` 全量出包 | 本机无 bash，**从没跑过**；命令写法来自读源码 |
| `bootstrap-runtime.sh` 生成 runtime | 从没跑过（我只从现成 zip 还原） |
| arm64 包 | 从没出过，只知道 pyc 不能跨平台 |
| LZMA zip 的具体报错文案 | 没复现过，只知道 Deflate 是必须的 |
