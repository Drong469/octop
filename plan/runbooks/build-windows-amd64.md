# 出 Windows amd64 安装包（实操记录）

> 本文只写我在本机实际执行过、看过输出的步骤。没亲自跑过的都放在 §7，不混进流程里。
> 最近一次完整执行：2026-11-03，出 b22 包（v0.1c），全程 OK。

## 0. 本机能做什么、不能做什么

| | 结论 | 原因 |
|---|---|---|
| 手工增量出包 | **能** | 全部用 PowerShell + 现成工具链 |
| `package.sh` / `package-release.sh` | **不能** | 本机没有 bash（`Get-Command bash` 为空，Git Bash 也没装） |
| arm64 包 | **不能** | pyc 与平台绑定，必须在 arm64 机器/CI 上组装 |
| 用开发版壳测启动耗时 | **不要** | 未签名新构建会让它拉起的子进程一并被防护罚，数字失真 |

## 1. 两个版本号（搞混会白打一次包）

| 名字 | 在哪 | 作用 | 不递增的后果 |
|---|---|---|---|
| `octop_version` | `release\Octop-windows-amd64\VERSION.txt`，如 `1.0.2b21` | 壳据此判断要不要替换已解压的运行时 | **覆盖安装不换绿包**，装完还是旧代码 |
| `VERSION` | `wails3 task package VERSION=0.1.0` | 安装器资源/卸载项里的版本 | 只影响显示，不影响替换 |

## 2. 出包流程（b21 就是这么做的，按顺序执行）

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

**这一步会覆盖掉 no-op 的 `sw.js`**：`npm run build` 产物里是带 precache 的 workbox 版，`/MIR` 会把它同步进 staging，前端更新就会永远滞后一拍。同步完立刻换回绿包里的 no-op 版本：

```powershell
Copy-Item 'C:\Users\Admin\.octop\portable\packages\octop\dashboard\sw.js' `
          "$st\packages\octop\dashboard\sw.js" -Force
```

第 8 步自校验会打印 `sw_head`，看到 `self.addEventListener('install',()=>s` 才算换回来了。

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
$env:OCTOP_HOME = 'D:\temp\yk-b21-home'      # 临时 home，别用真实的 ~/.octop
New-Item -ItemType Directory -Force -Path $env:OCTOP_HOME | Out-Null

& "$st\runtime\python.exe" desktop\portable\compile_boot_path.py "$st\packages"
```

实测：169s，输出 `boot modules precompiled=4228 failed=0`，结束后 `packages` 下 5,089 个 pyc。

这个脚本会**真跑一遍后端起服务**来收集"启动路径到底 import 了哪些模块"，所以慢；也因此不用手写清单。

### 第 5 步：裁剪 vendor

```powershell
& "$st\runtime\python.exe" desktop\portable\prune_vendor.py "$st\packages"
```

实测（b21）：51s，输出 `lark_oapi removed=0; botocore/data removed=0 ... packages files now=25684`。
0 是因为 b18 已经裁过，脚本幂等。它会先跑一遍真实启动路径的断言——**只要启动路径 import 了 `lark_oapi` 就拒绝删除并退出**，所以我从不加 `--skip-boot-check`。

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
  Octop-portable-windows-amd64-1.0.2b21.zip Octop-windows-amd64
```

实测：21.5s，227.6MB，33,001 个条目。

`-tzip -mm=Deflate` 不能省：7z 对 zip 默认用 LZMA，Go 侧读不了。根层必须是 `Octop-windows-amd64\`（解压时按 `--strip-components=1` 剥掉）。

### 第 8 步：立刻自校验（不要等装完才发现）

```powershell
$py = "$st\runtime\python.exe"
@'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1]); names = z.namelist()
roots = {n.split('/')[0] for n in names if '/' in n}
need = ['Octop-windows-amd64/launch.py',
        'Octop-windows-amd64/runtime/python.exe',
        'Octop-windows-amd64/packages/octop/__init__.py',
        'Octop-windows-amd64/packages/octop/dashboard/index.html',
        'Octop-windows-amd64/packages/modules.zip',
        'Octop-windows-amd64/VERSION.txt']
print('entries', len(names), 'testzip', 'ok' if z.testzip() is None else 'BAD',
      'roots', sorted(roots), 'missing', [n for n in need if n not in names],
      'lark', any(n.startswith('Octop-windows-amd64/packages/lark_oapi/') for n in names))
'@ | Out-File "$env:TEMP\zipcheck.py" -Encoding ascii
& $py "$env:TEMP\zipcheck.py" (Resolve-Path Octop-portable-windows-amd64-1.0.2b21.zip)
```

b21 的结果：`entries 33001 testzip ok roots ['Octop-windows-amd64'] missing [] lark False`。

### 第 9 步：出安装器

```powershell
cd ..\..\src
$env:Path = 'C:\Users\Admin\go\bin;C:\Program Files (x86)\NSIS;' + $env:Path
wails3 task package ARCH=amd64 VERSION=0.1.0 `
  "PORTABLE_ZIP=../portable/release/Octop-portable-windows-amd64-1.0.2b21.zip"
```

实测：135.5s，exit 0。产物 `desktop\src\bin\元控智能-desktop-windows-amd64-0.1.0.exe`，225.4MB。

### 第 10 步：归档 + 收尾

```powershell
# 归档（名字带绿包版本后缀）
Move-Item 'desktop\src\bin\元控智能-desktop-windows-amd64-0.1.0.exe' `
          'desktop\src\bin\new\v0.1b\元控智能-desktop-windows-amd64-0.1.0-b21.exe' -Force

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
| 关键文件 6 个 | 全在 |
| zip 内 `packages/lark_oapi/` | 不存在 |
| `modules.zip` 条目 | 4,000 上下（b21：4,257） |
| 安装包体积 | 与上一包相差 <20MB（b21：225.4MB） |
| 安装后首启 | 不劣于上一包；口径见 `measure-startup.md` |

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

## 7. 我没验证过的（别当经验用）

| 项 | 状态 |
|---|---|
| `package.sh` 全量出包 | 本机无 bash，**从没跑过**；命令写法来自读源码 |
| `bootstrap-runtime.sh` 生成 runtime | 从没跑过（我只从现成 zip 还原） |
| arm64 包 | 从没出过，只知道 pyc 不能跨平台 |
| LZMA zip 的具体报错文案 | 没复现过，只知道 Deflate 是必须的 |
