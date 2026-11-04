# 002 · Windows 上技能包无法挂载

**状态：** 已修复（2026-11-03）
**关联：** R12 · ADR 005；上游仓库（`octop_harness` 包）PR #120 引入校验、#1164 定义宿主根判定

## 背景

Windows 单机部署下，从技能市场下载技能包后，在「技能包」页启用报 `SKILL_PACKAGE_BACKEND_UNSUPPORTED`：提示存储根目录须为 `/` 或专家工作区根目录，而专家的实际配置是 `root_dir = "C:/"`。

## 一句话

这是上游的 Windows 缺陷，两层叠加：一层把盘符根挡在校验外，另一层即使放行也会在路径解析时抛错；本地按「盘符根可用 + 传虚拟路径」修复。

## 现象

- 专家 `57NAD9` 的 backend：`{"type": "local_shell", "virtual_mode": true, "root_dir": "C:/"}`
- 工作区：`C:\Users\<user>\.octop\agents\57NAD9`
- 技能包目录：`C:\Users\<user>\.octop\skill_packages\<id>\skills`
- 启用技能包时前端提示「存储根目录须为 / 或专家的工作区根目录」

## 根因（两层）

### 第 1 层：校验只认字面 `/`

`infra/agents/manager.py` 的 `_backend_supports_host_skill_packages` 原实现：

```python
if root_dir == "/":
    return True
return Path(root_dir).resolve() == Path(workspace_dir).resolve()
```

`C:/` 两个分支都不满足。而同项目的 `infra/agents/workspace/dir.py` 用 `is_host_root_sentinel` 把 `C:/`、`D:`、`C:\` 都定义为「宿主根」（等价 POSIX `/`）——两处定义不一致。

### 第 2 层：路径只认 `/` 开头

`octop_harness/backends/workspace.py` 的路径规则：只有 `/` 开头的字符串算绝对路径，其余按相对路径拼到 `workspace_dir` 下。因此 Windows 的 `C:\...` 被当成相对路径，拼接后逃出工作区，抛 `PermissionError`。

实测（`root_dir="C:/"` 与 `root_dir=<workspace>` 两种配置）：

```text
skill_paths ERROR PermissionError: path 'C:\\Users\\...\\skill_packages\\demo\\skills' is outside workspace C:\Users\...\agents\57NAD9
```

结论：原实现在 Windows 上从未真正工作。校验拦下 `C:/` 属于「拦错地方」——默认的 workspace root 配置能过校验，但运行到 `skill_paths` 就会抛错。

### 判定：是遗漏，不是有意设计

| 判断 | 依据 |
|---|---|
| 「只支持本地 backend」是有意设计 | 远程/COS 无法挂载本地宿主路径，合理 |
| 「只认 `/` 或 workspace」是遗漏 | `dir.py` 明确把盘符根当宿主根；校验函数的注释自述「两种都是本地宿主 backend，都能挂载绝对 skills_dir」，与实现不一致 |
| 上游状态 | 1.0.2b7（2026-10-12）仍是原实现，未修 |

## 修复

不做 harness 侧改动（上游包），只在 Octop 侧两处收口。

### 1. 路径表达：`dir.py` 新增 `backend_virtual_path()`

把宿主绝对路径改写成 backend 可见形式——相对 `root_dir` 的 `/` 路径：

```text
C:\Users\<user>\.octop\skill_packages\demo\skills  →  /Users/<user>/.octop/skill_packages/demo/skills
```

判定只有一条：**技能包目录必须在 `root_dir` 之下**。跨盘、或与 root 无包含关系时返回 `None`。`is_host_root_sentinel` 同时从私有提升为公开，供校验复用。

### 2. 校验与配置：`manager.py`

| 位置 | 改动 |
|---|---|
| `_backend_supports_host_skill_packages` | 新增 `package_roots` 参数，逐个判断包目录能否用 `backend_virtual_path` 表达；不传时退回「宿主根或 workspace」的形状判断 |
| `_skill_package_roots`（新增） | 由 package id 解析出宿主目录，供校验与配置共用 |
| `_skill_package_dirs_for_harness`（新增） | 把宿主目录转成虚拟路径，`sync_skill_package_dirs` 与 `_build_harness_config` 改用它 |
| `persist_skill_package_ids` | 校验时传入实际包目录 |

## 行为变化

| 配置 | 修复前 | 修复后 |
|---|---|---|
| `root_dir = C:/`，包在 C 盘 | 校验拒绝（提示误导） | 正常挂载 |
| `root_dir = C:/Users/<user>/.octop`（包的祖先） | 校验拒绝 | 正常挂载 |
| `root_dir = C:/`，包在 D 盘 | 校验拒绝 | 仍拒绝（跨盘不可表达） |
| `root_dir = C:/ABC`（与包无包含关系） | 校验拒绝 | 仍拒绝 |
| `root_dir = <workspace>`（Windows 默认） | 校验通过，运行时抛 `PermissionError` | 明确拒绝（包在工作区外） |
| POSIX `root_dir = /` | 可用 | 可用（路径形式不变） |

也就是说，根目录不必是整盘：家目录、`~/.octop` 这类包含技能包的目录都行，收窄了 agent 的可见范围。前端提示语同步改为引导语：「技能包位于专家工作区之外……请把存储根目录设为盘符根（如 C:/，需与技能包同一磁盘）或 /」。

## 验证

| 检查 | 结果 |
|---|---|
| `tests/unit/agents/test_skill_package_backend.py`（新增 7 条） | 修复前 ImportError / 断言失败，修复后全过 |
| `tests/unit/agents/test_agent_skill_packages.py`（改 3 条） | 断言由「skills_dir 等于宿主路径」改为「harness 能把条目还原成真实目录」 |
| `pytest tests/unit/agents tests/unit/backend` | 794 passed, 7 skipped |
| harness 实测 | `/Users/<user>/.octop/skill_packages/demo/skills` → `C:\Users\<user>\.octop\skill_packages\demo\skills`，路径完全一致 |
| 四种根目录实测（真实包 `TF6KBJ`） | `C:\Users\<user>\.octop` → True；`C:/` → True；`E:/` → False；`C:/ABC` → False |

## 部署坑：绿包的 unchecked pyc

修复后用户复测仍报同样的错，原因不在代码本身：`packages/octop/**/__pycache__/*.pyc` 是 **hash-based + `check_source=False`**（打包时按 `unchecked-hash` 预编译）。Python 加载时**不校验源文件**，所以只覆盖磁盘上的 `.py` 不生效。

验证方式：

```python
struct.unpack("<II", pyc.read_bytes()[:8])  # flags & 0x01 = 1, flags & 0x02 = 0
```

同一原因导致 R6 的「主动关心默认关闭」也从未真正生效——日志里新建专家仍打印 `scheduled (default enabled unless opted out)`。

处理：覆盖 `.py` 后删除对应模块的 `__pycache__/*.pyc`，Python 会重新编译成 mtime 校验模式（`flags=0`），之后同一模块再改就能正常失效。

本次删了四个：`agents/manager`、`agents/workspace/dir`、`proactive/scheduler`、`db/repos/proactive_care_config`。

## 遗留

- **上游未修**：`manager.py` 是我们打过补丁的上游文件，将来同步上游会冲突，需要保留本地版本。
- **`cfg["skills"]` 未处理**：用户自定义的技能目录走同一个 `skills_dir`，同样需要虚拟路径转换，本次未动。
- **默认根目录不再能挂载**：Windows 默认 backend 是 workspace-scoped，用户需先改根目录。若产品上不想暴露这个设置，需要另做一个「技能包目录复制进工作区」的方案。
- **可以给上游提**：三行代码位置 + 一个复现条件（Windows、`root_dir=C:/`、挂任意技能包报 `SKILL_PACKAGE_BACKEND_UNSUPPORTED`）。
