# 010 · 定时任务选择知识库

**状态：** 已实现并随 0.11.2005 出包（2026-11-20）

## 需求原文

> 我的想法是能在定时任务中选择知识库并且启用【也可不启用】，然后就能设定类似于【每天九点根据财务报表总结内容给我】这种需求。

> 控件风格与【连接器】保持一致；当未选择任何项时，默认状态等同于“关闭”；支持多选，已选项的数量对应已启用的数据库数量。

## 为什么需要改造

改造前 `CronJob` 没有知识库字段，执行时由 `delivery.py::_attach_turn_knowledge_config` 固定传 `explicit_ids=None`，注入来源只有两处：

```text
① 该用户 default_open 的知识库
② 智能体绑定的 knowledge_base_ids（作为 extra_ids）
```

后果是任务无法表达「不查库」或「只查某一个库」；默认库一多，所有定时任务都会被塞进全部库。

## 方案（A 方案，已确认）

`cron_jobs` 增加可空列 `knowledge_base_ids`，三态贯穿全链路：

```text
NULL    未配置 → 沿用上面①②（存量任务升级后行为不变）
'[]'    关闭   → 不注入任何库（新建任务默认）
'["a"]' 仅所选 → 执行前与当次可见库取交集，缺失只记日志
```

链路：`CronJobRepo → CronManager → CronJob → CronDeliveryCommand → _attach_turn_knowledge_config`。

前端复用连接器的 `Select`（multiple / allowClear / showSearch），表单值三态映射为 `undefined`（未配置，提交时省略）/ `[]`（关闭）/ `[ids]`；仅「智能体任务」显示；无可用库时禁用。

## 被否方案：B（统一“留空＝关闭”）

不区分「未配置」与「关闭」，把 `NULL` 一并当关闭。

- 否决理由：升级瞬间，所有存量任务会静默失去默认知识库的检索能力，且没有任何提示，属于难排查的回归。
- 什么情况下重开：产品确认无人依赖默认继承后，可把 `NULL` 批量迁成 `'[]'`，代码删掉 None 分支即可简化。

## 实测（2026-11-20，本机 0.11.2004/2005 安装态）

```text
创建省略字段            → knowledge_base_ids = []            ✔ 关闭
PATCH 选两个库          → 回显两个 id                         ✔
PATCH 混入不存在的库    → 404 KNOWLEDGE_NOT_FOUND，原值不变   ✔ 校验在写库前
删除其中一个库后 run-now → 日志 ignoring 1 knowledge base(s)  ✔ 任务未失败
PATCH null              → 回显 None（恢复未配置）              ✔
PATCH []                → 回显 []                             ✔
```

自动化：后端 `tests/unit/cron` + `tests/integration/test_cron_api.py` 159 passed；前端 `CronJobs` 14 passed；全量 4092 / 1461 passed（其余失败为既有环境问题）。

## 施工中值得记住的两点

1. **SQLite 不能照抄 PG 的 `ADD COLUMN`**：未登记版本的 SQL 每次启动都会重放且水位停在 020，`ALTER TABLE` 会报 duplicate column。补列交给 `migrate.py::_ensure_cron_jobs_schema`，022 的 `.sql` 只留说明。
2. **三态最容易被写成两态**：`manager` / `job` / `repo` 任一处用 `or []`，`NULL` 就会变成「关闭」，存量任务静默失去检索。

## 与其它注入来源的关系

```text
任务选了库      → 只查所选（其余来源全部不参与）
任务关闭        → 一个都不查
任务未配置      → default_open + 智能体绑定（老路径）
```

注意：`default_open` 只对库的 owner 生效，别人共享给你的库不会自动注入；这类场景要在任务里显式选。
