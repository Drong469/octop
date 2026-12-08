# plan

本目录存放 Octop 分支的工程文档。

- 上游官方文档在 `docs/`，本目录的内容不属于上游，同步时不要混入。
- `architecture/` 写现状，`adr/` 写决策（含被否方案），`runbooks/` 写操作步骤。
- `archive/` 是历史记录（按版本分目录），不保证与代码一致，不作为依据。
- `plan/adr/` 的编号与 `docs/adr/` 无关，两套独立，不要交叉引用。决策的身份就是 ADR 编号，全量索引见 `adr/README.md`。

## 从哪开始

- 想了解它现在怎么工作 → `architecture/`
- 想知道某个方案为什么被否 → `adr/`
- 想发版 → `runbooks/`
- 想看本期在做什么 → `v0.1f/001-upstream-port-handoff.md`
- 想看上一期做了什么 → `archive/v0.1d/`（已冻结）
- 想知道某个上游包的坑和要不要升级 → `upstream/`

## 新增文档放哪

| 你写的是 | 放哪 | 例子 |
|---|---|---|
| 一个方案要不要做、为什么 | `adr/` | `003-no-ui-skeleton.md` 放弃了“界面先出” |
| 某块现在怎么工作 | `architecture/` | `startup.md` 的启动链路与实测 |
| 怎么打包、怎么测、怎么发 | `runbooks/` | `build-windows-arm64.md` |
| 一个版本的过程记录（会过期） | 当期目录，结束后进 `archive/`，如 `archive/v0.1c/` | `001-xxx.md` |
| 上游依赖的缺陷与升级评估 | `upstream/` | `2026-11-18-harness-console-decode.md` |

## 版本目录的结项

当期目录冻结、移入 `archive/` 之前逐条核对：

1. 改动清单不留「进行中」：完成或取消二选一，取消写明原因。
2. 每条跨期决策都有 ADR，且「资料：」指向归档后的路径。
3. 本期动过的 `architecture/` 文件与当前代码一致，核对日期改为结项日。
4. `runbooks/` 的耗时与验收值是本期实测，不是从旧版抄的。
5. 全库把 `plan/<当期>/` 改成 `plan/archive/<当期>/`，目录 README 标题加「（已冻结）」与冻结日期。

四条硬规则：

- **一个事实只写一处**，其他地方引用它。
- **不写会过期的状态**（“待提交”“中间稿”“产物在 b16”），那是 git log 的事。
- **被否的方案必须留下**，写进 ADR 的「理由」和「什么情况下重开」。
- **引用代码位置写「文件路径 + 函数名」**，行号只当快照。函数会被挪、行号会漂移，写死行号的文档半年后就是错的；确需指出具体几行时，附上核对日期说明它只描述当时。

```text
✅ infra/agents/providers/reasoning.py::reasoning_request_parameters
⚠️ reasoning.py:181-185（2026-11-05 核对）—— 只用于“当时读到的是这样”
```

## 与上游的关系

依赖由 `uv.lock` 锁定（打包走 `uv export --frozen`），上游发版不会自动影响我们。
`uv lock --upgrade` 需单独评估，不要随手跑——它会引入一整批未经测试的新版本。

### 改依赖或版本号时

`uv.lock` 会记录 octop 自身的版本，所以每次改 `pyproject.toml` 的 `version` 都要同步一次：

```powershell
$env:UV_DEFAULT_INDEX = 'https://pypi.org/simple'   # 必须覆盖，见下
uv lock
git diff --stat uv.lock                             # 期望只有 1 行变化
Remove-Item Env:\UV_DEFAULT_INDEX
```

**不要在 `UV_DEFAULT_INDEX` 指向镜像的环境里直接跑 `uv lock`**：它会把 lock 里所有包的下载地址
从 `pypi.org` 换成镜像域名，一次改动 3000+ 行，review 时根本看不出来，但会让 CI 和客户机器
拉到错误的源。

`--locked` / `uv lock --check` 在本项目**不可用**：它们分不清「依赖变了」和「只是 version 字段
变了」，每次 bump 版本都会假报错。打包继续用 `--frozen`。

代码保留 `upstream` remote（`TencentCloud/Octop`），但**不做 `merge`**：

- 两边产品定位已不同，2026-10-29 时已有 205 个文件分叉（品牌、UI、打包链路、单用户登录）
- 每季度 `git fetch upstream` 看一次，只 `cherry-pick` 四类提交：安全漏洞、认证权限、依赖升级、数据损坏修复
- 摘不动就放弃，不影响主线。只摘“点状”修复，不追上游重构。
