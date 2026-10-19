Unicode true

# Octop desktop NSIS installer.
# Built by `wails3 task package` on a Windows runner:
#   makensis -DARG_WAILS_AMD64_BINARY=..\..\..\bin\Octop.exe project.nsi
#   makensis -DARG_WAILS_ARM64_BINARY=..\..\..\bin\Octop.exe project.nsi

# Written by stamp_version.py nsis-defines (pep440 display + X.X.X.X file version).
!include /nonfatal "version_defines.nsh"
!include "wails_tools.nsh"
!include "LogicLib.nsh"

; Overwrite installs jump straight to the install step: the directory page is
; skipped once a previous installation is detected (see DivertDirectoryPage).
Var SkipDirectoryPage

SetCompressor /SOLID lzma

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

!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE DivertDirectoryPage
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

; Upgrade path: the previous install directory is already known, so do not ask.
Function DivertDirectoryPage
    ${If} $SkipDirectoryPage == "1"
        Abort
    ${EndIf}
FunctionEnd

!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_RESERVEFILE_LANGDLL

Name "${INFO_PRODUCTNAME}"
!ifndef INSTALLER_OUTFILE
    !define INSTALLER_OUTFILE "..\..\..\bin\${INFO_PROJECTNAME}-desktop-windows-${ARCH}-${INFO_PRODUCTVERSION}.exe"
!endif
OutFile "${INSTALLER_OUTFILE}"
!if "${WAILS_INSTALL_SCOPE}" == "user"
    InstallDir "$LOCALAPPDATA\Programs\${INSTALL_DIR_NAME}"
!else
    InstallDir "$PROGRAMFILES64\${INSTALL_DIR_NAME}"
!endif
ShowInstDetails show

Function .onInit
    StrCpy $SkipDirectoryPage "0"
    ; Reuse the previous installation directory so an overwrite install lands in
    ; the same place (and the directory page can be skipped). The lookup order
    ; covers new installers (InstallLocation) and older ones (UninstallString).
    SetRegView 64
    ReadRegStr $0 HKLM "${UNINST_KEY}" "InstallLocation"
    ${If} $0 == ""
        ReadRegStr $0 HKCU "${UNINST_KEY}" "InstallLocation"
    ${EndIf}
    ${If} $0 == ""
        ReadRegStr $1 HKLM "${UNINST_KEY}" "UninstallString"
        ${If} $1 == ""
            ReadRegStr $1 HKCU "${UNINST_KEY}" "UninstallString"
        ${EndIf}
        ${If} $1 != ""
            ; Trim surrounding quotes: "E:\path\uninstall.exe" -> E:\path
            StrCpy $2 $1 1
            ${If} $2 == '"'
                StrCpy $1 $1 -1 1
            ${EndIf}
            StrCpy $2 $1 1 -1
            ${If} $2 == '"'
                StrCpy $1 $1 -1
            ${EndIf}
            ${GetParent} "$1" $0
        ${EndIf}
    ${EndIf}
    ${If} $0 != ""
        ${If} ${FileExists} "$0\*.*"
            StrCpy $INSTDIR $0
            StrCpy $SkipDirectoryPage "1"
        ${EndIf}
    ${EndIf}

    IfSilent skipLang
    !insertmacro MUI_LANGDLL_DISPLAY
    skipLang:
    !insertmacro wails.checkArchitecture
FunctionEnd

Section
    !insertmacro wails.setShellContext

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

Section "uninstall"
    !insertmacro wails.setShellContext

    ; Kill the running instance first: locked files make RMDir silently skip.
    DetailPrint "Closing running instance..."
    nsExec::Exec 'taskkill /F /T /IM "${PRODUCT_EXECUTABLE}"'
    Pop $0
    Sleep 800

    ; The portable runtime is a program asset (not user data), remove it too.
    ; Everything else under .octop (agents, DB, backups) is kept by design.
    ReadEnvStr $0 "OCTOP_HOME"
    ${If} $0 == ""
        StrCpy $0 "$PROFILE\.octop"
    ${EndIf}
    RMDir /r "$0\portable"

    RMDir /r "$AppData\${PRODUCT_EXECUTABLE}"

    RMDir /r $INSTDIR

    Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
    Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"

    !insertmacro wails.unassociateFiles
    !insertmacro wails.unassociateCustomProtocols

    !insertmacro wails.deleteUninstaller
SectionEnd
