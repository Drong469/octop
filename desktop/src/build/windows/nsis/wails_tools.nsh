# Shared NSIS helpers for the Octop desktop installer.
# INFO_PRODUCTVERSION: display string (pep440 OK, e.g. 1.0.2b1).
# INFO_FILEVERSION: numeric X.X.X.X for VIProductVersion / VIFileVersion
# (stamp_version.py four-part). Fallbacks below are for local makensis without -D.

!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"

!ifndef INFO_PROJECTNAME
    !define INFO_PROJECTNAME "元控智能"
!endif
!ifndef INFO_COMPANYNAME
    !define INFO_COMPANYNAME "MetaControl AI"
!endif
!ifndef INFO_PRODUCTNAME
    !define INFO_PRODUCTNAME "元控智能"
!endif
!ifndef INFO_PRODUCTVERSION
    !define INFO_PRODUCTVERSION "0.9.31"
!endif
!ifndef INFO_COPYRIGHT
    !define INFO_COPYRIGHT "(c) 2026, MetaControl AI"
!endif
!ifndef PRODUCT_EXECUTABLE
    !define PRODUCT_EXECUTABLE "${INFO_PROJECTNAME}.exe"
!endif
; Default install folder: ASCII only, no spaces or symbols (the display name
; stays 元控智能). Change this one define to rename the default directory.
!ifndef INSTALL_DIR_NAME
    !define INSTALL_DIR_NAME "MetaControl"
!endif
!ifndef UNINST_KEY_NAME
    !define UNINST_KEY_NAME "${INFO_COMPANYNAME}${INFO_PRODUCTNAME}"
!endif
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINST_KEY_NAME}"

; 单包多范围：安装范围是运行时状态（$InstallScope），编译期不再区分。
; 安装器本体一律以普通用户启动；需要写 Program Files 时由 project.nsi 用
; `ExecShell "runas"` 自我重启（带 /elevated 标记），不依赖第三方 UAC 插件。
!ifndef REQUEST_EXECUTION_LEVEL
    !define REQUEST_EXECUTION_LEVEL "user"
!endif

RequestExecutionLevel "${REQUEST_EXECUTION_LEVEL}"

; "user"（默认）| "machine"。由 project.nsi 的范围页、命令行参数或已有安装
; 探测决定；调用任何 wails.* 宏之前必须先赋值。
Var InstallScope

!ifdef ARG_WAILS_AMD64_BINARY
    !define SUPPORTS_AMD64
!endif

!ifdef ARG_WAILS_ARM64_BINARY
    !define SUPPORTS_ARM64
!endif

!ifdef SUPPORTS_AMD64
    !ifdef SUPPORTS_ARM64
        !define ARCH "amd64_arm64"
    !else
        !define ARCH "amd64"
    !endif
!else
    !ifdef SUPPORTS_ARM64
        !define ARCH "arm64"
    !else
        !error "Undefined ARCH, please provide ARG_WAILS_AMD64_BINARY or ARG_WAILS_ARM64_BINARY"
    !endif
!endif

!macro wails.checkArchitecture
    !ifndef WAILS_WIN10_REQUIRED
        !define WAILS_WIN10_REQUIRED "This product is only supported on Windows 10 (Server 2016) and later."
    !endif

    !ifndef WAILS_ARCHITECTURE_NOT_SUPPORTED
        !define WAILS_ARCHITECTURE_NOT_SUPPORTED "This product can't be installed on the current Windows architecture. Supports: ${ARCH}"
    !endif

    ${If} ${AtLeastWin10}
        !ifdef SUPPORTS_AMD64
            ${if} ${IsNativeAMD64}
                Goto ok
            ${EndIf}
        !endif

        !ifdef SUPPORTS_ARM64
            ${if} ${IsNativeARM64}
                Goto ok
            ${EndIf}
        !endif

        IfSilent silentArch notSilentArch
        silentArch:
            SetErrorLevel 65
            Abort
        notSilentArch:
            MessageBox MB_OK "${WAILS_ARCHITECTURE_NOT_SUPPORTED}"
            Quit
    ${else}
        IfSilent silentWin notSilentWin
        silentWin:
            SetErrorLevel 64
            Abort
        notSilentWin:
            MessageBox MB_OK "${WAILS_WIN10_REQUIRED}"
            Quit
    ${EndIf}

    ok:
!macroend

!macro wails.files
    Delete "$INSTDIR\Octop-portable-windows-*.zip"
    !ifdef SUPPORTS_AMD64
        !ifndef ARG_WAILS_AMD64_PORTABLE_ZIP
            !error "Missing ARG_WAILS_AMD64_PORTABLE_ZIP for amd64 installer"
        !endif
        ${if} ${IsNativeAMD64}
            File "/oname=${PRODUCT_EXECUTABLE}" "${ARG_WAILS_AMD64_BINARY}"
            File "/oname=Octop-windows-amd64.zip" "${ARG_WAILS_AMD64_PORTABLE_ZIP}"
        ${EndIf}
    !endif

    !ifdef SUPPORTS_ARM64
        !ifndef ARG_WAILS_ARM64_PORTABLE_ZIP
            !error "Missing ARG_WAILS_ARM64_PORTABLE_ZIP for arm64 installer"
        !endif
        ${if} ${IsNativeARM64}
            File "/oname=${PRODUCT_EXECUTABLE}" "${ARG_WAILS_ARM64_BINARY}"
            File "/oname=Octop-windows-arm64.zip" "${ARG_WAILS_ARM64_PORTABLE_ZIP}"
        ${EndIf}
    !endif
!macroend

!macro wails.writeUninstaller
    WriteUninstaller "$INSTDIR\uninstall.exe"

    SetRegView 64
    ; InstallScope 一并写入：卸载器与升级路径靠它判断范围；旧版本没有这个值，
    ; 由「键在 HKLM 还是 HKCU」兜底。
    ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
    IntFmt $0 "0x%08X" $0
    ${If} $InstallScope == "machine"
        WriteRegStr HKLM "${UNINST_KEY}" "InstallScope" "machine"
        WriteRegStr HKLM "${UNINST_KEY}" "Publisher" "${INFO_COMPANYNAME}"
        WriteRegStr HKLM "${UNINST_KEY}" "DisplayName" "${INFO_PRODUCTNAME}"
        WriteRegStr HKLM "${UNINST_KEY}" "DisplayVersion" "${INFO_PRODUCTVERSION}"
        WriteRegStr HKLM "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${PRODUCT_EXECUTABLE}"
        WriteRegStr HKLM "${UNINST_KEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
        WriteRegStr HKLM "${UNINST_KEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
        WriteRegStr HKLM "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
        WriteRegDWORD HKLM "${UNINST_KEY}" "EstimatedSize" "$0"
    ${Else}
        WriteRegStr HKCU "${UNINST_KEY}" "InstallScope" "user"
        WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${INFO_COMPANYNAME}"
        WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${INFO_PRODUCTNAME}"
        WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${INFO_PRODUCTVERSION}"
        WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${PRODUCT_EXECUTABLE}"
        WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
        WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
        WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
        WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
    ${EndIf}
!macroend

!macro wails.deleteUninstaller
    Delete "$INSTDIR\uninstall.exe"

    SetRegView 64
    ; 以卸载器探测到的范围为准。另一侧的键只在同样指向 $INSTDIR 时才删，
    ; 避免误删另一份安装的登记（双份共存会在安装入口被拦下，这里只是兜底）。
    ${If} $InstallScope == "machine"
        DeleteRegKey HKLM "${UNINST_KEY}"
        ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
        ${If} $0 == "$INSTDIR"
            DeleteRegKey HKCU "${UNINST_KEY}"
        ${EndIf}
    ${Else}
        DeleteRegKey HKCU "${UNINST_KEY}"
        ReadRegStr $0 HKLM "${UNINST_KEY}" "InstallLocation"
        ${If} $0 == "$INSTDIR"
            DeleteRegKey HKLM "${UNINST_KEY}"
        ${EndIf}
    ${EndIf}
!macroend

!macro wails.setShellContext
    ; $SMPROGRAMS / $DESKTOP 指向哪个账号，取决于安装范围而不是编译参数。
    ${If} $InstallScope == "machine"
        SetShellVarContext all
    ${Else}
        SetShellVarContext current
    ${EndIf}
!macroend

# Install webview2 by launching the bootstrapper
# See https://docs.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution#online-only-deployment
!macro wails.webview2runtime
    !ifndef WAILS_INSTALL_WEBVIEW_DETAILPRINT
        !define WAILS_INSTALL_WEBVIEW_DETAILPRINT "Installing: WebView2 Runtime"
    !endif

    SetRegView 64
    ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
    ${If} $0 != ""
        Goto ok
    ${EndIf}

    ; 机器级安装可能只装了「所有用户」的 WebView2，用户级则只在自己名下；
    ; 范围改为运行时后无法预判，两处都查一次。
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
    ${If} $0 != ""
        Goto ok
    ${EndIf}

    SetDetailsPrint both
    DetailPrint "${WAILS_INSTALL_WEBVIEW_DETAILPRINT}"
    SetDetailsPrint listonly

    InitPluginsDir
    CreateDirectory "$pluginsdir\webview2bootstrapper"
    SetOutPath "$pluginsdir\webview2bootstrapper"
    File "MicrosoftEdgeWebview2Setup.exe"
    ExecWait '"$pluginsdir\webview2bootstrapper\MicrosoftEdgeWebview2Setup.exe" /silent /install'

    SetDetailsPrint both
    ok:
!macroend

!macro wails.associateFiles
    ; No file associations
!macroend

!macro wails.unassociateFiles
    ; No file associations
!macroend

!macro wails.associateCustomProtocols
    ; No custom protocols
!macroend

!macro wails.unassociateCustomProtocols
    ; No custom protocols
!macroend
