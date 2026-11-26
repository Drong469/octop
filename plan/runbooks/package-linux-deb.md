# 打 Linux deb 包

> 适用：Ubuntu 24.04 桌面虚拟机（`ubuntu@192.168.22.130`），源码在 `~/Octop`。下面所有命令都在该虚拟机上跑过，输出取自 2026-11-26 的 `0.11.2601` 一次完整出包。

## 前提

- `dpkg-deb` 1.22.6 及以上（需要 `--root-owner-group`）、`desktop-file-validate`；
- 已有一套绿包 `desktop/portable/release/Octop-portable-linux-<arch>-<版本>.zip`；
- 图标 `desktop/src/build/appicon.png`（512×512）。

## 步骤

版本号按 `0.MM.DDNN` 递增，改完先同步 `uv.lock`，否则绿包里的 `VERSION.txt` 与 deb 的版本会对不上。

```bash
# 1. 在开发机：改版本号并同步锁文件
uv lock

# 2. 同步 pyproject.toml、uv.lock 到虚拟机后，重打绿包（内含嵌入模型）
cd ~/Octop
env UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple \
  bash desktop/portable/package.sh linux-amd64

# 3. 打壳与 tar.gz
cd ~/Octop/desktop/src
wails3 task linux:package VERSION=0.11.2601

# 4. 打 deb（会重新 stage 绿包、重新编译、再打包）
wails3 task linux:package:deb VERSION=0.11.2601

# 5. 只重打 deb（脚本改了、二进制没变时）
bash build/linux/build-deb.sh 0.11.2601 amd64
```

产物都在 `desktop/src/bin/`：

```
metactl_0.11.2601_amd64.deb                     330 MB
元控智能-desktop-linux-amd64-0.11.2601.tar.gz    332 MB
元控智能                                          348 MB（内嵌运行时）
```

## 安装与卸载

```bash
sudo apt install ./metactl_0.11.2601_amd64.deb
gtk-launch metactl                 # 等价于点应用菜单
sudo apt remove metactl
```

实测结果：安装后 `/opt/metactl/metactl`、`/usr/share/applications/metactl.desktop`、`/usr/share/applications/metactl-uninstall.desktop`、`/usr/libexec/metactl-uninstall`、`hicolor/512x512/apps/metactl.png` 就位，dpkg 自动触发菜单与图标缓存刷新；启动后自动登录进主界面，运行时从旧版本升级到包内版本；`apt remove` 删掉程序、两个桌面项、卸载脚本与图标，`~/.metactl` 保留。卸载后 `dpkg -s metactl` 显示 `deinstall ok config-files`，属正常状态（包内没有 conffile，要清记录用 `apt purge`）。

包内自带图形化卸载入口：`/usr/share/applications/metactl-uninstall.desktop`，点它由 `pkexec` 弹系统密码框，再执行 `/usr/libexec/metactl-uninstall`（先结束运行中的实例，再 `apt-get remove -y metactl`）。

## 耗时（本机实测，粗略）

| 步骤 | 耗时 |
|---|---|
| 绿包（含 92 MB 模型） | 约 4 分钟 |
| 壳 + tar.gz | 约 3 分钟 |
| deb（xz 压缩 347 MiB） | 约 3–4 分钟 |
| 只重打 deb | 约 3–4 分钟 |
| 安装 / 卸载 | 各几秒 |

## 踩坑

| 现象 | 原因 | 处理 |
|---|---|---|
| 安装后报 `/` 权限异常 | `mktemp -d` 建的 staging 根目录是 0700，`dpkg-deb` 把这个模式记到 `./` 条目上 | 打包前 `chmod 0755 "$stage"`，已固化在脚本里 |
| `desktop-file-validate` 提示菜单里会重复出现 | `Categories=Utility;Office;` 是两个主类别 | 只留 `Utility;` |
| 桌面项权限是 664 | heredoc 创建的文随 umask | 显式 `chmod 0644` |
| `package:deb` 编译报找不到 embed 文件 | `package` 任务结束后会删 `bundled/portable.zip`，而 `build` 需要它 | 任务里按 `stage:portable → build → deb → 清理` 串行调用，不要用 `deps`（并行） |
| GNOME 顶栏显示 `metactl` 而不是中文名 | Wails 在 `Frameless` 窗口上不调用 `gtk_window_set_title`，标题回退成可执行文件名 | 接受该显示名；改中文安装路径可解决，但会让路径含非 ASCII，未采用 |
| `apt-get install --simulate ./bin/xxx.deb` 报“找不到套件 bin” | 相对路径被当成包名 | 用绝对路径 `"$PWD/bin/xxx.deb"` |
| App Center 里能搜到应用，但没有卸载按钮，还标着“未受沙盒限制” | Ubuntu 24.04 的图形“软件”是 snap-store，只把 snap 当应用管理；deb 归 apt，横幅是它对非 snap 的固定提示 | 用 `apt remove`，或点包内自带的“卸载 元控智能”；`.deb` 文件本身的通用图标也改不了 |

## 我没验证过的

- 在 Ubuntu 24.04 以外的发行版上安装（`Depends` 的包名只在 24.04 上核对过）；
- 通过内部 apt 仓库分发、以及签名（当前只支持本地文件安装）；
- arm64 的 deb（脚本有 `arch` 参数，但没出过包、没有 arm64 机器验证）；
- `apt upgrade` 路径（没有仓库，升级等于再装一次新 deb）。
