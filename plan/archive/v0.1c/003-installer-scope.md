# 003 · 安装包安装范围（仅为我安装 / 本机所有用户）

**状态：** 已实施，随 0.11.2005 出包。amd64 安装/升级/卸载已跑通；arm64 升级路径**暂缓**——无 arm64 实机，逻辑与 amd64 同源（2026-11-23 结项决定）
**关联：** R21、R35；ADR 009（版本号与升级语义）；`008-uninstall-user-data-option.md`；脚本 `desktop/src/build/windows/nsis/project.nsi`、`wails_tools.nsh`

## 背景

产品按 Windows 账号隔离数据（`%USERPROFILE%\.octop`），安装包却固定装到 `C:\Program Files\MetaControl` 并要求管理员。老板要求做成常见 Windows 安装器的形态：让用户选择安装范围，而不是写死。

## 现状（已核对）

| 事实 | 依据 |
|---|---|
| 脚本已支持编译期两种范围 | `project.nsi`：`WAILS_INSTALL_SCOPE == "user"` → `$LOCALAPPDATA\Programs\MetaControl`，否则 `$PROGRAMFILES64\MetaControl` |
| 注册表 / 快捷方式 / shell 上下文随范围走 | `wails_tools.nsh`：`writeUninstaller`、`setShellVarContext` 按范围分支 |
| 但 Taskfile 从不传该 define | `create:nsis:installer` 的 makensis 命令行只有 `ARG_WAILS_*_BINARY` 与 `INSTALLER_OUTFILE` |
| 目录页一直存在，已有安装时跳过 | `MUI_PAGE_DIRECTORY` + `DivertDirectoryPage`（读 HKLM/HKCU 的 `InstallLocation` 或 `UninstallString`） |
| 卸载会删 `$INSTDIR` 与 `%USERPROFILE%\.octop\portable`；用户数据默认保留，新增卸载选项可主动删除 | `Section "uninstall"`、`008-uninstall-user-data-option.md` |
| 程序不自更新、不写安装目录 | `desktop/src/*.go` 无写入安装目录路径；运行时随 exe 内嵌 |
| 运行时解包到用户目录 | `portableDir()` = `octopHome()/portable`，`octopHome()` 默认 `%USERPROFILE%\.octop` |
| 静默安装未被使用 | `plan/runbooks/build-windows-amd64.md` 无 `/S` 用法 |

## 决策

| # | 决策 | 理由 |
|---|---|---|
| 1 | **单安装包 + 向导首选范围**，不拆成两个安装包 | 老板要的是"一个包里三选一"；拆包无法在向导里选择。代价是自己实现提权重启，接受 |
| 2 | 编译为 `RequestExecutionLevel user`，选"所有用户"时 `ExecShell "runas"` 带标记重启自身 | NSIS 不自带 UAC 插件，避免引入第三方 `UAC.dll` 二进制依赖 |
| 3 | 首屏只放两个 radio（**仅为我安装** / 为本机所有用户安装），**默认选中"仅为我安装"**；不设第三个"自定义"项 | 三态会多一条状态机分支（自定义目录 + 哪种注册表），且用户在目录页改路径后页面还要跟着变，容易做错。"自定义"= 目录页改路径，仍由范围决定注册表与快捷方式 |
| 4 | 目录页保留在范围页之后，默认值随范围变化，用户可改 | 与现有 `MUI_PAGE_DIRECTORY` 一致，不新增页面 |
| 5 | 升级时**不显示范围页和目录页**，沿用已有安装的范围与目录；交互安装先弹出覆盖升级确认框（旧版本 → 新版本、目录），选“否”直接退出，选“是”才继续；机器级未提权时在确认后提权重启 | 老客户全在 `C:\Program Files`，若按新默认（仅为我）走会装出第二份，开始菜单出现两个图标。升级不能静默跳过，否则用户不知道在升级、也不知道运行时是否替换 |
| 6 | 不做跨范围迁移（per-user ↔ machine）。要换位置请先卸载 | 自动迁移要处理文件占用、快捷方式、注册表、运行中实例，风险大于收益 |
| 7 | 检测到机器上同时存在两份安装时，弹窗「检测到两份安装，请先卸载其中一个」并退出，不自动清理 | 历史遗留场景，自动清理容易误删仍需保留的那份 |
| 8 | **运行时位置维持现状**：仍在 `%USERPROFILE%\.octop\portable`（实测 805MB / 31553 文件），机器级安装时每个账号各自解包一份 | 改共享运行时要把 `OCTOP_HOME` 拆成 runtime 与 data 两套路径，牵动启动链路与升级逻辑，与"改安装包"不是同一件事；目标客户一人一机 |
| 9 | 「仅为我安装」文案末尾加「（推荐）」，并作为默认选中项 | 用户不知道两个选项的差别，用"推荐"给出默认路径，减少决策成本 |
| 10 | 卸载器先判范围：HKLM 卸载键存在即机器级，未提权时 `ExecShell "runas" "$INSTDIR\uninstall.exe" "/elevated"` 自我提权；删除 `$INSTDIR`、对应范围的快捷方式与注册表键、**当前用户**的 `portable`；`.octop` 数据默认保留，勾选卸载选项并通过安全校验后才删除；其他账号 profile 里的 portable 不动 | 改编译级别后卸载器默认无管理员权限，不处理会删不掉 Program Files；替别的账号删数据既无权也不该做 |
| 11 | `/S` 静默默认机器级（与旧包一致），支持 `/currentuser`、`/allusers`；优先级 **显式参数 > 已安装探测 > 静默默认值 / 交互选择**；已有安装时显式冲突参数被忽略并记日志，不迁移 | 默认值只在全新机器上生效，老用户升级不会被改到另一个范围；跨范围迁移本就不支持，让整批部署失败不如按原样升级 |
| 12 | 页面顺序：语言选择 → 欢迎 → **安装范围** → 安装目录 → 安装 → 完成；范围页只有两个选项，不加页脚提示 | 与现有向导结构一致；范围页仅承担一个决策，说明越少越好 |
| 13 | 范围页文案（中）：`仅为我安装（推荐）`、`为本机所有用户安装`，两项均无副说明；英：`Install for me only (recommended)`、`Install for all users` | 两个选项的差别对普通用户只有"要不要管理员"；管理员提示在范围页不展示，避免重复和噪音 |
| 14 | 选「所有用户」后在 UAC 取消 → 直接退出安装并提示「已取消：安装到 Program Files 需要管理员权限」，不静默降级为用户级 | 静默降级会让用户以为装到了 Program Files，实际在 AppData，后续排查困难 |
| 15 | 保留现有语言选择框（`MUI_LANGDLL_DISPLAY`），静默安装时自动跳过 | 现有行为，改动越小越好 |
| 16 | **拒绝把盘符根或系统目录当安装目录**：目录页 `Leave`、安装段开头、卸载删目录前三处都调用同一个 `CheckDirSafety`（盘符根、`$WINDIR`、`$SYSDIR`、`$PROGRAMFILES*`、`$PROFILE`、`$DESKTOP`、`$DOCUMENTS`、`$TEMP`）。交互时提示并留在本页，静默时退出码 67；卸载遇到这类登记时跳过 `RMDir /r $INSTDIR`，只清注册表与快捷方式 | 卸载是 `RMDir /r $INSTDIR`，目录若被填成 `D:\` 就等于递归删整个盘。默认值带一层 `MetaControl`，风险只来自手动改路径，但后果不可逆，10 行防护值得 |
| 17 | **卸载选项**：新增“卸载选项”页，复选框默认不勾选；勾选表示删除 `.octop` 用户数据，不勾选只删除 `portable`；静默 `/S` 默认保留；数据根目录支持 `OCTOP_HOME`，删除前校验数据标记、危险路径和 reparse point | 默认不删除避免误伤；`portable` 是程序资源；用户数据删除不可恢复，必须让用户显式选择并做安全校验 |

## 实现

| 文件 | 改动 |
|---|---|
| `wails_tools.nsh` | 删掉 `WAILS_INSTALL_SCOPE` → `REQUEST_EXECUTION_LEVEL` 的编译期映射，固定 `RequestExecutionLevel user`；新增 `Var InstallScope`；`setShellContext` / `writeUninstaller` / `deleteUninstaller` 全部改成按 `$InstallScope` 运行时分支；卸载键额外写 `InstallScope` 值；WebView2 检测改为 HKLM 查不到就再查 HKCU |
| `project.nsi` | 新增 `DetectInstalls`（HKCU/HKLM 双读 + `UninstallString` 兜底解析）、`IsElevated`（试写 `$PROGRAMFILES64\.octop-install-probe`，比 `UserInfo` 更准）、`RelaunchElevated`（`runas` + `/elevated /allusers /LANG=`，静默时带 `/S`）；`Page custom ScopePageCreate ScopePageLeave`；`DivertWelcomePage`；`DirLeaveCheck`（试建目录）；`un.onInit` 判范围 + `un.IsElevated` 自我提权；卸载选项页与 `un.ResolveUserDataRoot` / `un.IsSafeDataRoot` / `un.DeleteUserData`；8 条 `LangString` 中英文案；`MUI_LANGDLL_REGISTRY_*` 记住语言供卸载器恢复（`MUI_UNGETLANGUAGE` 只能写在函数里） |
| `Taskfile.yml` | 未改。单包即可，不需要额外的编译参数 |

评审后补的三处硬化（同一轮 b23 内）：

- **卸载器判范围改为「哪份登记指向 `$INSTDIR`」**：先比 HKLM/HKCU 的 `InstallLocation`，对不上再退回 `InstallScope` 值与键位置。原实现只读 HKLM，另一侧残留旧键时会把用户级卸载误判成机器级。
- **静默卸载透传 `/S`**：提权实例不再弹出完整卸载界面；取消 UAC 时静默分支只设退出码、不弹 MessageBox，避免无人值守卡住。
- **`/elevated` 但未真正提权时不再重启**：策略或安全软件拦住 `runas` 时直接提示并退出，避免无限弹 UAC。
- **同一目录被两侧重复登记不算"两份安装"**：`InstallLocation` 相同时按一份机器级安装处理，否则用户会被永不消失的"请先卸载其中一个"挡住。
- **`$AppData\元控智能.exe` 只在用户级卸载时清理**：机器级上下文里 `$AppData` 指向 `ProgramData`，原脚本会误碰那里。
- **危险目录拦截（2026-11-04 追加）**：`CheckDirSafety` 在目录页 `Leave`、安装段开头、卸载删目录前三处调用，拦盘符根与系统目录；交互提示后留在目录页，静默退出码 67，卸载时只跳过删目录、注册表与快捷方式照常清理。

## 卸载用户数据（2026-11-17）

详细方案与边界见 `008-uninstall-user-data-option.md`。本轮已实现：

- 卸载选项页：默认不勾选，MUI 标准“下一步 / 取消”。
- 勾选后删除数据根目录；不勾选只删除 `portable`。
- 数据根目录：`OCTOP_HOME`，否则 `%USERPROFILE%\.octop`。
- 删除前校验盘符根、系统目录、`$INSTDIR`、数据标记和 reparse point。
- 静默 `/S` 默认保留；删除失败设置退出码 1；不遍历其他 Windows 用户。
- 机器级 UAC 换账号的限制保持不变：只处理卸载器进程所属用户的 `$PROFILE`。

当前完成到代码接入与 NSIS 编译，尚未实机验收、尚未打包含该页面的正式包。

## 实测（2026-11-04，b23）

自动化（静默，无 UAC）：

| 场景 | 结果 |
|---|---|
| `/S /currentuser` 全新 | 21.6s / exit 0；装到 `%LOCALAPPDATA%\Programs\MetaControl`；HKCU 键 `InstallScope=user`；个人开始菜单 + 桌面快捷方式；无 HKLM 键、无 Program Files 目录 |
| 已有用户级 + `/S` | 21.9s；仍是 user，未冒出第二份 |
| 已有用户级 + `/S /allusers` | 23.2s；忽略冲突参数，仍为 user、未提权 |
| `/S` 卸载用户级 | 5.4s；目录、HKCU 键、两处快捷方式全清 |
| 数据保留 | 预置 `~\.octop\agents\probe.txt` 与 `portable\probe.bin`：卸载后 `agents` 保留、`portable` 删除 |
| 双份检测 | 造 HKCU 假登记 + 真实 HKLM 安装 → `/S` 返回 **66**，未改动 Program Files，假键未被删 |
| 危险目录拦截 | 把登记指向 `%TEMP%`（系统目录）后 `/S` → 返回 **67**，未写入任何文件；恢复登记后真实安装文件的时间戳未变 |
| 正常路径未误伤 | 同一版本包在正常目录下 `/S /currentuser` 安装、升级、`/S` 卸载均返回 0，目录/键/快捷方式按预期建立与清除 |

人工（UAC 交互）：

| 场景 | 结果 |
|---|---|
| 全新 + 选「所有用户」 | 弹 UAC；装到 `C:\Program Files\MetaControl`；HKLM 键 `InstallScope=machine`；公共桌面 + 所有用户开始菜单有快捷方式，个人侧没有 |
| 机器级再装一次 | 一启动就提权，之后不出现范围页/目录页，覆盖到原路径 |
| 机器级卸载 | 弹一次 UAC；卸载后目录、HKLM 键、公共侧快捷方式全清 |
| 升级观感 | 已有安装时无任何选择页（设计如此，见决策 5） |

## 已知问题与残留

- **静默提权是异步的**：`/S` 且需要提权时，父进程 `ExecShell "runas"` 后立即退出（返回 0），真正安装由提权子进程继续。批量部署若要以退出码判断成败，应以管理员身份直接运行安装包。
- **卸载会留 `%TEMP%\~nsu*.tmp`**：机器级卸载自我提权后原进程 `Quit`，临时自拷贝目录没被删（约 83KB，属主 Administrators，普通权限删不掉）。属 NSIS 常见残留，需管理员手动清理；不要把它当成安装残留。
- **安装时写的语言键**：`HKCU\Software\MetaControl\元控智能`（`Installer Language`）。b23 起卸载段会删除它，早期版本（b22 及以前）没有这一步。
- **升级确认框**：已有安装时弹出覆盖升级确认框，选“否”退出；日期版本低于已安装版本时直接提示“不会降级”并退出，旧 `1.0.2b*` 允许迁移到日期版本线。运行时替换由 `VERSION.txt` 的版本 + `build_id` 决定，不能只比版本号。
- **运行时仍是每账号约 935MB（含内置嵌入模型）**：见决策 8。
- **换账号提权会操作"提权者"的数据目录**：机器级安装/卸载若在 UAC 里填了另一个管理员账号，卸载器删的是那个账号的 `%USERPROFILE%\.octop\portable`；勾选“删除用户数据”时同样只处理提权实例所属账号的 `.octop`，原用户的数据不动。要彻底解决只能让提权实例携带原用户 profile，属另一个改动。
- **提权探测用固定文件名**：`$PROGRAMFILES64\.octop-install-probe`。若被 AV/受控文件夹访问长期拦截，会误判"未提权"；此时带 `/elevated` 的实例会提示后退出（不会死循环），但用户需要先放行再装。

## 构建注意

- **`makensis` 不在 PATH**：打包前先 `$env:Path = "C:\Program Files (x86)\NSIS;$env:Path"`，否则 `create:nsis:installer` 的 precondition 直接失败（runbook 缺这一条）。
- **两个脚本必须是 UTF-8 BOM**：`Unicode true` 下无 BOM 会报 `Bad text encoding: project.nsi:N`，用工具改完文件要确认 BOM 还在。
- **`wails3 task package` 会改写 `desktop/src/go.mod`**：出包后 `git checkout -- desktop/src/go.mod`。
- **版本号按 `.codebuddy/rules/版本号规则.mdc` 递增**：安装器与绿包使用同一个 `0.MM.DDNN` 版本，不再使用 b23/b24 批次覆盖同名。
- **绿包已重打（2026-11-05）**：b23 历史记录保留。当前新规则从 `0.11.1201` 开始，当前包为 `0.11.1209`；`VERSION.txt` 同时写 `build_id`，同版本重打也必须更换 build_id。

## 参考资料

- 现有安装流程：`plan/runbooks/build-windows-amd64.md`
- 历史产物归档：`desktop/src/bin/new/v0.1c/元控智能-desktop-windows-amd64-0.1.0-b23.exe`；新规则产物使用 `0.11.1209`。
