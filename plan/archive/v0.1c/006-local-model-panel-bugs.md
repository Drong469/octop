# 006 · 本地模型面板的四处缺陷

**状态：** 已修复（2026-11-09）
**关联：** `8144d9f6`（模型设置内联化，2026-10-19，B1 自此存在）；`4b649490`（本地运行时改为大卡片，2026-11-06，让 B1 暴露在本地 tab 的正向路径上）；R29 内置嵌入模型；`002-skill-package-windows.md` 的 unchecked pyc 坑（本次不涉及）

## 背景

b24 实机验收本地模型功能时，两处界面数据对不上：知识库页把 `BAAI/bge-small-zh-v1.5` 标为「内置」（R29 随包下发的权重），模型管理页的 ONNX 行却把同一个模型标成「未下载」；同一页面里 Ollama 行也看不到本机已拉取的 `qwen2.5:1.5b`，只有预设自带的 `llama3` / `mistral`。

## 一句话

一个硬伤加三处历史遗留：编辑面板的可见性判定漏了 inline 模式，本地模型的列表、目录、轮询因此全部不加载；剩下三处是「能不能用」与「能不能删」的语义错配、预设塞入示例模型、失败被静默吞掉。

## 现象

| 场景 | 表现 |
|---|---|
| 模型管理 → ONNX → 管理模型 | 三个模型全部「未下载」，启用开关不可用，测试连接被拦 |
| 模型管理 → Ollama → 本地已下载模型 | 区域为空，只有下载目录输入框与「模型下载目录」的应用按钮（该按钮恒为禁用态） |
| 知识库 → 选择向量模型 | 同一模型显示「内置 · 约 92 MB」，可正常使用 |

后端数据是通的，直接调接口可证：

```text
GET /api/ollama-models → 200
[{"name":"qwen2.5:1.5b","size":1117322401,"digest":"0a335566...","modified_at":"2026-10-10T15:15:46"}]
```

## 根因

### B1 · 编辑面板的可见性判定漏了 inline（硬伤）

`ProviderConfigModal` 的 Ollama 数据加载与下载状态刷新都只看 `open`：

```tsx
// dashboard/src/pages/Settings/Models/components/modals/ProviderConfigModal.tsx
// :281
useEffect(() => {
  if (!open || !isOllama) return;
  ...
// :618
useEffect(() => {
  if (!open) return;
  if (isOllama || isOnnx) void refreshDownloadedIds();
```

`8144d9f6`（2026-10-19）把配置面板改为页内内联，`index.tsx:397-400` 只传 `inline`、不传 `open`，而 `open` 默认值为 `false`；这两个 effect 的守卫是上游首版就有的写法（`748d998c`），内联化之后便再也进不去。`4b649490` 把本地运行时提到独立 tab，使这条路径成为本地配置的常规入口，缺陷随之可见。两个 effect 都在第一行返回，连带三个后果：

| 未执行 | 界面表现 |
|---|---|
| `fetchOllamaModels()` | 「本地已下载模型」永远为空 |
| `ollamaModelApi.getService()` | 模型下载目录回填为空、「应用」按钮恒禁用 |
| `refreshDownloadedIds()` | ONNX 与 Ollama 的所有模型条目恒显示「未下载」 |

同一文件 `:670` 的写法是对的（`if (!open && !inline) return;`），只有这两处漏了。

连带影响：`downloadedIds` 恒为空数组，`ModelListEditor.tsx:508` 的 `enableLocked` 恒为真，`:842` 的测试连接被 `downloadedIds.includes(modelId)` 拦下。

### B2 · 「能不能用」与「能不能删」用了同一个字段

修好 B1 之后，ONNX 内置模型仍会被判成「未下载」，因为后端同一个 payload 里并存两个概念：

```python
# src/octop/infra/agents/providers/onnx_service.py
def is_model_downloaded(m): ...   # 用户目录 或 内置目录 → True   :329
def has_user_cache_copy(m): ...   # 仅用户目录                    :334

# status_payload :656-658
# Only the user cache holds deletable copies; the bundled model is shipped
# product data and must not look like something the user can remove.
"local_models": [m for m in list_downloaded_models() if has_user_cache_copy(m)],
```

`local_models` 回答的是后者（可删除副本），前端却拿它回答前者。所以 `status.downloaded`（用 `is_model_downloaded`，:647）说可用，`local_models` 里却没有这个模型；知识库页走的是 `embedding_source` 链路，因此显示正确。

`local_models` 在前端只有一个消费方（`ProviderConfigModal.tsx:421`），没有任何位置用它删除权重，注释想保护的场景当前并不存在。

### B3 · 预设给本地运行时塞了两个示例模型

`octop_harness` 的 `provider_template.json` 里 Ollama 预置自带 `llama3`（8192 上下文）与 `mistral`（32768），首次建 provider 行时被原样写入 `models_json`。本机实际只有 `qwen2.5:1.5b`，于是：

- 两个条目永久显示「未下载」；
- 「测试连接」取第一条模型做探测，必然失败。`~/.octop/logs/octop.log` 两次记录同一错误：

```text
13:45:18 provider probe failed for Ollama (Local):
         NotFoundError(... "model 'llama3' not found" ...)
13:48:04 同上
```

ONNX 行的三个条目（`bge-small-zh-v1.5`、`jina-embeddings-v2-base-zh`、`multilingual-e5-large`）都在可下载目录内，不是凭空塞入，不属此列。

### B4 · 失败被静默吞掉

```tsx
// ProviderConfigModal.tsx:210-216
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("503") || msg.includes("connect")) setOllamaUnavailable(true);
  setOllamaModels([]);
  setDownloadedIds([]);
}
```

只有包含 `503` 或 `connect` 的错误才给提示，其余（403、500、解析异常）一律清空列表且界面无任何反馈。B1 自 2026-10-19 起就存在，因为列表恒为空且没有任何报错，直到本次逐层比对后端返回值才定位。

## 影响面（b23、b24）

| 功能 | 实际状态 |
|---|---|
| Ollama 本地模型列表（查看/删除已拉取模型） | 不可用 |
| Ollama 模型下载任务轮询 | 不启动 |
| 模型下载目录回填与应用 | 不可用（按钮恒禁用） |
| ONNX 模型「已下载」标记 | 恒为「未下载」 |
| ONNX 模型启用开关、测试连接 | 恒被拦 |
| 模型卡片上的服务状态与启停（`ProviderCard`） | 正常（独立取值，不经过本面板） |
| 知识库内置嵌入模型 | 正常（走 `embedding_source` 链路） |

## 修法

| # | 改动 | 规模 |
|---|---|---|
| B1 | 新增 `const isActive = inline \|\| open;`，三处只认 `open` 的守卫（含原本写成 `!open && !inline` 的那处）与依赖数组统一改用它 | 6 行 |
| B2 | `status_payload` 的 `local_models` 去掉 `has_user_cache_copy` 过滤，改回「所有可用模型」，同步改注释 | 1 行 + 注释 |
| B3 | `load_provider_presets` 的既有遍历里把 `ollama` 预置的 `models` 清空；ONNX 预置不动 | 4 行 |
| B4 | catch 去掉错误文本匹配，任何失败都置 `ollamaUnavailable`；文案改为「无法读取本机模型列表，请确认 Ollama 已安装并正在运行。」 | 4 行 + 两条文案 |

B2 的代价：内置模型在列表里显示「已下载」而非「内置」。要区分得给 `local_models` 加来源字段，本轮不做。

## 验证

| 检查 | 结果 |
|---|---|
| `ProviderConfigModal.test.tsx`（新增 2 条：inline 下列出已下载模型；403 时给出可见提示） | 修复前两条皆红，修复后绿 |
| `tests/unit/agents/test_onnx_bundled_model.py::test_status_payload_lists_usable_models` | 由「只列用户副本」改为「内置也算可用」，修复前红 |
| `tests/unit/test_provider_preset_expansion.py::test_ollama_preset_ships_no_sample_models` | 修复前红（返回 llama3 + mistral） |
| `vitest run src/pages/Settings/Models` | 9 文件 39 用例通过 |
| `pytest tests/unit/agents tests/integration/test_providers_api.py tests/unit/test_provider_preset_expansion.py` | 815 passed, 6 skipped |
| `tsc -b`、`ruff check/format`、`prettier --check` | 通过 |

自审后另做了三处收敛：`ProviderConfigModal` 内原本两套可见性写法（`isActive` 与 `!open && !inline`）合并；`presets.py` 不再新起一个遍历，直接并入既有循环；前端用例的两段 mock 合并成一个按入参切换的 `mockOllama()`。

## 遗留

- **存量 provider 行不会自愈**：B3 只影响此后新建的 Ollama 行；已建的 `llama3` / `mistral` 仍在 `models_json` 里，需在界面删除，否则「测试连接」继续按第一条模型探测。
- **ONNX 分支仍无错误提示**：`refreshDownloadedIds` 的 `catch` 只在 `isOllama` 时置位，ONNX 取状态失败仍表现为空列表。补它要新加一份状态与文案，本轮未做。
- **本地运行时与云端 provider 共用一个模型编辑器**是 B2 这类错配的土壤：Ollama 的条目是「用户拉了哪些模型」，ONNX 的是「内置/可下载清单」，语义不同却共用同一套 `downloadedIds` + `requireDownloadToEnable`。是否拆分属设计层面的取舍，本轮不动。
- **B2 修好后仍需确认**：内置模型被启用后，ONNX provider 行能否通过 `test-draft`（`probe_local_model` 用 `is_model_downloaded` 判断，理论可通过）。
- **绿包生效方式**：本次改动含后端源码（`onnx_service`、`presets`），若走覆盖而非重打包，需按 `002` 记录删除对应 `__pycache__/*.pyc`，否则后端改动不生效。
