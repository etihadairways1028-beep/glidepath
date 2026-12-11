; Extra install steps for Glidepath Bridge (electron-builder NSIS, per-user, no admin).
; Runs after electron-builder has copied the app and made its shortcuts, so it must never touch
; this app's own shortcuts ("Glidepath Bridge.lnk" on the desktop and in the Start menu).
!macro customInstall
  ; The older Bridge (2.x) lived in its own folder with its own uninstaller and Start menu folder.
  ; Remove it, but only when that folder isn't this install.
  StrCmp "$LOCALAPPDATA\Programs\Glidepath Bridge" "$INSTDIR" skipOld 0
  IfFileExists "$LOCALAPPDATA\Programs\Glidepath Bridge\Uninstall.exe" 0 skipOld
    RMDir /r "$LOCALAPPDATA\Programs\Glidepath Bridge"
  skipOld:
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GlidepathBridge"
  RMDir /r "$SMPROGRAMS\Glidepath"
  Delete "$DESKTOP\Glidepath.lnk"
  ; Updated by the Bridge itself (silent install): open the new one again.
  IfSilent 0 +2
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
!macroend
