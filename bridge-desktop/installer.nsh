; Extra install steps for Glidepath Bridge (electron-builder NSIS, per-user, no admin).
!macro customInstall
  ; Tidy away the older Bridge (2.x) that lived in this folder or in Start menu/desktop.
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GlidepathBridge"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\Start Bridge.bat"
  Delete "$INSTDIR\Run demo flight.bat"
  Delete "$INSTDIR\Test MSFS connection.bat"
  Delete "$INSTDIR\README-FIRST.txt"
  Delete "$INSTDIR\glidepath.ico"
  RMDir /r "$INSTDIR\demo"
  Delete "$DESKTOP\Glidepath.lnk"
  Delete "$DESKTOP\Glidepath Bridge.lnk"
  RMDir /r "$SMPROGRAMS\Glidepath"
  ; Updated by an older Bridge (silent install): open the new one again.
  IfSilent 0 +2
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
!macroend
