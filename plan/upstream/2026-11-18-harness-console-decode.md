# `octop-harness`：子进程中文输出被吞

**发现日期：** 2026-11-18（在 0.11.1801 的功能验收里发现）
**影响包：** `octop-harness`（我们 pin `==1.0.2`）
**上游修复：** `1.0.5` 起
**与本仓库代码的关系：** 无关。本仓库没有任何代码参与子进程输出的捕获与解码。

## 现象

智能体用 `officecli` 生成 Word 文档时，工具调用显示成功、文档也生成了，但**命令的标准输出是空的**；同样命令在人工终端里跑是正常的。表现是"指令被吞掉"，不报错、退出码 0。

受影响的不是中文本身，而是**写出 UTF-8 字节的子进程**：

| 试验 | 输出方实际编码 | 结果 |
|---|---|---|
| `echo 你好世界` | cmd 内建，控制台代码页 936 | 正常 |
| `python -c "print('中文')"` | 未设 `PYTHONIOENCODING` 时 = 936 | 正常 |
| `python -c "sys.stdout.buffer.write('中文'.encode('utf-8'))"` | UTF-8 | 无输出 |
| 同上但 `.encode('gbk')` | GBK | 正常 |
| `b'hello ' + '中文'.encode('utf-8') + b' bye'` | 混合 | 整段消失（含 ASCII 部分） |
| `officecli` | UTF-8 | 无输出 |

## 根因

`octop_harness/backends/local_shell.py::LocalShellBackend.execute`（2026-11-18 核对，`1.0.2` 中约 298 行）这样调用：

```python
subprocess.run(command, shell=True, capture_output=True, text=True, ...)
```

`text=True` 不带 `encoding` 时，Python 用 `locale.getpreferredencoding(False)` 解码，本机是 **cp936**。子进程写出 UTF-8 字节即触发 `UnicodeDecodeError`。

上游 `1.0.5` 的 docstring 说明了为什么是"静默"而不是报错：

> On Windows the mismatch raises inside `subprocess`'s pipe reader thread, where the exception is swallowed: the caller only sees `stdout=None` with exit code 0, so the command's output silently becomes `<no output>`.

实测确认本机默认编码：

```text
python -c "import locale; print(locale.getpreferredencoding(False))"   → cp936
$env:PYTHONUTF8=1 后                                                     → utf-8
```

## 上游修复

新增 `octop_harness/backends/local_shell.py::decode_child_output`，不再传 `text=True`，改为显式解码：

```python
for encoding in ("utf-8", locale.getpreferredencoding(False), "gbk"):
    try:
        return data.decode(encoding)
    except (UnicodeDecodeError, LookupError):
        continue
return data.decode("utf-8", errors="replace")
```

即 UTF-8 → 本机代码页 → GBK → 替换字符，永不抛异常。既不误伤 `cmd` 内建的 GBK 输出，也能正确解 UTF-8。

## 版本考古（逐版下载 wheel 校验 `local_shell.py`）

| 版本 | 子进程调用 | 结论 |
|---|---|---|
| 1.0.2（我们当前） | `text=True` | 有缺陷 |
| 1.0.3 / 1.0.4 | `text=True` | 有缺陷 |
| **1.0.5** | `decode_child_output()` | **首次修复** |
| 1.0.6 ~ 1.0.11 | 与 1.0.5 逐行一致 | 已修复 |
| 1.0.11（当时最新） | 同上 | 已修复 |

## 三个选项与代价

| 方案 | 做法 | 代价 |
|---|---|---|
| **升级 pin 到 1.0.5** | 改 `pyproject.toml` 的 `octop-harness[all]==` 并 `uv lock` | 1.0.2→1.0.5 有 3 个小版本的未知变更，需跑全量测试与一次实机冒烟；另外三个内部包不约束 harness 运行时版本（`octop-gateway` 只在 dev/examples extras 里要），不必连带升级 |
| 升级到 1.0.11 | 同上，跳 9 个版本 | 修复内容与 1.0.5 相同，多出的变更面更大，收益不明 |
| 打包期打补丁 | 在 staging 的 `packages/octop_harness/backends/local_shell.py` 上改 | `ensurePortable` 每次升级整体替换 `packages/`，补丁必须在每次打包时重打，且要排在预编译与 `modules.zip` 之前；属长期维护负担 |
| 不处理 | 智能体侧自己绕：把输出重定向到文件再读，或用 `subprocess.run(..., capture_output=True)` 中转 | 每次遇到 UTF-8 输出的工具都要绕，且**新智能体不会知道**这个坑 |

## 评估要点（升级前要看的）

1. 全量单测（`pytest tests/unit`）是否只有既有红。
2. 一次实机冒烟：新建智能体、跑 shell 工具、跑一次带中文输出的命令。
3. `uv.lock` 变化是否只有 harness 相关几行（`UV_DEFAULT_INDEX` 必须指向 `pypi.org`，否则会把全仓库下载地址换成镜像）。
4. 升级后确认 `decode_child_output` 真的在我们的运行时里生效（`packages\octop_harness\backends\local_shell.py` 搜函数名），而不是被旧 dist-info 覆盖。

## 落地：harness 1.0.5 + memory 1.0.2（0.11.1803）

选了「升级 pin 到 1.0.5」，但**不能只升一个包**：上游从 1.0.5 起把 `octop-memory` 的下限提到 `>=1.0.2`（1.0.11 提到 `>=1.0.5`），而 `octop-memory` 对 harness/gateway/browser 没有反向约束，是叶子包。

两者是配套的，不是巧合：harness 1.0.5 的 `middleware/model_retry.py` 在重试耗尽时给消息打 `response_metadata["octop_runtime_error"] = True`，memory 1.0.2 新增的 `domain/retention.py::is_runtime_error` 才认这个标记，以此拒绝把「模型调用失败」的合成回复抽取成长期记忆（用户手动保存或批准的候选按 provenance 豁免）。只升其一，标记与消费者对不上。

为什么不上 1.0.11：修复内容与 1.0.5 逐行一致，却要多带 memory 到 1.0.5、多跨 6 个小版本，对这个问题没有额外收益。「追平上游」是另一件事。

落地时的实测结论：

- **API 层是纯增量**：逐模块 AST 对比 1.0.2 → 1.0.5，无删除模块、无删除公开名，只新增 `decision/*`、`middleware/{model_retry,mcp_tool_error,decision}.py`、`mcp_client.py`、`memory/policy.py`、三个 `web_search` provider。我们 60 处 `octop_harness` 导入一个都没改。
- **行为变化三处**：shell 输出解码（即本修复）；MCP 工具错误改由 `McpToolErrorMiddleware` 无条件包装（报错变成工具消息而非中断）；harness 的模型重试默认 `model_retry_enabled=True`，但 `infra/agents/manager.py` 里会显式置 False 并挂自己的 `ModelRetryMiddleware`，因此不会双重重试。
- **memory 1.0.2 的主要改动**：`locked_sqlite_operation` 把整段 SQL 操作串行化并在失败时回滚（并发稳定性）；retention 三件套（运行时错误不入库、`USER.md`/`MEMORY.md` 对账）；Postgres 连接池独立成模块。**无 DDL 变更**，既有知识库不需要迁移。
- **回归守卫**：`tests/unit/test_harness_child_output.py` 直接断言 `decode_child_output` 对 UTF-8 / GBK / 混合 / 不可解字节的行为。1.0.2 里没有这个函数，用例会直接失败，所以将来误降版本不会静默通过。

## 关联

- 当期发布：`plan/archive/v0.1c/009-brand-path-rename.md`（数据根改名）。发现该问题时正在验收 009，两者无因果关系。
- 上游版本约束写在 `pyproject.toml` 的 dependencies 段，升级规则见 `plan/README.md` 的「与上游的关系」。
