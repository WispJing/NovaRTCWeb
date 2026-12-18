; Tauri 默认仅清理 AppData。先核对安装位置，卸载结束时注册表已被清除。
Var NovaRTCDataDir

!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $NovaRTCDataDir ""
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    Push $0
    ReadRegStr $0 SHCTX "${MANUPRODUCTKEY}" ""
    ${If} $0 != ""
    ${AndIf} $0 == $INSTDIR
      StrCpy $NovaRTCDataDir "$INSTDIR\data"
    ${EndIf}
    Pop $0
  ${EndIf}
!macroend

; 等默认卸载流程关闭客户端后再清理。只删除客户端使用的子目录和数据库，
; 避免用户选择已有目录安装时误删其他程序的 data 内容。
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $NovaRTCDataDir != ""
    SetOutPath "$TEMP"
    Push $0
    System::Call 'kernel32::GetFileAttributesW(w "$NovaRTCDataDir") i .r0'
    IntOp $0 $0 & 0x400
    ${If} $0 = 0
      ; WebView2 子进程可能滞后退出，最多等待 3 秒释放用户配置文件。
      StrCpy $0 12
      novartc_retry_webview:
        RMDir /r "$NovaRTCDataDir\EBWebView"
        ${If} ${FileExists} "$NovaRTCDataDir\EBWebView\*.*"
        ${AndIf} $0 > 0
          Sleep 250
          IntOp $0 $0 - 1
          Goto novartc_retry_webview
        ${EndIf}
      RMDir /r "$NovaRTCDataDir\web-resources"
      RMDir /r "$NovaRTCDataDir\downloads"
      RMDir /r "$NovaRTCDataDir\temp"
      RMDir /r "$NovaRTCDataDir\caches"
      RMDir /r "$NovaRTCDataDir\logs"
      Delete "$NovaRTCDataDir\messages.sqlite3"
      Delete "$NovaRTCDataDir\messages.sqlite3-wal"
      Delete "$NovaRTCDataDir\messages.sqlite3-shm"
      Delete "$NovaRTCDataDir\messages.sqlite3-journal"
      RMDir "$NovaRTCDataDir"
      RMDir "$INSTDIR"
    ${EndIf}
    Pop $0
  ${EndIf}
!macroend
