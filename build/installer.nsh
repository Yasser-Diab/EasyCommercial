; The 2.x uninstaller renames each file to $PLUGINSDIR\old-install during
; --updated. Android javac paths exceed MAX_PATH there and the generic NSIS
; error incorrectly says the app is still running. Shorten only generated
; Gradle directories, in place, before calling the existing uninstaller.
; No data, registry or user profile directory is removed by these hooks.
!macro ecShortenAndroidBuild plugin suffix
  IfFileExists "$R8\resources\app.asar.unpacked\node_modules\@capacitor\${plugin}\android\build\*.*" 0 ec_done_${suffix}
  StrCpy $R9 0
  ec_slot_${suffix}:
    IntOp $R9 $R9 + 1
    IfFileExists "$R8\.ec-${suffix}-$R9" ec_slot_${suffix}
    ClearErrors
    Rename "$R8\resources\app.asar.unpacked\node_modules\@capacitor\${plugin}\android\build" "$R8\.ec-${suffix}-$R9"
    IfErrors 0 ec_done_${suffix}
    MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "Windows could not prepare the old ${plugin} build folder in $R8 for upgrade. Check folder access and retry." /SD IDCANCEL IDRETRY ec_slot_${suffix}
    SetErrorLevel 42
    Abort
  ec_done_${suffix}:
!macroend

!macro ecPrepareLegacy
  Push $R9
  !insertmacro ecShortenAndroidBuild "local-notifications" "ln"
  !insertmacro ecShortenAndroidBuild "filesystem" "fs"
  !insertmacro ecShortenAndroidBuild "share" "sh"
  !insertmacro ecShortenAndroidBuild "android" "an"
  Pop $R9
!macroend

; Closing the window normally hides EC in the tray. Send its cooperative
; shutdown signal only when installing/uninstalling, never on wizard startup.
!macro customCheckAppRunning
  Push $R8
  Push $R7
  Push $R6
  StrCpy $R8 "$INSTDIR"
  !ifndef BUILD_UNINSTALLER
    ReadRegStr $R7 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    StrCmp $R7 "" +2
      StrCpy $R8 $R7
  !endif
  IfFileExists "$R8\${UNINSTALL_FILENAME}" 0 ec_return
  IfFileExists "$R8\resources\app.asar" 0 ec_return
  IfFileExists "$R8\${APP_EXECUTABLE_FILENAME}" 0 ec_prepare
  ec_request:
    nsProcess::_FindProcess "${APP_EXECUTABLE_FILENAME}"
    Pop $R7
    StrCmp $R7 0 0 ec_prepare
    DetailPrint "Waiting for Easy Commercial to save and close..."
    Exec '"$R8\${APP_EXECUTABLE_FILENAME}" --shutdown-for-update'
    StrCpy $R6 60
  ec_wait:
    Sleep 250
    nsProcess::_FindProcess "${APP_EXECUTABLE_FILENAME}"
    Pop $R7
    StrCmp $R7 0 0 ec_prepare
    IntOp $R6 $R6 - 1
    IntCmp $R6 0 0 ec_wait ec_wait
    MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "Easy Commercial is still running. Save your work, choose Exit from its tray menu, then retry." /SD IDCANCEL IDRETRY ec_request
    SetErrorLevel 41
    Abort
  ec_prepare:
    !ifndef BUILD_UNINSTALLER
      !insertmacro ecPrepareLegacy
    !endif
  ec_return:
    Pop $R6
    Pop $R7
    Pop $R8
    ClearErrors
!macroend
