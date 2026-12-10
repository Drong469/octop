# 出 Windows arm64 安装包（走 CI）

> 最后验证：2026-10-28。**已验证的是网页路线**（触发 → 等 → 下载，全程约 86 分钟）；`gh` 路线本机没有 `gh`，**从未跑通**，只作备选列在文末。
> 本机是 amd64，**不要在本地交叉组装 arm64 绿包**：`package.sh` 在 `plat != host` 时会跳过预编译与 `modules.zip`，而这两步正是启动优化本身。

## 前置

| 项 | 要求 |
|---|---|
| 仓库写权限 | 能在 Actions 上 `workflow_dispatch` `.github/workflows/octop-desktop.yml` |
| 浏览器 | 装包、验包用；不需要在本机装 `gh` |
| 目标版本 | `pyproject.toml` 的 `version`（CI 用它做安装器版本，当前 `0.11.1209`） |
| 验包机器 | 一台 Windows arm64，可选（下产物本身不需要） |

## b24 起的变化（内置嵌入模型）

arm64 与 amd64 同源：绿包自带 `fastembed` / `onnxruntime` 与 `bge-small-zh-v1.5` 权重（ADR 008）。这带来两个和以前不同的点：

1. **构建多了一步源码编译**：`py-rust-stemmers`（fastembed 的导入期硬依赖）在 PyPI 上没有 `win_arm64` wheel，workflow 在 `windows-arm64` job 里先装 Rust 工具链（`dtolnay/rust-toolchain@stable`），再由 `uv pip install` 从 sdist 编译。日志里看到 `py-rust-stemmers` 编译失败就是这一步的问题。
2. **多了一个冒烟步骤**：`Smoke bundled embedding model` 用打包后的解释器加载内置模型并 embed 一次，要求返回 512 维非零向量。**这一步必须绿**——如果它红了，包里的模型或依赖是坏的，不要下发给验收机。

另外：产物体积从约 225MB 涨到约 340–360MB，构建时长相应增加；交付前按 `plan/archive/v0.1c/005-knowledge-embedding-bundled.md` §D8 的门槛核对体积（≤400MB）。

## 步骤

### 1. 触发（网页）

1. 打开仓库 **Actions** → 左侧 **Octop Desktop Package** → 右上 **Run workflow**。
2. `platforms` 填 `windows-arm64`（逗号分隔可填多个；`all` 会跑六个平台）。
3. `attach_release` **取消勾选**——只出 artifact，不挂 Release。

> `attach_release` 的语义：非 `v*` ref 上要挂 Release，必须同时给 `release_tag`，否则 release job 直接失败。只想拿产物就关掉它。

### 2. 等

在本页看 job 依次变成绿：`Build dashboard` → `Select platforms` → `windows-arm64`（`release` job 会跳过）。

2026-10-28 实测：从触发到产物下载完成约 **86 分钟**（排队、构建、下载各占多少没有分开记，别拿它当构建耗时基线）。

### 3. 取产物（网页，已验证）

run 页面底部 **Artifacts**，点名字直接下载：

| Artifact | 内容 |
|---|---|
| `Octop-portable-windows-arm64-<version>.zip` | 绿包（可单独拷到别的机器 `start.bat` 跑） |
| `元控智能-desktop-windows-arm64-<version>.exe` | 安装器（内含同一份绿包） |

**下载下来就是文件本身，不要解压、也不要再套一层**：workflow 用 `archive: false` 上传，所以 artifact 名 = 文件名。产物保留 **14 天**。

#### 下载太慢时（2026-10-28 实测）

私有仓库的 artifact 从 `productionresultssaN.blob.core.windows.net` 出，该域名单连接被限速到
约 **30 KB/s**（193MB 要 86 分钟），但**限速按连接计，可以叠加**：

| 并发 | 聚合速度 | 193MB 耗时 |
|---|---|---|
| 1 | 0.03 MB/s | 86 分钟 |
| 8 | 0.26 MB/s | 12 分钟 |
| **12** | **0.42 MB/s** | **7.7 分钟** |
| 32 | 0.06 MB/s | 反而更慢（触发限流） |

走 API + 并行 Range 下载（脚本 `.artifacts/download_artifact.py`，不入库）：

```powershell
# 1. 取签名地址。必须用 ASCII 写文件：Set-Content -Encoding utf8 会带 BOM，
#    Python 读到的 URL 前面多一个 \ufeff，所有请求都会失败。
$loc = curl.exe -s -o NUL -w "%{redirect_url}" --proxy http://127.0.0.1:7897 `
  -H "Authorization: Bearer $tok" `
  "https://api.github.com/repos/<owner>/<repo>/actions/artifacts/<id>/zip"
[System.IO.File]::WriteAllText("$env:TEMP\url.txt", $loc, (New-Object System.Text.ASCIIEncoding))

# 2. 12 线程下载，每个 Range 校验长度
python .artifacts\download_artifact.py "$env:TEMP\url.txt" "D:\out.exe" 203225658 12

# 3. 用 digest 校验（比大小、比能否解压都可靠）
(Get-FileHash "D:\out.exe" -Algorithm SHA256).Hash.ToLower()
```

两个必须遵守的点：

1. **每个 Range 都要校验 `len(data) == end - start + 1`**。Azure 会返回**长度不足的 206**，
   直接写入会在文件里留下小于分块粒度的空洞，结果是"文件大小完全正确，但 zip 打不开 /
   找不到中央目录"。第一次失败就是栽在这里。
2. **下载到的内容可能就是原始 exe**，不是 zip 套 zip。看到 `$PLUGINSDIR` 说明是 NSIS 本体，
   别去解 zip，直接读 PE 头确认 `machine == 0xAA64`。**NSIS 外壳本身是 x86（`0x14C`），那是正常的**，
   要验的是它解出来的主程序。

token 用 fine-grained：**Repository access 必须显式勾选该私有仓库**（选 Public repositories
会对私有仓库返回 404），权限 `Actions: Read-only` 足够。签名地址有效期约 2 小时（`se=` 参数），过期要重新取。

### 4. 验收（在 arm64 机器上）

| 项 | 期望 |
|---|---|
| 安装目录 | `%USERPROFILE%\.metactl\portable\VERSION.txt` 里 `octop_version` 是本次绿包版本；`$INSTDIR` 含旁挂 `Octop-windows-arm64.zip` 与 ~11–15 MB 主程序 |
| 启动优化在 | `packages\modules.zip` 存在（约 12~14MB），`packages\lark_oapi.zip` + `.pth` 存在且无散 `packages\lark_oapi\` 目录 |
| runtime 架构 | `runtime\python.exe -c "import platform;print(platform.machine())"` → `ARM64` |
| 首启 | 按 `measure-startup.md` 记三次；与 amd64 同版本比不应差一个量级 |

## 可选：`gh` 路线（⚠️ 未验证）

本机没有 `gh`，下面三条**没有跑通过**，只是按 CLI 语义写的。装了 `gh`（并 `gh auth login`）后可以试，跑通后把本节改成已验证：

```bash
gh workflow run octop-desktop.yml -f platforms=windows-arm64 -f attach_release=false
gh run list --workflow=octop-desktop.yml --limit 3
gh run download <run-id> -D out        # 一次取全部 artifact
gh run download <run-id> -n Octop-portable-windows-arm64-<version>.zip -D out   # 只取一个
```

## 已知坑

| 坑 | 说明 |
|---|---|
| 下载下来是个目录 | 说明该 artifact 是 `archive: true` 上传（会包一层 zip）。本 workflow 已改 `archive: false`；若看到目录，先确认跑的是最新分支的 workflow |
| runner 被误判成 amd64 | `x64 Git Bash` 在 `windows-11-arm` 上会把 host 认成 `windows-amd64`。`package.sh` 里有 `RUNNER_ARCH=ARM64` / python 架构的兜底覆盖，不要删 |
| `GREEN_HOST_PLAT` | workflow 按 matrix 注入，用于压住上面的误判；本地手跑没有它，所以别本地跑 |
| 版本号来源 | CI 的安装器版本取 `pyproject.toml`（当前 `0.11.1209`）；本机出包也必须从同一字段读取，不再固定 `0.1.0` |
