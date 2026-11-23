# 测启动耗时

> 目的：给出**可比较**的启动数字。同一个指标在不同条件下能差 3 倍，所以先记条件、再记秒数。

## 1. 先写环境（不写条件的数字不可比）

| 项 | 怎么取 |
|---|---|
| 用的是哪个包 | `%USERPROFILE%\.metactl\portable\VERSION.txt` 的 `octop_version`；必须是**安装版**，开发构建不可信 |
| 火绒是否在跑 | `Get-Process HipsDaemon,HipsMain,HipsTray -ErrorAction SilentlyContinue` |
| Defender 实时防护 | `Get-MpComputerStatus \| Select RealTimeProtectionEnabled,AMRunningMode` |
| 系统开机多久 | `(Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime` |
| 二进制是否第一次出现 | 装完第一次启动、还是已经跑过几次（影响信誉） |
| 缓存冷热 | 是否需要冷态：把绿包复制到**新路径**再测（火绒按路径缓存，旧路径第二次就是热的） |

> `Get-MpComputerStatus` 的 `AntivirusEnabled=False` 只表示没有注册第三方杀软，不代表 Defender 关了。判断有没有第三方杀软要看进程，不能只看安全中心。

## 2. 三个场景

| 场景 | 定义 | 目的 |
|---|---|---|
| S1 首装即启 | 全新 `~/.metactl`，首次解压 | 一次性体验上限 |
| S2 重启后首次 | 系统重启后第一次启动，数据已存在 | **每天都付的那次**，主战场 |
| S3 热重启 | 退出后立即再开 | 上限参照 |

## 3. 方法 A：端到端（壳启动 → 后端可服务）

```powershell
# 按需改 log 路径与端口列表；脚本 1 秒采样、最长 15 分钟
powershell -File .artifacts\boot-monitor-b20-cold.ps1
```

脚本每行输出：`HH:mm:ss.fff shell=<n> created=<壳进程启动时刻> py=<后端进程数> ports=<监听端口>`。

判读：

- **起点**：第一行 `created` 非空 = 壳进程启动时刻。
- **终点**：第一行 `ports` 里出现后端端口（默认 8088，也可能是 8080/8000）= 后端可服务。
- **启动耗时** = 终点 − 起点。

不要用"日志里出现 `portable ready`"当终点：首装是直接解压到最终目录，此时 `packages/` 还在解压，该打点会提前误报。

## 4. 方法 B：分段归因（哪一段慢）

用绿包自带解释器跑探针，`OCTOP_HOME` 必须指向**临时目录**，不要碰真实数据：

```powershell
$env:OCTOP_HOME  = "D:\temp\yk-boot-<date>"     # 空目录或数据副本
$env:OCTOP_GREEN = "$env:USERPROFILE\.metactl\portable"
$env:PROFILE_START = "1"
& "$env:USERPROFILE\.metactl\portable\runtime\python.exe" .artifacts\profile_boot.py
```

输出四行：`IMPORT_SERVER` / `IMPORT_APP_TOTAL` / `START` / `BUILD_APP`。

读法：

- `IMPORT_SERVER` 是冷启最大单块（冷态 18.44s，热态 6s）。**别拿热态数字分析冷启动。**
- 首建数据（DB + migrations + 管理员）只值 0.3s 量级，不是瓶颈。
- 想分离"程序第一次跑"与"文件第一次被读"：同一棵树跑两遍，第二遍接近第一遍说明是首建，差很多说明是首次触碰（防护扫描）。

## 5. 判读规则

1. **三次取中位**，单次结果不作结论。
2. 不同场景之间不可互推：首装 65s、重启后首次 42s、热启 7s 是三个不同的问题。
3. 测完必须回填 §1 的条件；同一指标曾出现 74/97、125.3/178.9、20~42/20~120 三组数值，全部是因为条件没写清。
4. 换了包、换了机器、换了防护状态，基线就要重测，不能沿用。

## 6. 记录模板

```
日期：            包版本（VERSION.txt）：
火绒：运行 / 退出       Defender 实时防护：开 / 关
开机时长：         二进制：首次出现 / 已跑过 N 次
缓存：冷（新路径） / 热

S2 重启后首次：  第1次 __s   第2次 __s   第3次 __s   中位 __s
分段（如做了）： IMPORT_SERVER __s   START __s   BUILD_APP __s
```
