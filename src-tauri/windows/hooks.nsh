; Registers the short command, so typing mtn in Explorer's address bar or in Win+R opens Muntin.
; This avoids editing PATH, which an installer can damage.
!define APP_PATH "Software\Microsoft\Windows\CurrentVersion\App Paths\${MAINBINARYNAME}.exe"

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "${APP_PATH}" "" "$INSTDIR\${MAINBINARYNAME}.exe"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "${APP_PATH}"
!macroend
