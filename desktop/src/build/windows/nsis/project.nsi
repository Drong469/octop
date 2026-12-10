Unicode true

# Octop desktop NSIS installer.
# Built by `wails3 task package` on a Windows runner:
#   makensis -DARG_WAILS_AMD64_BINARY=..\..\..\bin\Octop.exe project.nsi
#   makensis -DARG_WAILS_ARM64_BINARY=..\..\..\bin\Octop.exe project.nsi
#
# 安装范围由运行时决定（wails_tools.nsh 的 $InstallScope）：
# - 「仅为我安装」（默认）→ %LOCALAPPDATA%\Programs\MetaControl，不需要管理员；
# - 「为本机所有用户安装」→ %PROGRAMFILES64%\MetaControl，需要管理员，
#   未提权时用 `ExecShell "runas"` 重启自身并带 /elevated，避免循环提权。
# 升级时沿用已有安装的范围与目录，不显示范围页与目录页。

# Written by stamp_version.py nsis-defines (pep440 display + X.X.X.X file version).
!include /nonfatal "version_defines.nsh"
!include "wails_tools.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "WordFunc.nsh"

Var SkipDirectoryPage
Var SkipScopePage
Var SkipWelcomePage
Var SkipUpgradePrompt
Var ForceScope
Var ExistingScope
Var ExistingDir
Var ExistingVersion
Var ElevatedFlag
Var RadioUser
Var RadioMachine
Var UninstallArgs
Var DirUnsafe
Var DeleteUserData
Var DeleteUserDataCheckbox
Var UserDataRoot
Var LegacyDataRoot
Var TargetDataRoot
Var FailedDataRoot
Var DataDeleteFailed
Var KillRoot

# 数据根里跑着的进程必须按「可执行文件位于根下」来结束，而不是按名字：
# 桌面壳拉起的后端 python 是 detached 的（GUI 退出后仍存活），`taskkill /T`
# 只杀子树，打不到它；它锁着 metactl.db、logs 与 portable\**，会让下面的
# RMDir /r 静默跳过部分文件。这段 PowerShell 以 -EncodedCommand 传入，
# 避免在 NSIS 里反复转义引号。
!define KILL_DATA_ROOT_B64 "JAByAG8AbwB0ACAAPQAgACQAZQBuAHYAOgBPAEMAVABPAFAAXwBEAEEAVABBAF8AUgBPAE8AVAAKAGkAZgAgACgALQBuAG8AdAAgACQAcgBvAG8AdAApACAAewAgAGUAeABpAHQAIAAwACAAfQAKACQAcAByAGUAZgBpAHgAIAA9ACAAKAAkAHIAbwBvAHQALgBUAHIAaQBtAEUAbgBkACgAJwBcACcAKQAgACsAIAAnAFwAJwApAC4AVABvAEwAbwB3AGUAcgBJAG4AdgBhAHIAaQBhAG4AdAAoACkACgBHAGUAdAAtAEMAaQBtAEkAbgBzAHQAYQBuAGMAZQAgAFcAaQBuADMAMgBfAFAAcgBvAGMAZQBzAHMAIAB8AAoAIAAgAFcAaABlAHIAZQAtAE8AYgBqAGUAYwB0ACAAewAgACQAXwAuAEUAeABlAGMAdQB0AGEAYgBsAGUAUABhAHQAaAAgAC0AYQBuAGQAIAAkAF8ALgBFAHgAZQBjAHUAdABhAGIAbABlAFAAYQB0AGgALgBUAG8ATABvAHcAZQByAEkAbgB2AGEAcgBpAGEAbgB0ACgAKQAuAFMAdABhAHIAdABzAFcAaQB0AGgAKAAkAHAAcgBlAGYAaQB4ACkAIAB9ACAAfAAKACAAIABGAG8AcgBFAGEAYwBoAC0ATwBiAGoAZQBjAHQAIAB7ACAAUwB0AG8AcAAtAFAAcgBvAGMAZQBzAHMAIAAtAEkAZAAgACQAXwAuAFAAcgBvAGMAZQBzAHMASQBkACAALQBGAG8AcgBjAGUAIAAtAEUAcgByAG8AcgBBAGMAdABpAG8AbgAgAFMAaQBsAGUAbgB0AGwAeQBDAG8AbgB0AGkAbgB1AGUAIAB9AA=="

# Core payload (portable zip) is already Deflate-compressed; solid LZMA only
# saves ~6% while adding 35-40s single-threaded decompression during install.
SetCompress off

# VI*Version must be numeric X.X.X.X. Display strings may be pep440 (e.g. 1.0.2b1).
!ifndef INFO_FILEVERSION
    !define INFO_FILEVERSION "${INFO_PRODUCTVERSION}.0"
!endif
VIProductVersion "${INFO_FILEVERSION}"
VIFileVersion    "${INFO_FILEVERSION}"

VIAddVersionKey "CompanyName"     "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "${INFO_PRODUCTNAME} Installer"
VIAddVersionKey "ProductVersion"  "${INFO_PRODUCTVERSION}"
VIAddVersionKey "FileVersion"     "${INFO_PRODUCTVERSION}"
VIAddVersionKey "LegalCopyright"  "${INFO_COPYRIGHT}"
VIAddVersionKey "ProductName"     "${INFO_PRODUCTNAME}"

ManifestDPIAware true

!include "MUI.nsh"

!define MUI_ICON "..\icon.ico"
!define MUI_UNICON "..\icon.ico"
!define MUI_FINISHPAGE_NOAUTOCLOSE
!define MUI_ABORTWARNING
; Launch via explorer.exe so the app runs with the user's (non-elevated) token;
; a direct child of the elevated installer may fail to start silently.
!define MUI_FINISHPAGE_RUN "$WINDIR\explorer.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "$\"$INSTDIR\${PRODUCT_EXECUTABLE}$\""

; 记住安装时选择的语言，卸载器（含提权后的二级实例）据此显示对应语言的提示。
!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "Software\MetaControl\${INFO_PRODUCTNAME}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"

!define MUI_PAGE_CUSTOMFUNCTION_PRE DivertWelcomePage
!insertmacro MUI_PAGE_WELCOME
Page custom ScopePageCreate ScopePageLeave
!define MUI_PAGE_CUSTOMFUNCTION_PRE DivertDirectoryPage
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE DirLeaveCheck
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; Upgrade path: the previous install directory is already known, so do not ask.
Function DivertDirectoryPage
    ${If} $SkipDirectoryPage == "1"
        Abort
    ${EndIf}
FunctionEnd

; 提权重启后的实例直接进入范围页/安装步骤，不再重复欢迎页。
Function DivertWelcomePage
    ${If} $SkipWelcomePage == "1"
        Abort
    ${EndIf}
FunctionEnd

UninstPage custom un.OptionsPageCreate un.OptionsPageLeave
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_RESERVEFILE_LANGDLL

; MUI2 renders $(^Branding) in the installer/uninstaller footer. Override the
; NSIS default "Nullsoft Install System" text after loading both languages.
LangString ^Branding ${LANG_SIMPCHINESE} "MetaControl AI"
LangString ^Branding ${LANG_ENGLISH} "MetaControl AI"

LangString ScopeTitle        ${LANG_SIMPCHINESE} "安装范围"
LangString ScopeSubtitle     ${LANG_SIMPCHINESE} "选择这套程序装给谁。"
LangString UpgradeFrom       ${LANG_SIMPCHINESE} "当前版本："
LangString UpgradeTo         ${LANG_SIMPCHINESE} "新版本："
LangString UpgradeDir        ${LANG_SIMPCHINESE} "安装目录："
LangString UpgradeHint       ${LANG_SIMPCHINESE} "升级会替换程序文件和运行环境；用户数据保留。"
LangString UpgradeUnknown    ${LANG_SIMPCHINESE} "未知"
LangString UpgradeRejected   ${LANG_SIMPCHINESE} "当前已安装版本比这个安装包更新，安装程序不会降级。请使用更新的安装包，或先卸载当前版本。"
LangString ScopeUser         ${LANG_SIMPCHINESE} "仅为我安装（推荐）"
LangString ScopeMachine      ${LANG_SIMPCHINESE} "为本机所有用户安装"
LangString ElevateCanceled   ${LANG_SIMPCHINESE} "已取消：安装到 Program Files 需要管理员权限。"
LangString ElevateNotGranted ${LANG_SIMPCHINESE} "没有获得管理员权限，安装无法继续。请检查系统的 UAC 设置或安全软件拦截。"
LangString UninstallElevateCanceled ${LANG_SIMPCHINESE} "已取消：卸载 Program Files 中的安装需要管理员权限。"
LangString DualInstall       ${LANG_SIMPCHINESE} "检测到两份安装（当前用户与本机）。请先卸载其中一个，再重新运行安装程序。"
LangString DirNotWritable    ${LANG_SIMPCHINESE} "该目录不可写。请换一个目录，或返回上一步选择「为本机所有用户安装」。"
LangString DirUnsafe         ${LANG_SIMPCHINESE} "不能把磁盘根目录或系统目录作为安装位置（卸载时会递归删除该目录）。请选择它下面的子目录，例如 D:\Apps\MetaControl。"
LangString UninstallOptionsTitle    ${LANG_SIMPCHINESE} "卸载选项"
LangString UninstallOptionsSubtitle ${LANG_SIMPCHINESE} "用户数据默认保留"
LangString DeleteUserDataLabel      ${LANG_SIMPCHINESE} "同时删除用户数据，将删除数据库、会话、智能体、配置、日志和备份。"
LangString DeleteUserDataWarning    ${LANG_SIMPCHINESE} "此操作不可恢复。"
LangString DeleteUserDataFailed     ${LANG_SIMPCHINESE} "用户数据未完全删除，请检查目录："

LangString ScopeTitle        ${LANG_ENGLISH} "Installation scope"
LangString ScopeSubtitle     ${LANG_ENGLISH} "Choose who this installation is for."
LangString UpgradeFrom       ${LANG_ENGLISH} "Current version: "
LangString UpgradeTo         ${LANG_ENGLISH} "New version: "
LangString UpgradeDir        ${LANG_ENGLISH} "Install folder: "
LangString UpgradeHint       ${LANG_ENGLISH} "The program files and runtime will be replaced; user data is kept."
LangString UpgradeUnknown    ${LANG_ENGLISH} "unknown"
LangString UpgradeRejected   ${LANG_ENGLISH} "The installed version is newer than this package. Downgrades are blocked; use a newer package or uninstall the current version first."
LangString ScopeUser         ${LANG_ENGLISH} "Install for me only (recommended)"
LangString ScopeMachine      ${LANG_ENGLISH} "Install for all users"
LangString ElevateCanceled   ${LANG_ENGLISH} "Cancelled: installing to Program Files requires administrator rights."
LangString ElevateNotGranted ${LANG_ENGLISH} "Administrator rights were not granted, so the installer cannot continue. Check the UAC settings or security software."
LangString UninstallElevateCanceled ${LANG_ENGLISH} "Cancelled: uninstalling from Program Files requires administrator rights."
LangString DualInstall       ${LANG_ENGLISH} "Two installations found (current user and all users). Uninstall one of them, then run the installer again."
LangString DirNotWritable    ${LANG_ENGLISH} "This folder is not writable. Pick another folder, or go back and choose Install for all users."
LangString DirUnsafe         ${LANG_ENGLISH} "A drive root or system folder cannot be used as the install location (uninstall would delete it recursively). Pick a subfolder such as D:\Apps\MetaControl."
LangString UninstallOptionsTitle    ${LANG_ENGLISH} "Uninstall options"
LangString UninstallOptionsSubtitle ${LANG_ENGLISH} "User data is kept by default"
LangString DeleteUserDataLabel      ${LANG_ENGLISH} "Also delete user data, including databases, conversations, agents, settings, logs, and backups."
LangString DeleteUserDataWarning    ${LANG_ENGLISH} "This cannot be undone."
LangString DeleteUserDataFailed     ${LANG_ENGLISH} "User data was not fully removed. Check the folder: "

Name "${INFO_PRODUCTNAME}"
!ifndef INSTALLER_OUTFILE
    !define INSTALLER_OUTFILE "..\..\..\bin\${INFO_PROJECTNAME}-desktop-windows-${ARCH}-${INFO_PRODUCTVERSION}.exe"
!endif
OutFile "${INSTALLER_OUTFILE}"
; 默认值：全新安装走用户级；机器级会在范围页或参数确认后改写 $INSTDIR。
InstallDir "$LOCALAPPDATA\Programs\${INSTALL_DIR_NAME}"
ShowInstDetails show

; 读某个注册表根下的安装目录：优先 InstallLocation，退回复原 UninstallString 的父目录。
!macro ReadInstallDir ROOT OUT
    ReadRegStr ${OUT} ${ROOT} "${UNINST_KEY}" "InstallLocation"
    ${If} ${OUT} == ""
        ReadRegStr $R9 ${ROOT} "${UNINST_KEY}" "UninstallString"
        ${If} $R9 != ""
            ; Trim surrounding quotes: "E:\path\uninstall.exe" -> E:\path
            StrCpy $R8 $R9 1
            ${If} $R8 == '"'
                StrCpy $R9 $R9 -1 1
            ${EndIf}
            StrCpy $R8 $R9 1 -1
            ${If} $R8 == '"'
                StrCpy $R9 $R9 -1
            ${EndIf}
            ${GetParent} "$R9" ${OUT}
        ${EndIf}
    ${EndIf}
!macroend

; 探测已有安装：$ExistingScope = "user" | "machine" | "both" | ""，目录在 $ExistingDir。
Function DetectInstalls
    SetRegView 64
    StrCpy $R1 ""
    StrCpy $R2 ""
    !insertmacro ReadInstallDir HKCU $R1
    !insertmacro ReadInstallDir HKLM $R2

    ${If} $R1 != ""
    ${AndIf} ${FileExists} "$R1\uninstall.exe"
        StrCpy $ExistingScope "user"
        StrCpy $ExistingDir "$R1"
    ${EndIf}

    ${If} $R2 != ""
    ${AndIf} ${FileExists} "$R2\uninstall.exe"
        ${If} $ExistingScope != ""
            StrCpy $ExistingScope "both"
        ${Else}
            StrCpy $ExistingScope "machine"
            StrCpy $ExistingDir "$R2"
        ${EndIf}
    ${EndIf}

    ; 同一目录被 HKLM 与 HKCU 各登记一次（历史迁移留下的残留）不算"两份安装"，
    ; 否则用户会被永远挡在"请先卸载其中一个"前面，却找不到另一份。
    ${If} $ExistingScope == "both"
    ${AndIf} $R1 == $R2
        StrCpy $ExistingScope "machine"
        StrCpy $ExistingDir "$R2"
    ${EndIf}
FunctionEnd

; 是否具备写 Program Files 的权限。用"试写文件"判断，管理员经 UAC 过滤后
; 也只有在提权进程里才会成功——这正是安装所需的真实能力。
Function IsElevated
    StrCpy $ElevatedFlag "0"
    ClearErrors
    FileOpen $R0 "$PROGRAMFILES64\.metactl-install-probe" w
    ${If} ${Errors}
        Return
    ${EndIf}
    FileClose $R0
    Delete "$PROGRAMFILES64\.metactl-install-probe"
    StrCpy $ElevatedFlag "1"
FunctionEnd

; 以管理员身份重新运行自己：/elevated 跳过欢迎页，/allusers 跳过范围页，
; /LANG 保持用户已选语言，静默安装带上 /S。返回时只可能是失败（用户取消了 UAC）。
Function RelaunchElevated
    StrCpy $R0 "/elevated /allusers /LANG=$LANGUAGE"
    ${If} ${Silent}
        StrCpy $R0 "$R0 /S"
    ${EndIf}
    ClearErrors
    ExecShell "runas" "$EXEPATH" "$R0"
    ${If} ${Errors}
        IfSilent elevateCanceledSilent
            MessageBox MB_ICONSTOP "$(ElevateCanceled)"
            SetErrorLevel 1223
            Quit
        elevateCanceledSilent:
            SetErrorLevel 1223
            Quit
    ${EndIf}
    Quit
FunctionEnd

Function ReadRuntimeVersion
    ; Prefer the actual runtime stamp over the installer's DisplayVersion.
    ClearErrors
    FileOpen $R9 "$PROFILE\.metactl\portable\VERSION.txt" r
    IfErrors runtimeVersionDone
    runtimeVersionRead:
        FileRead $R9 $R8
        IfErrors runtimeVersionClose
        StrCpy $R7 "$R8" 14
        ${If} $R7 == "octop_version="
            StrCpy $ExistingVersion "$R8" "" 14
            runtimeVersionTrim:
                StrCpy $R6 "$ExistingVersion" 1 -1
                ${If} $R6 == "$\r"
                ${OrIf} $R6 == "$\n"
                    StrCpy $ExistingVersion "$ExistingVersion" -1
                    Goto runtimeVersionTrim
                ${EndIf}
            Goto runtimeVersionClose
        ${EndIf}
        Goto runtimeVersionRead
    runtimeVersionClose:
        FileClose $R9
    runtimeVersionDone:
FunctionEnd

Function .onInit
    StrCpy $SkipDirectoryPage "0"
    StrCpy $SkipScopePage "0"
    StrCpy $SkipWelcomePage "0"
    StrCpy $SkipUpgradePrompt "0"
    StrCpy $ForceScope ""
    StrCpy $ExistingScope ""
    StrCpy $ExistingDir ""
    StrCpy $ExistingVersion ""
    StrCpy $ElevatedFlag "0"

    ; 命令行：显式范围优先于探测，探测优先于默认值。
    ${GetOptions} "$CMDLINE" "/allusers" $R0
    IfErrors allUsersDone
    StrCpy $ForceScope "machine"
    allUsersDone:

    ${GetOptions} "$CMDLINE" "/currentuser" $R0
    IfErrors currentUserDone
    ${If} $ForceScope == ""
        StrCpy $ForceScope "user"
    ${EndIf}
    currentUserDone:

    ${GetOptions} "$CMDLINE" "/elevated" $R0
    IfErrors elevatedDone
    StrCpy $SkipWelcomePage "1"
    StrCpy $SkipUpgradePrompt "1"
    elevatedDone:

    ; 带着 /elevated 却没拿到管理员权限（策略、AV、受控文件夹访问都可能拦下
    ; runas）：再重启只会无限弹 UAC，这里直接说明后退出。
    ${If} $SkipWelcomePage == "1"
        Call IsElevated
        ${If} $ElevatedFlag != "1"
            IfSilent elevatedNotGrantedSilent
                MessageBox MB_ICONSTOP "$(ElevateNotGranted)"
                SetErrorLevel 1223
                Quit
            elevatedNotGrantedSilent:
                SetErrorLevel 1223
                Quit
        ${EndIf}
    ${EndIf}

    !insertmacro MUI_LANGDLL_DISPLAY

    Call DetectInstalls

    ${If} $ExistingScope == "both"
        IfSilent dualInstallSilent
            MessageBox MB_ICONSTOP "$(DualInstall)"
            Quit
        dualInstallSilent:
            SetErrorLevel 66
            Quit
    ${EndIf}

    ${If} $ExistingScope != ""
        ; 升级：沿用原范围与目录；不显示范围/目录页。
        StrCpy $InstallScope $ExistingScope
        StrCpy $INSTDIR "$ExistingDir"
        StrCpy $SkipScopePage "1"
        StrCpy $SkipDirectoryPage "1"
        ${If} $InstallScope == "machine"
            ReadRegStr $ExistingVersion HKLM "${UNINST_KEY}" "DisplayVersion"
        ${Else}
            ReadRegStr $ExistingVersion HKCU "${UNINST_KEY}" "DisplayVersion"
        ${EndIf}
        Call ReadRuntimeVersion
        ; Only date-build versions are directly comparable. A legacy
        ; 1.0.2b* install is allowed to migrate to the date-build line.
        StrCpy $R6 "$ExistingVersion" 2
        StrCpy $R7 "${INFO_PRODUCTVERSION}" 2
        ${If} $R6 == "0."
            ${If} $R7 != "0."
                MessageBox MB_ICONSTOP "$(UpgradeRejected)"
                SetErrorLevel 2
                Quit
            ${EndIf}
            ${VersionCompare} "$ExistingVersion" "${INFO_PRODUCTVERSION}" $R8
            ${If} $R8 == 1
                MessageBox MB_ICONSTOP "$(UpgradeRejected)"
                SetErrorLevel 2
                Quit
            ${EndIf}
        ${EndIf}
        ${If} $SkipUpgradePrompt != "1"
            ${If} ${Silent}
                StrCpy $SkipUpgradePrompt "1"
            ${Else}
                StrCpy $R0 "$ExistingVersion"
                ${If} $R0 == ""
                    StrCpy $R0 "$(UpgradeUnknown)"
                ${EndIf}
                StrCpy $R0 "$(UpgradeFrom)$R0$\r$\n$(UpgradeTo)${INFO_PRODUCTVERSION}$\r$\n$(UpgradeDir)$INSTDIR$\r$\n$\r$\n$(UpgradeHint)"
                MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$R0" IDYES upgradeConfirmed
                Quit
                upgradeConfirmed:
                StrCpy $SkipUpgradePrompt "1"
            ${EndIf}
        ${EndIf}
        ${If} $InstallScope == "machine"
            Call IsElevated
            ${If} $ElevatedFlag != "1"
                Call RelaunchElevated
            ${EndIf}
        ${EndIf}
        ${If} $ForceScope != ""
        ${AndIf} $ForceScope != $ExistingScope
            ${If} $ForceScope == "machine"
                DetailPrint "Existing $ExistingScope install found; ignoring /allusers switch."
            ${Else}
                DetailPrint "Existing $ExistingScope install found; ignoring /currentuser switch."
            ${EndIf}
        ${EndIf}
        DetailPrint "Upgrading existing $InstallScope install at $INSTDIR"
    ${Else}
        ${If} $ForceScope != ""
            StrCpy $InstallScope $ForceScope
            StrCpy $SkipScopePage "1"
        ${Else}
            ${If} ${Silent}
                ; 静默安装默认机器级，保持与旧包一致。
                StrCpy $InstallScope "machine"
                StrCpy $SkipScopePage "1"
            ${Else}
                StrCpy $InstallScope "user"
            ${EndIf}
        ${EndIf}

        ${If} $InstallScope == "machine"
            StrCpy $INSTDIR "$PROGRAMFILES64\${INSTALL_DIR_NAME}"
            Call IsElevated
            ${If} $ElevatedFlag != "1"
                Call RelaunchElevated
            ${EndIf}
        ${Else}
            StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${INSTALL_DIR_NAME}"
        ${EndIf}
        DetailPrint "New $InstallScope install at $INSTDIR"
    ${EndIf}

    !insertmacro wails.checkArchitecture
FunctionEnd

; —— 安装范围页 ——

Function ScopePageCreate
    ${If} $SkipScopePage == "1"
        Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "$(ScopeTitle)" "$(ScopeSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
        Abort
    ${EndIf}

    ${NSD_CreateRadioButton} 0 0 100% 12u "$(ScopeUser)"
    Pop $RadioUser
    ${NSD_CreateRadioButton} 0 26u 100% 12u "$(ScopeMachine)"
    Pop $RadioMachine

    ${If} $InstallScope == "machine"
        ${NSD_Check} $RadioMachine
    ${Else}
        ${NSD_Check} $RadioUser
    ${EndIf}

    nsDialogs::Show
FunctionEnd

Function ScopePageLeave
    ${NSD_GetState} $RadioUser $0
    ${If} $0 == "1"
        StrCpy $InstallScope "user"
        StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${INSTALL_DIR_NAME}"
    ${Else}
        StrCpy $InstallScope "machine"
        StrCpy $INSTDIR "$PROGRAMFILES64\${INSTALL_DIR_NAME}"
        Call IsElevated
        ${If} $ElevatedFlag != "1"
            ; 成功即由提权实例接管并 Quit；失败（用户取消 UAC）提示后退出。
            Call RelaunchElevated
        ${EndIf}
    ${EndIf}
FunctionEnd

; 盘符根或系统目录不能当安装目录：卸载是 `RMDir /r $INSTDIR`，目录填成 `D:\`
; 就等于递归删整个盘。$DirUnsafe = "1" 表示命中。
!macro CheckDirSafety
    StrCpy $DirUnsafe "0"
    ${GetRoot} "$INSTDIR" $0
    ${If} $0 == "$INSTDIR"
        StrCpy $DirUnsafe "1"
    ${ElseIf} $INSTDIR == "$WINDIR"
    ${OrIf} $INSTDIR == "$SYSDIR"
    ${OrIf} $INSTDIR == "$PROGRAMFILES64"
    ${OrIf} $INSTDIR == "$PROGRAMFILES32"
    ${OrIf} $INSTDIR == "$PROFILE"
    ${OrIf} $INSTDIR == "$DESKTOP"
    ${OrIf} $INSTDIR == "$DOCUMENTS"
    ${OrIf} $INSTDIR == "$TEMP"
        StrCpy $DirUnsafe "1"
    ${EndIf}
!macroend

; 用户可能选了「仅为我」却把目录改到 Program Files：提前试建，避免装到一半失败。
Function DirLeaveCheck
    !insertmacro CheckDirSafety
    ${If} $DirUnsafe == "1"
        MessageBox MB_ICONEXCLAMATION "$(DirUnsafe)"
        Abort
    ${EndIf}

    ClearErrors
    CreateDirectory "$INSTDIR"
    ${If} ${Errors}
        MessageBox MB_ICONEXCLAMATION "$(DirNotWritable)"
        Abort
    ${EndIf}
FunctionEnd

Section
    !insertmacro wails.setShellContext

    ; 兜底：静默安装、或旧版本留下的危险登记，都不允许往盘符根/系统目录写。
    !insertmacro CheckDirSafety
    ${If} $DirUnsafe == "1"
        IfSilent dirUnsafeSilent
            MessageBox MB_ICONSTOP "$(DirUnsafe)"
            SetErrorLevel 67
            Quit
        dirUnsafeSilent:
            SetErrorLevel 67
            Quit
    ${EndIf}

    ; Kill a running instance first: it locks files and breaks overwrite install.
    DetailPrint "Closing running instance..."
    nsExec::Exec 'taskkill /F /T /IM "${PRODUCT_EXECUTABLE}"'
    Pop $0
    Sleep 800

    !insertmacro wails.webview2runtime

    SetOutPath $INSTDIR

    !insertmacro wails.files

    CreateShortcut "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    CreateShortcut "$DESKTOP\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"

    !insertmacro wails.associateFiles
    !insertmacro wails.associateCustomProtocols

    !insertmacro wails.writeUninstaller
SectionEnd

; —— 卸载 ——

; 卸载器与安装器同源编译（RequestExecutionLevel user），机器级卸载必须先提权，
; 否则删不掉 Program Files。范围以卸载键里的 InstallScope 为准，旧版本没有
; 该值时按「键在 HKLM」推断。
Function un.ResolveUserDataRoot
    ReadEnvStr $UserDataRoot "OCTOP_HOME"
    ${If} $UserDataRoot == ""
        StrCpy $UserDataRoot "$PROFILE\.metactl"
    ${EndIf}

    ; Normalize trailing separators; a drive root is still rejected below.
    dataRootTrim:
        StrCpy $R0 "$UserDataRoot" 1 -1
        ${If} $R0 == "\"
        ${OrIf} $R0 == "/"
            StrCpy $UserDataRoot "$UserDataRoot" -1
            Goto dataRootTrim
        ${EndIf}
FunctionEnd

; Legacy data root: builds before the brand rename wrote $PROFILE\.octop.
Function un.ResolveLegacyDataRoot
    StrCpy $LegacyDataRoot "$PROFILE\.octop"
FunctionEnd

; Returns 1 in $R9 only when $TargetDataRoot is a safe MetaControl data root.
Function un.IsSafeDataRoot
    StrCpy $R9 "0"

    ${If} $TargetDataRoot == ""
        Return
    ${EndIf}

    ${GetRoot} "$TargetDataRoot" $R8
    ${If} $R8 == "$TargetDataRoot"
        Return
    ${EndIf}

    ${If} $TargetDataRoot == "$INSTDIR"
    ${OrIf} $TargetDataRoot == "$WINDIR"
    ${OrIf} $TargetDataRoot == "$SYSDIR"
    ${OrIf} $TargetDataRoot == "$PROGRAMFILES64"
    ${OrIf} $TargetDataRoot == "$PROGRAMFILES32"
    ${OrIf} $TargetDataRoot == "$PROFILE"
    ${OrIf} $TargetDataRoot == "$DESKTOP"
    ${OrIf} $TargetDataRoot == "$DOCUMENTS"
    ${OrIf} $TargetDataRoot == "$TEMP"
        Return
    ${EndIf}

    ; Require a MetaControl data marker before deleting the whole root. This
    ; avoids turning a stale OCTOP_HOME into a recursive delete of an unrelated
    ; folder. metactl.db is the current name; octop.db covers roots written by
    ; builds before the rename.
    IfFileExists "$TargetDataRoot\metactl.db" dataRootMarker
    IfFileExists "$TargetDataRoot\octop.db" dataRootMarker
    IfFileExists "$TargetDataRoot\config.json" dataRootMarker
    Return

    dataRootMarker:
        ; Never recurse through a junction/symlink data root.
        System::Call 'kernel32::GetFileAttributesW(w "$TargetDataRoot") i .R8'
        ${If} $R8 == -1
            Return
        ${EndIf}
        IntOp $R8 $R8 & 0x400
        ${If} $R8 != 0
            Return
        ${EndIf}

    StrCpy $R9 "1"
FunctionEnd

; 结束落在 $KillRoot 里的所有进程（桌面壳 + 它拉起的后端）。卸载前必须调，
; 否则被占用的文件会让 RMDir 只删掉一部分。
Function un.KillDataRootProcesses
    nsExec::Exec 'taskkill /F /T /IM "${PRODUCT_EXECUTABLE}"'
    Pop $0
    System::Call 'kernel32::SetEnvironmentVariableW(w "OCTOP_DATA_ROOT", w "$KillRoot")'
    nsExec::ExecToStack 'powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${KILL_DATA_ROOT_B64}'
    Pop $0
    Pop $0
    ; 句柄释放与杀软放行都有延迟，且删除重试依赖它。
    Sleep 800
FunctionEnd

; 删除 $R8 指向的目录，最多三次：进程退出与杀软放行都有延迟，一次 RMDir
; 可能只删掉一部分。返回值 $R9 = 1 表示目录已不存在。
Function un.RetryRmdir
    StrCpy $R7 "0"
    retryRmdir:
        RMDir /r "$R8"
        IfFileExists "$R8\*.*" 0 retryRmdirDone
        IntOp $R7 $R7 + 1
        ${If} $R7 < 3
            Sleep 800
            Goto retryRmdir
        ${EndIf}
        StrCpy $R9 "0"
        Return
    retryRmdirDone:
        StrCpy $R9 "1"
FunctionEnd

; The portable runtime is a program asset, not user data: drop it even when the
; user keeps their data. Applies to whichever root $TargetDataRoot points at.
Function un.RemovePortable
    IfFileExists "$TargetDataRoot\portable\*.*" 0 portableMissing
        StrCpy $R8 "$TargetDataRoot\portable"
        Call un.RetryRmdir
        ${If} $R9 != "1"
            DetailPrint "Portable runtime was not fully removed: $TargetDataRoot\portable"
        ${EndIf}

    portableMissing:
FunctionEnd

Function un.DeleteUserData
    IfFileExists "$TargetDataRoot\*.*" dataRootPresent
        DetailPrint "User data directory is missing or empty: $TargetDataRoot"
        Return

    dataRootPresent:
        Call un.IsSafeDataRoot
        ${If} $R9 != "1"
            DetailPrint "User data directory skipped: $TargetDataRoot"
            StrCpy $DataDeleteFailed "1"
            StrCpy $FailedDataRoot "$TargetDataRoot"
            Return
        ${EndIf}

    StrCpy $R8 "$TargetDataRoot"
    Call un.RetryRmdir
    ${If} $R9 != "1"
        DetailPrint "User data was not fully removed: $TargetDataRoot"
        StrCpy $DataDeleteFailed "1"
        StrCpy $FailedDataRoot "$TargetDataRoot"
        Return
    ${EndIf}

    DetailPrint "User data removed: $TargetDataRoot"
FunctionEnd

Function un.OptionsPageCreate
    ${If} ${Silent}
        Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "$(UninstallOptionsTitle)" "$(UninstallOptionsSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
        Abort
    ${EndIf}

    ; Checkbox defaults to unchecked: user data is kept unless explicitly opted in.
    ${NSD_CreateCheckbox} 0 0 100% 30u "$(DeleteUserDataLabel)"
    Pop $DeleteUserDataCheckbox
    ${If} $DeleteUserData == "1"
        ${NSD_Check} $DeleteUserDataCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 12u 38u 100% 18u "$(DeleteUserDataWarning)"
    Pop $0

    nsDialogs::Show
FunctionEnd

Function un.OptionsPageLeave
    ${NSD_GetState} $DeleteUserDataCheckbox $0
    StrCpy $DeleteUserData "$0"
FunctionEnd

Function un.onInit
    StrCpy $DeleteUserData "0"
    StrCpy $DataDeleteFailed "0"
    StrCpy $FailedDataRoot ""

    ; 无人值守卸载（/S）没有勾选框，/PURGEDATA 用来显式要求连同用户数据一起删。
    ${GetOptions} "$CMDLINE" "/PURGEDATA" $R0
    ${IfNot} ${Errors}
        StrCpy $DeleteUserData "1"
    ${EndIf}

    ; 卸载器没有语言选择框：从注册表恢复安装时选过的语言（宏只能放在函数里）。
    !insertmacro MUI_UNGETLANGUAGE
    SetRegView 64
    ; 以「哪份登记指向 $INSTDIR」为准判范围：同机可能残留另一侧的旧键，
    ; 只读 HKLM 会把用户级卸载误判成机器级。目录对不上时退回按键位置判断。
    ReadRegStr $0 HKLM "${UNINST_KEY}" "InstallLocation"
    ReadRegStr $1 HKCU "${UNINST_KEY}" "InstallLocation"
    ${If} $0 == "$INSTDIR"
        StrCpy $InstallScope "machine"
    ${ElseIf} $1 == "$INSTDIR"
        StrCpy $InstallScope "user"
    ${Else}
        ReadRegStr $0 HKLM "${UNINST_KEY}" "InstallScope"
        ${If} $0 == "machine"
            StrCpy $InstallScope "machine"
        ${Else}
            ReadRegStr $1 HKCU "${UNINST_KEY}" "InstallScope"
            ${If} $1 == "user"
                StrCpy $InstallScope "user"
            ${ElseIf} $0 != ""
                StrCpy $InstallScope "machine"
            ${Else}
                StrCpy $InstallScope "user"
            ${EndIf}
        ${EndIf}
    ${EndIf}

    ${If} $InstallScope == "machine"
        Call un.IsElevated
        ${If} $ElevatedFlag != "1"
            ; 静默卸载要透传 /S，否则提权实例会弹出完整卸载界面；
            ; 取消 UAC 时静默分支不能弹 MessageBox，否则无人值守会卡住。
            StrCpy $UninstallArgs "/elevated"
            ${If} ${Silent}
                StrCpy $UninstallArgs "$UninstallArgs /S"
            ${EndIf}
            ClearErrors
            ExecShell "runas" "$INSTDIR\uninstall.exe" "$UninstallArgs"
            ${If} ${Errors}
                IfSilent unElevateFailedSilent
                    MessageBox MB_ICONSTOP "$(UninstallElevateCanceled)"
                    SetErrorLevel 1223
                    Quit
                unElevateFailedSilent:
                    SetErrorLevel 1223
                    Quit
            ${EndIf}
            Quit
        ${EndIf}
    ${EndIf}
FunctionEnd

Function un.IsElevated
    StrCpy $ElevatedFlag "0"
    ClearErrors
    FileOpen $R0 "$PROGRAMFILES64\.metactl-uninstall-probe" w
    ${If} ${Errors}
        Return
    ${EndIf}
    FileClose $R0
    Delete "$PROGRAMFILES64\.metactl-uninstall-probe"
    StrCpy $ElevatedFlag "1"
FunctionEnd

Section "uninstall"
    !insertmacro wails.setShellContext

    DetailPrint "Uninstalling $InstallScope install from $INSTDIR"

    ; The portable runtime is a program asset (not user data), so it is removed
    ; from both roots regardless of the checkbox; everything else (agents, DB,
    ; backups) is kept unless the user opted in.
    Call un.ResolveUserDataRoot
    Call un.ResolveLegacyDataRoot

    ; Closing the shell is not enough: it starts the backend detached, so the
    ; python process outlives the GUI and keeps metactl.db / portable locked.
    DetailPrint "Closing running instance..."
    StrCpy $KillRoot "$UserDataRoot"
    Call un.KillDataRootProcesses
    ${If} $LegacyDataRoot != $UserDataRoot
        StrCpy $KillRoot "$LegacyDataRoot"
        Call un.KillDataRootProcesses
    ${EndIf}

    StrCpy $TargetDataRoot "$UserDataRoot"
    Call un.RemovePortable
    ${If} $DeleteUserData == "1"
        Call un.DeleteUserData
    ${EndIf}

    ; A copy-migration leaves $PROFILE\.octop behind, and users who upgraded from
    ; a pre-rename build may still have it. Clean that root the same way.
    ${If} $LegacyDataRoot != $UserDataRoot
        StrCpy $TargetDataRoot "$LegacyDataRoot"
        Call un.RemovePortable
        ${If} $DeleteUserData == "1"
            Call un.DeleteUserData
        ${EndIf}
    ${EndIf}

    ; 用户级安装可能把 exe 副本放在漫游目录；机器级下 $AppData 指向 ProgramData，
    ; 那里不该由卸载器动。
    ${If} $InstallScope == "user"
        RMDir /r "$AppData\${PRODUCT_EXECUTABLE}"
    ${EndIf}

    ; 老版本可能把 $INSTDIR 登记成盘符根：宁可留下文件，也不能递归删整盘。
    !insertmacro CheckDirSafety
    ${If} $DirUnsafe == "1"
        DetailPrint "Refusing to delete $INSTDIR: it is a drive root or system directory."
    ${Else}
        Delete "$INSTDIR\Octop-windows-*.zip"
        Delete "$INSTDIR\Octop-portable-windows-*.zip"
        RMDir /r $INSTDIR
    ${EndIf}

    Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
    Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"

    !insertmacro wails.unassociateFiles
    !insertmacro wails.unassociateCustomProtocols

    ; 安装时记下的语言选择（MUI_LANGDLL_REGISTRY_KEY）也要清掉，
    ; 否则卸载后当前用户的 HKCU 里会留下 Software\MetaControl\元控智能。
    SetRegView 64
    DeleteRegKey HKCU "Software\MetaControl\${INFO_PRODUCTNAME}"
    DeleteRegKey /ifempty HKCU "Software\MetaControl"

    ${If} $DeleteUserData == "1"
    ${AndIf} $DataDeleteFailed == "1"
        IfSilent dataDeleteFailedSilent
            MessageBox MB_ICONEXCLAMATION "$(DeleteUserDataFailed)$FailedDataRoot"
        dataDeleteFailedSilent:
            SetErrorLevel 1
    ${EndIf}

    !insertmacro wails.deleteUninstaller
SectionEnd
