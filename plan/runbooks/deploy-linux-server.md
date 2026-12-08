# 在 Linux 服务器上部署元控智能服务端

> 本文记录 2026-11-24 在 Ubuntu 24.04 虚拟机上实测通过的步骤与输出。
> **这不是生产部署手册**：验证环境是 VMware 虚拟机 + 单机 SQLite + 工作组模式，
> 真实服务器的域名、TLS、systemd 常驻、域认证都还没做（见 §9）。
> 每次照此执行后回填实测值，数字会漂。

## 0. 前提

| 项 | 要求 | 已验证的值 |
|---|---|---|
| 系统 | Ubuntu 24.04 LTS（Python 3.12 与开发机一致） | Ubuntu 24.04.3 LTS |
| Python | 3.12.x，系统自带即可 | 3.12.3 |
| 磁盘 | `/` 至少 15 GB | 19 GB，装完用 7.7 GB |
| 内存 | 4 GB 够启动 | 4 GB（实占 476 MB 空闲时） |
| 网络 | 能到 pypi（走镜像更快）；**不要求能到 GitHub** | GitHub 实测仅 ~22 KB/s |

不要选 Ubuntu 26.04：自带 Python 3.14，依赖轮子不全，会引入环境变量。

## 1. 装系统级依赖

```bash
sudo apt update
sudo apt install -y python3-pip python3.12-venv
```

## 2. 装 uv

**不要用官方安装脚本**（`curl -LsSf https://astral.sh/uv/install.sh | sh`）：它从 GitHub 下载二进制，
本环境实测 22 KB/s，等不起。走 PyPI 镜像：

```bash
sudo pip3 install uv -i https://pypi.tuna.tsinghua.edu.cn/simple --break-system-packages
uv --version     # 实测 0.13.9
```

`--break-system-packages` 是必需的：Ubuntu 24.04 遵循 PEP 668，系统 Python 被标记为外部管理。

## 3. 拿到代码

仓库是私有仓库，服务器上没有凭据，`git clone` 会失败：

```
fatal: could not read Username for 'https://gitee.com': No such device or address
```

在当前阶段的做法是从开发机导出跟踪文件再传：

```powershell
# 开发机
git archive --format=tar HEAD -o "$env:TEMP\octop-src.tar" src pyproject.toml uv.lock README.md
scp "$env:TEMP\octop-src.tar" <user>@<host>:~/octop-src.tar
```

```bash
# 服务器
mkdir -p ~/octop && tar -xf ~/octop-src.tar -C ~/octop && rm -f ~/octop-src.tar
```

实测：21 MB tar，解出 25 MB。

**前端产物不在仓库里**（`src/octop/dashboard` 被 gitignore），必须单独传一份构建结果，否则浏览器打开是 404：

```powershell
tar -cf "$env:TEMP\octop-dash.tar" -C src/octop dashboard
scp "$env:TEMP\octop-dash.tar" <user>@<host>:~/dash.tar
```

```bash
cd ~/octop/src/octop && tar -xf ~/dash.tar && rm -f ~/dash.tar   # 实测 25 MB / 423 个文件
```

长期做法应该是打一个 wheel 或离线安装包，不要手工拼目录。

## 4. 装依赖

```bash
cd ~/octop
UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple uv sync
```

实测：约 90 秒，`.venv` 754 MB，所有 C 扩展（`onnxruntime` / `cryptography` / `argon2-cffi`）
都有预编译轮子，**没有触发本地编译**，因此不需要 `build-essential`。

`uv sync` 是幂等的：中断后重跑同一条命令即可，已下载的包在 `~/.cache/uv` 里不会重下。
不要为了“重装干净”删掉 `uv.lock`——那会解析出另一套版本组合。

### 不要用 `scripts/install.sh --from-source`

仓库里自带 `scripts/install.sh`（装到 `~/.metactl/venv` 并把 `octop` 链进 PATH），但它内部执行的是
`uv pip install <目录>[browser]`，**不读 `uv.lock`**。实测两次都卡死：

- 第一次在 `httptools==0.9.0` 上失败，URL 是 `files.pythonhosted.org`；
- 第二次在 `oss2` 上卡住，`ss -tnp` 能看到 uv 连着 Fastly CDN（151.101.x.x:443），
  即镜像里的文件 302 回了 PyPI 官方源，5 次重试耗尽。

同样的依赖树用 `uv sync` 90 秒装完。差别就是 lock 文件——它锁定了有国内镜像副本的版本。
`--mirror` 参数救不了这个问题，因为决定 URL 的是依赖解析结果，不是镜像地址。

真要走“一条命令部署”，正确做法是打一个**离线 wheel 集合**，而不是让客户机器现场解析依赖。

## 5. 启动

```bash
cd ~/octop
nohup env OCTOP_BIND_HOST=0.0.0.0 .venv/bin/octop run > ~/run.log 2>&1 &
```

**`OCTOP_BIND_HOST=0.0.0.0` 不能省**：默认只绑 `127.0.0.1`，服务器外面访问不到。
也可以用 `--host 0.0.0.0`，但 CLI 参数会被持久化进 `config.json`，env 方式不改配置文件。

默认端口 8088。`octop run --help` 里写明优先级：
CLI 参数 > `OCTOP_BIND_HOST` / `OCTOP_PORT` > `~/.octop/config.json` > 内置默认值。

## 6. 首次初始化

首次启动会在控制台打印一次性引导密码，并写入 `~/login.txt`：

```
INFO:     Uvicorn running on http://0.0.0.0:8088
```

此时代码层面数据库为空，`GET /api/health` 返回：

```json
{"ok":true,"db":false,"users_loaded":0,"agents_running":0}
```

浏览器打开 `http://<host>:8088`，粘贴密码，走完五步向导（验证密码 → 数据库 → 管理员 → 模型 → 完成）。
完成后：

```json
{"ok":true,"db":true,"users_loaded":1,"agents_running":1}
```

数据落在 `~/.metactl`（`metactl.db` / `config.json` / `agents/`），品牌改名在 Linux 上同样生效。

模型那一步可以先填占位地址，不影响部署验证。

## 7. 验收清单

| 检查 | 命令 | 期望 |
|---|---|---|
| 服务存活 | `ss -ltnp \| grep 8088` | 监听 `0.0.0.0:8088` |
| 健康接口 | `curl -s http://127.0.0.1:8088/api/health` | `ok:true, db:true, users_loaded:1` |
| 外部可达 | 开发机浏览器打开 `http://<host>:8088` | 进入主界面 |
| 前端产物 | 首页返回 200 且长度约 11 KB | 不是 404 |
| 数据根 | `ls ~/.metactl` | 有 `metactl.db` 与 `config.json` |

## 8. Samba 共享目录（仅为共享知识库预留，功能尚未实现）

服务器侧：

```bash
sudo apt install -y samba
sudo mkdir -p /srv/kb && sudo chown <user>:<user> /srv/kb
# 在 /etc/samba/smb.conf 末尾追加共享段，见 plan/archive/v0.1d/001 的实测配置
printf '<pwd>\n<pwd>\n' | script -qc 'sudo smbpasswd -a -s <user>' /dev/null
sudo systemctl restart smbd
```

`smbpasswd -a -s` 必须有伪终端，直接管道会报 `Unable to get new password`；
用 `script -qc` 包一层可以绕过。

客户端（Windows）：

```powershell
net use "\\<host>\kb" /user:<user> <pwd>
Get-ChildItem "\\<host>\kb"
```

实测：

- 工作组模式下输一次凭据即可，不需要域；
- **中文文件名无乱码**，Ubuntu 默认 `unix charset = UTF-8`，不需要额外配置；
- `smbd` 默认监听 445；`ufw` 在这台 VM 上是 `inactive`，真实服务器要放行 445。

## 9. 还没验证的

| 项 | 状态 |
|---|---|
| systemd 常驻 / 开机自启 | **没跑过**。`src/octop/infra/setup/service.py` 已实现 systemd 与 launchd 两种模式（user / system scope、linger、NOFILE drop-in），但从未在真机执行 |
| TLS / 自签证书 | 没跑过。`octop run --ssl` 存在，未验证 |
| PostgreSQL | 没跑过，验证环境是 SQLite |
| 域（AD）环境下的 SMB | 没跑过，只验证了工作组模式 |
| 域名 + 反向代理 | 没跑过 |
| arm64 服务器 | 没跑过 |
| 多用户并发 | 没跑过，验证环境只有一个账号 |
| 从零离线安装（无外网） | 没做过。这是客户内网的必然场景，目前只能靠镜像源，真离线需要预置 wheel |

## 10. 踩过的坑

| 坑 | 现象 | 处置 |
|---|---|---|
| 默认绑 127.0.0.1 | 服务器本机能访问，外部访问不到 | 启动加 `OCTOP_BIND_HOST=0.0.0.0` |
| 用 uv 官方脚本装 | 从 GitHub 下载，本环境 22 KB/s，等到超时 | 改用 `pip3 install uv` 走镜像 |
| `git clone` 私有仓库 | `could not read Username` | 用 `git archive` + `scp` 传源码 |
| 漏传前端产物 | 首页 404，接口正常 | 单独传 `src/octop/dashboard` |
| 服务器模式期望“开箱即用” | 首次访问被要求输引导密码、走五步向导 | 这是服务器形态的固有代价：共享实例必须有人做第一次初始化。桌面版没有此问题（自动建库、自动建 admin） |
| `smbpasswd -s` 直接管道 | `Unable to get new password` | 用 `script -qc` 提供伪终端 |
| 端口被旧进程占用 | `address already in use` | 先 `pkill octop` 并确认 `ss` 里没有 8088 |
| 通过 ssh 直接跑 `sudo` | `sudo: a terminal is required` / `no tty present` | 配 NOPASSWD，或 `ssh -t` 进交互 shell 再执行 |
| 从 Windows 传 shell 脚本 | `set: pipefail: invalid option name` | 文件是 CRLF，bash 把 `\r` 当成参数。传完先 `sed -i 's/\r//g'`，或打包时用 `git archive` 而不是直接 `tar` 工作区 |
| 用 `install.sh --from-source` 装依赖 | 在 `httptools` / `oss2` 上反复超时 | 它不读 `uv.lock`，解析出的版本没有国内镜像副本。改用 `uv sync`，见 §4 |
