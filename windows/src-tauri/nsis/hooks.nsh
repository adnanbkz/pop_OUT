; pop_OUT installer hooks (included by Tauri's NSIS template).
;
; Uninstalling must not leave the Network Block behind: if a session crashed or the PC
; restarted, the hosts entries and firewall rules could otherwise stay with nothing left to
; remove them. `--uninstall-cleanup` does nothing unless a block is still active; only then
; does Windows ask for admin rights. Updates (/UPDATE) keep the app, so they skip this.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --uninstall-cleanup'
  ${EndIf}
!macroend
