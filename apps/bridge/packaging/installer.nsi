; Glidepath Bridge installer. Built on Linux with makensis (free).
; Installs for the signed-in user only (no admin prompt), and updates the same way.
; Devices connect through your Glidepath account; opening Windows Firewall for faster
; same-Wi-Fi connections is optional, from the Bridge's Network page.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef SRC
  !define SRC "Glidepath Bridge"
!endif

Name "Glidepath Bridge"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Glidepath Bridge"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Glidepath ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Glidepath Bridge"
VIAddVersionKey "FileDescription" "Glidepath Bridge installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Glidepath"

!define MUI_ICON "glidepath.ico"
!define MUI_UNICON "glidepath.ico"
!define MUI_WELCOMEPAGE_TITLE "Install Glidepath Bridge ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "The Bridge runs on the PC with Microsoft Flight Simulator and sends your flight to the Glidepath app on your iPad or phone, through your Glidepath account.$\r$\n$\r$\nIt installs just for you: no admin permission needed."
!define MUI_FINISHPAGE_RUN "$INSTDIR\GlidepathBridge.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Glidepath Bridge now"
!define MUI_FINISHPAGE_TEXT "Glidepath Bridge is installed. You'll find it in the Start menu and on your desktop.$\r$\n$\r$\nWhen it opens, sign in (or create a free account). Then on your iPad open Glidepath and sign in with the same account: it connects by itself. No codes."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  SetShellVarContext current
FunctionEnd
Function un.onInit
  SetShellVarContext current
FunctionEnd

Section "Install"
  ; Stop a running copy so its files can be replaced.
  nsExec::Exec 'taskkill /F /IM GlidepathBridge.exe'
  Sleep 800
  SetOutPath "$INSTDIR"
  File "${SRC}\GlidepathBridge.exe"
  File "${SRC}\README-FIRST.txt"
  File "${SRC}\Start Bridge.bat"
  File "${SRC}\Run demo flight.bat"
  File "${SRC}\Test MSFS connection.bat"
  File "glidepath.ico"
  SetOutPath "$INSTDIR\demo"
  File "${SRC}\demo\SYNTHETIC-EGLL-EGCC.ndjson"
  SetOutPath "$INSTDIR"

  CreateDirectory "$SMPROGRAMS\Glidepath"
  CreateShortcut "$SMPROGRAMS\Glidepath\Glidepath.lnk" "$INSTDIR\GlidepathBridge.exe" "" "$INSTDIR\glidepath.ico" 0 SW_SHOWMINIMIZED
  Delete "$SMPROGRAMS\Glidepath\Glidepath Bridge.lnk"
  CreateShortcut "$SMPROGRAMS\Glidepath\Glidepath demo flight.lnk" "$INSTDIR\Run demo flight.bat" "" "$INSTDIR\glidepath.ico"
  CreateShortcut "$SMPROGRAMS\Glidepath\Test MSFS connection.lnk" "$INSTDIR\Test MSFS connection.bat" "" "$INSTDIR\glidepath.ico"
  CreateShortcut "$SMPROGRAMS\Glidepath\Read me first.lnk" "$INSTDIR\README-FIRST.txt"
  CreateDirectory "$APPDATA\Glidepath\Bridge\logs"
  CreateShortcut "$SMPROGRAMS\Glidepath\Bridge logs (send these if something breaks).lnk" "$APPDATA\Glidepath\Bridge\logs"
  CreateShortcut "$SMPROGRAMS\Glidepath\Uninstall Glidepath Bridge.lnk" "$INSTDIR\Uninstall.exe"
  Delete "$DESKTOP\Glidepath Bridge.lnk"
  CreateShortcut "$DESKTOP\Glidepath.lnk" "$INSTDIR\GlidepathBridge.exe" "" "$INSTDIR\glidepath.ico" 0 SW_SHOWMINIMIZED

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Glidepath\Bridge" "InstallDir" "$INSTDIR"
  !define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\GlidepathBridge"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Glidepath Bridge"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "Glidepath"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\glidepath.ico"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1

  ; Started by the Bridge's own Update button (/S /UPDATE): open the new Bridge again.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/UPDATE" $R1
  IfErrors +2 0
    Exec '"$INSTDIR\GlidepathBridge.exe"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM GlidepathBridge.exe'
  Sleep 800
  Delete "$DESKTOP\Glidepath Bridge.lnk"
  Delete "$DESKTOP\Glidepath.lnk"
  RMDir /r "$SMPROGRAMS\Glidepath"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GlidepathBridge"
  DeleteRegKey HKCU "Software\Glidepath\Bridge"
  ; Your flights stay in %APPDATA%\Glidepath\Bridge unless you delete that folder yourself.
SectionEnd
