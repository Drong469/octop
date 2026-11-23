# 008 · Windows 卸载器：可选删除用户数据

**状态：** 已完成并随 0.11.2005 出包；交互验收与 0.11.2003 的 `RetryRmdir` 回归**延后**（不作为结项阻塞项，2026-11-23 决定）
**关联：** R35；`003-installer-scope.md`、`../adr/009-versioning-and-upgrade.md`

## 背景

当前卸载器会删除程序目录、快捷方式、注册表项和 `%USERPROFILE%\.octop\portable`，但保留数据库、会话、智能体、配置、日志和备份。

领导要求卸载时给用户选择：

- 勾选：删除用户数据
- 不勾选：保留用户数据

默认不勾选。

## 需求与页面

```text
卸载选项

[ ] 同时删除用户数据，将删除数据库、会话、智能体、配置、日志和备份。

    此操作不可恢复。

              [下一步] [取消]
```

交互约束：

- 使用 NSIS 自定义卸载页，不使用 MessageBox（MessageBox 没有复选框）。
- 默认不勾选。
- 标准 MUI“下一步 / 取消”按钮。
- 静默卸载不显示页面。
- 本轮不实现 UAC 提权时的原用户 profile 参数透传。

## 已定决策

1. 用户数据根目录优先读取 `OCTOP_HOME`，为空时使用 `%USERPROFILE%\.octop`。
2. `portable` 是程序运行时资源，无论是否勾选都删除（2026-11-17 确认为方案 A，不再改成“不勾选时整个 `.octop` 不动”）。
3. 其他 `.octop` 内容视为用户数据；不勾选时保留。
4. 勾选时删除整个数据根目录，但必须先通过安全校验。
5. 数据删除失败不能假装成功；程序卸载可以继续，但要提示并设置非零退出码。
6. 不遍历、不删除其他 Windows 用户的数据。
7. 静默 `/S` 默认保留数据，不新增 `/DELETEUSERDATA` 开关。
8. 机器级卸载的账号限制沿用现状：先 UAC，之后只处理卸载器进程所属用户的 `$PROFILE`；换管理员账号时不保证原用户数据。

## 数据范围

当前 `%USERPROFILE%\.octop` 实测包含：

```text
agents
backups
browser-profiles
logs
plugins
security
portable
config.json
desktop-secret
desktop-port.json
memory-slim-control.json
octop.db
octop.db-shm
octop.db-wal
```

行为：

| 选项 | `portable` | 其他 `.octop` 内容 |
|---|---|---|
| 不勾选 | 删除 | 保留 |
| 勾选 | 删除 | 删除整个数据根目录 |

## 技术方案

### 1. 新增卸载页

在 `MUI_UNPAGE_INSTFILES` 前插入：

```nsis
UninstPage custom un.OptionsPageCreate un.OptionsPageLeave
!insertmacro MUI_UNPAGE_INSTFILES
```

新增变量：

```nsis
Var DeleteUserData
Var UserDataRoot
```

`un.onInit` 初始化：

```nsis
StrCpy $DeleteUserData "0"
```

`un.OptionsPageCreate`：

- `nsDialogs::Create 1018`
- `!insertmacro MUI_HEADER_TEXT "$(UninstallOptionsTitle)" "$(UninstallOptionsSubtitle)"`
- `NSD_CreateCheckbox` 显示完整复选框文案
- 默认不勾选
- 下方使用缩进 label 显示“此操作不可恢复”
- `nsDialogs::Show`

`un.OptionsPageLeave`：

```nsis
${NSD_GetState} $R0 $0
StrCpy $DeleteUserData "$0"
```

静默模式：

```nsis
IfSilent ...
```

保持 `DeleteUserData=0`，跳过页面。

### 2. 卸载顺序

```text
停止客户端
→ 解析数据根目录 $UserDataRoot
→ 无条件删除 $UserDataRoot\portable
→ 如果 DeleteUserData=1，调用 un.DeleteUserData
→ 删除用户级 AppData 副本
→ 删除安装目录
→ 删除快捷方式、注册表、卸载器
```

### 3. 安全删除函数

新增 `un.DeleteUserData`，不要直接复用安装目录的 `CheckDirSafety`，因为后者判断对象是 `$INSTDIR`。

步骤：

1. `$UserDataRoot` 非空。
2. 去掉尾部斜杠，避免 `C:\` 和 `C:` 判断不一致。
3. 拒绝盘符根，例如 `D:\`。
4. 拒绝 `$WINDIR`、`$SYSDIR`、`$PROGRAMFILES32`、`$PROGRAMFILES64`。
5. 拒绝 `$PROFILE`、`$DESKTOP`、`$DOCUMENTS`、`$TEMP`。
6. 拒绝等于 `$INSTDIR`。
7. 拒绝 reparse point / junction，避免递归进入别的目录。
8. 要求存在数据标记：`octop.db` 或 `config.json`。
9. 通过校验后 `RMDir /r "$UserDataRoot"`。
10. 删除后再次检查目录是否存在。
11. 未完全删除：显示警告、设置非零退出码，但继续完成程序卸载。

安全检查不通过时：

```text
保留目录
DetailPrint 记录原因
交互卸载显示警告
静默卸载只写日志和设置退出码
继续完成程序卸载
```

### 4. 建议文案

```text
UninstallOptionsTitle      卸载选项
UninstallOptionsSubtitle   用户数据默认保留
DeleteUserDataLabel        同时删除用户数据，将删除数据库、会话、智能体、配置、日志和备份。
DeleteUserDataWarning      此操作不可恢复。
DeleteUserDataFailed       用户数据未完全删除，请检查目录：
DeleteUserDataUnsafe       用户数据目录未通过安全检查，已跳过删除。
```

英文文案同步补充。

## 流程图

```mermaid
flowchart TD
    A[启动卸载器] --> B[un.onInit 判断 InstallScope]
    B --> C{机器级且未提权?}
    C -->|是| D[UAC 提权并重启卸载器]
    D --> E[显示卸载选项页]
    C -->|否| E
    E --> F{勾选删除用户数据?}
    F -->|否| G[保留 .octop 其他数据]
    F -->|是| H[校验数据根目录]
    H -->|通过| I[删除 .octop]
    H -->|不通过| J[保留并提示]
    G --> K[删除 .octop/portable]
    I --> K
    J --> K
    K --> L[删除安装目录、快捷方式、注册表]
    L --> M[完成]
```

静默流程：

```text
/S 卸载
→ 不显示卸载选项页
→ DeleteUserData 保持 0
→ 删除 portable
→ 保留 .octop 其他数据
→ 删除程序文件
```

数据删除校验：

```mermaid
flowchart TD
    A[读取 OCTOP_HOME 或 PROFILE\.octop] --> B{为空/盘符根/系统目录/INSTDIR?}
    B -->|是| Z[拒绝删除并提示]
    B -->|否| C{存在 octop.db 或 config.json?}
    C -->|否| Z
    C -->|是| D[RMDir /r 数据根目录]
    D --> E{目录仍然存在?}
    E -->|是| F[提示未完全删除并设置错误码]
    E -->|否| G[删除完成]
```

## 边界行为

| 场景 | 行为 |
|---|---|
| 用户不勾选 | 删除 `portable`，保留 `.octop` 其他数据 |
| 用户勾选 | 删除 `portable` 和数据根目录 |
| 数据根目录不存在 | 不报错，视为无数据可删，继续卸载 |
| 数据根目录没有 `octop.db` 和 `config.json` | 拒绝整目录删除，保留并提示 |
| `OCTOP_HOME` 指向盘符根 | 拒绝删除，保留并提示 |
| `OCTOP_HOME` 指向系统目录 | 拒绝删除，保留并提示 |
| `OCTOP_HOME` 指向 `$INSTDIR` | 拒绝删除，避免误删程序目录 |
| 用户级安装卸载 | 使用当前用户数据根目录 |
| 机器级安装卸载 | 先 UAC，再使用卸载器进程的 `$PROFILE` |
| 机器级 UAC 换管理员账号 | 只操作管理员账号的 `.octop`，不保证原用户数据；本轮明确不修 |
| 静默卸载 `/S` | 不显示页面，默认保留数据 |
| UAC 取消 | 不删除用户数据，也不完成卸载 |
| 数据文件被占用 | 程序卸载继续，数据删除提示未完全完成 |
| 其他 Windows 用户数据 | 不遍历、不删除 |
| 应用正在运行 | 先执行现有 `taskkill`，再处理数据 |
| 自定义 `OCTOP_HOME` 且合法 | 允许删除，但仍要求数据标记 |
| 数据目录为 reparse point 或 junction | 拒绝或跳过，避免递归误删 |
| 卸载选项页取消 | 不删除任何用户数据，退出卸载器 |

## 错误语义

- 未勾选：卸载成功，退出码 0。
- 勾选且数据删除成功：卸载成功，退出码 0。
- 勾选但数据未完全删除：程序卸载继续，提示用户，退出码 1。
- 勾选但安全校验不通过：保留数据，提示用户，退出码 1。
- 静默模式同上，但只写 `DetailPrint` 和退出码，不弹窗。

## 实施记录（2026-11-17）

- `project.nsi` 新增 `UninstPage custom un.OptionsPageCreate un.OptionsPageLeave`。
- 页面默认不勾选；静默模式跳过页面并保持 `DeleteUserData=0`。
- `Section "uninstall"` 始终删除 `portable`，仅在 `DeleteUserData=1` 时调用 `un.DeleteUserData`。
- 新增 `un.ResolveUserDataRoot`、`un.IsSafeDataRoot`、`un.DeleteUserData`。
- 安全校验覆盖空路径、盘符根、系统目录、`$INSTDIR`、数据标记和 reparse point。
- 删除失败会 `DetailPrint`、交互提示并 `SetErrorLevel 1`。
- `makensis` 编译通过：卸载器 2 页，`un.DeleteUserData` 已被引用，无未引用警告。

尚未执行：正式打包、用户级/机器级实机卸载验收。

## 验收矩阵

1. 用户级安装，卸载不勾选
   - 安装目录、快捷方式、注册表清掉
   - `.octop` 保留
   - `portable` 删除

2. 用户级安装，卸载勾选
   - `.octop` 整个删除
   - 安装目录和注册表清掉

3. 机器级安装，卸载不勾选
   - UAC 后 `.octop` 保留

4. 机器级安装，卸载勾选
   - UAC 后删除当前卸载器账号的数据

5. 机器级 UAC 取消
   - 不删除数据
   - 不完成卸载

6. 静默 `/S`
   - 不显示页面
   - 数据保留

7. 自定义 `OCTOP_HOME` 正常路径
   - 页面可勾选
   - 数据删除成功

8. 自定义 `OCTOP_HOME` 危险路径
   - 拒绝删除
   - 程序卸载继续
   - 有明确警告

9. 数据目录无标记文件
   - 拒绝整目录删除

10. 客户端运行中卸载
    - 先关闭进程，再删除

## 实施目标

主要修改：

```text
desktop/src/build/windows/nsis/project.nsi
```

同步文档：

```text
plan/archive/v0.1c/003-installer-scope.md
plan/runbooks/build-windows-amd64.md
plan/archive/v0.1c/001-changes.md
```

不改：

```text
wails_tools.nsh
后端 Python
桌面 Go 壳
前端
```

本轮不执行代码改动，等待确认后再落地。
