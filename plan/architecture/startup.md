# 启动链路

> 最后核对：2026-12-10（阶段一 S1～S3 与阶段二 S4～S7 已合入；`v0.1f` 实测见 §1.1）。文中数字均标了测法，**不同条件之间不可比**。

## 1. 三个场景，三个数（历史 `b20` 基线）

| 场景 | 后端就绪 | 测法 |
|---|---|---|
| 进程退出后再开（热） | **9.9s** | 本机安装版，`boot-ab-zip.log` 时间戳 |
| 开机 5 分钟后启动 | **33.5s** | 本机安装版，`boot-cold-startup.log` |
| 开机 2 分钟后启动 | **49.9s** | 本机安装版，`boot-monitor-b20-cold.log` |

同一份代码、同一台机器，从 49.9s 到 9.9s 的差异全部来自"系统刚起来"与"文件第一次被读"，不是代码变化。

> **对外只引用 33.5s**（真机、开机 5 分钟后那次）。§3 的 41.78s 是副本冷态、只用于分阶段归因，不与真机数字混用、不对外引用。

### 1.1 `v0.1f` 端到端实测演进（2026-12-10，无火绒 / 仅 Defender，安装包口径）

| 版本 | 说明 | 安装耗时 | 首次启动（含首次解压） | 安装 + 首启合计 | 热启动 |
|---|---|---|---|---|---|
| `0.12.0801` | 003 优化前基线 | `48.29s` | `74.54s` | **`122.83s`** | — |
| `0.12.1001` | 阶段一（S1～S3） | `50.50s` | `58.00s` | **`108.50s`** | `8s` |
| **`0.12.1002`** | **阶段二（S4～S7）** | **`2～3s`** | **`35.00s`** | **`37～38s`** | **`8s`** |

## 2. 端到端时序

壳侧（`desktop/src/main.go`）：

```
窗口创建，URL = "/"            ← 加载壳内 splash（assets/，约 240KB）
└─ boot()
   ├─ ensurePortable           ← 首次安装时解压绿包（安装期 tar，见 packaging.md）
   ├─ 单实例检查                ← 已有实例则唤醒它并退出
   ├─ chooseFreePort(8088)     ← 探测空闲端口
   ├─ startOctop               ← 起 runtime/python.exe launch.py
   ├─ waitHealth(base, 5min)   ← 轮询后端 /api/health
   └─ showDashboard(base)
      ├─ waitWebviewReady(2.5s) ← 就绪握手立即放行（0ms～2.5s 兜底）
      └─ window.SetURL(base)    ← 换成后端托管的 dashboard
```

后端侧（`launch.py` → `OctopServer.start()` → `build_app()`）：见下一节的分段。

**用户在整个过程中只看得到 splash**，直到 `SetURL` 那一刻界面才出现——这也是「界面先出」方案想解决、最终被否决的点（见 ADR `003-no-ui-skeleton`）。

## 3. 冷启分阶段（41.78s，**归因用，不对外引用**）

测法：绿包副本 + 新路径（触发杀软重新扫描），2026-10-27。

| 阶段 | 耗时 | 文件打开次数 | 其中在 modules.zip 内 |
|---|---|---|---|
| `import octop.infra.server` | 18.44s | 7,646 | 5,587 |
| `OctopServer.start()` | 18.87s | 2,600 | 1,012 |
| ├ `subagent_catalog.refresh` | 8.84s | — | — |
| ├ `_boot_runtime` | 9.55s | — | — |
| └ 专家库 + DB + migrations | 0.25s | — | — |
| `build_app()`（63 条路由） | 3.96s | 497 | 246 |
| **到就绪** | **41.78s** | 10,743 | 6,845 |

读法：

- 这三个数字全是"第一次从磁盘读"的成本，`import` 热态只要 6s。**拿热态的 6s 分析冷启会低估 12s。**
- zip 已吸收 6,845 / 10,743 次读取；剩下的 3,898 次主要在 `octop/infra`（833）、`runtime/Lib`（330），以及没进 zip 的第三方包（`docx` 94、`numpy` 82、`botocore` 73）。
- 首建数据几乎不花钱（专家库 + DB + migrations 合计 0.25s）。"首启慢是因为建库"是错的。

## 4. 什么在决定耗时

**按文件计费的防护扫描。** 同一份代码，火绒运行与否能让 import 从 4.05s 变成 29.43s（重启后首次）、93.67s（火绒自己刚重启）；冷读本身只值 5.7s。单价随防护状态剧烈波动（火绒稳定期约 4.5ms/模块，刚启动时约 21ms/模块）。

由此得到三条判断规则：

1. 优化必须落在**减少启动期触碰的文件数**上；改启动顺序（O4）不影响 import 段，因为 import 发生在能监听之前。
2. **开发构建的测量不可信**：未签名的新构建会让它拉起的子进程一并被罚（同名 tar.exe 在开发壳下 157s、安装版下 51s）。
3. 同一指标必须**同条件三次取中位**；单次结果不作结论。

## 5. 不变量

- `packages/modules.zip` 在 `sys.path` 里的位置：**领先 `packages/`、落后 runtime 自带 site-packages**。插到最前会让 `typing_extensions` 版本倒挂。
- 数据根是 `~/.metactl`：壳在 `boot()` 里先 `migrateHome`（旧 `~/.octop` 整体改名，失败转复制并排除 `portable`）再 `ensurePortable`，见 ADR 010。
- 磁盘上的 `.py` 默认保留：子进程、CLI、agent 现场生成的脚本都从磁盘 import（仅 `lark_oapi` 作为纯飞书 SDK 归档至 `packages/lark_oapi.zip` + `.pth` 定向豁免，见 003 S6）。
- 壳等后端就绪的唯一判据是 `/api/health` 可访问；端口写入 `~/.metactl/desktop-port`。
- `waitHealth` 超时 5 分钟、`showDashboard` 使用 `waitWebviewReady(2.5s)` 就绪握手（最多兜底 2.5s），改任一处都要重新跑测量。

## 6. 埋点与已知误报

| 观测点 | 可信度 |
|---|---|
| `desktop-port` 文件写入 | 后端就绪的可靠信号 |
| 后端首条日志 | 只代表进程起来了，不代表能服务 |
| 日志里的 `portable ready` | **会提前误报**：首装直接解压到最终目录，此时 `packages/` 还在解压 |
| 壳内 splash 消失 | 等于 `SetURL` 已执行，由 WebView2 就绪握手触发 |

测量步骤与判读口径见 `plan/runbooks/measure-startup.md`。
