Unicode True
!addplugindir /x86-unicode "/root/.cache/electron-builder/nsis/nsis-resources-3.4.1/plugins/x86-unicode"
!include "LogicLib.nsh"
!include "x64.nsh"

SetCompressor /SOLID lzma
ManifestSupportedOS all
RequestExecutionLevel user
AutoCloseWindow true
SetOverwrite on
ShowInstDetails show

Name "Y!Retro Messenger"
Caption "Instalare Y!Retro Messenger (Windows 7 / 10 / 11)"
OutFile "../release/YRetro-Messenger-Windows-7-10-11.exe"
InstallDir "$LOCALAPPDATA\YRetroMessenger"
Icon ".win-staging\yretro.ico"

Page instfiles

VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "Y!Retro Messenger"
VIAddVersionKey "CompanyName" "Y!Retro Messenger"
VIAddVersionKey "FileDescription" "Client desktop Y!Retro Messenger (Windows 7 / 10 / 11)"
VIAddVersionKey "FileVersion" "1.0.0.0"
VIAddVersionKey "LegalCopyright" "Y!Retro Messenger"

Function .onInit
  ${If} ${RunningX64}
    SetRegView 64
  ${Else}
    SetRegView 32
  ${EndIf}

  ; Strict allowlist: Windows 10 / 11 (CurrentMajorVersionNumber >= 10)
  ClearErrors
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentMajorVersionNumber"
  ${IfNot} ${Errors}
    ${If} $0 >= 10
      Return
    ${EndIf}
  ${EndIf}

  ; Fallback check for Windows 10 / 11 via CurrentBuildNumber >= 10240
  ClearErrors
  ReadRegStr $2 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentBuildNumber"
  ${IfNot} ${Errors}
    IntOp $3 $2 + 0
    ${If} $3 >= 10240
      Return
    ${EndIf}
  ${EndIf}

  ; Strict allowlist: Windows 7 (CurrentVersion == "6.1")
  ClearErrors
  ReadRegStr $1 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentVersion"
  ${IfNot} ${Errors}
    ${If} $1 == "6.1"
      Return
    ${EndIf}
  ${EndIf}

  MessageBox MB_ICONSTOP|MB_OK "Sistem de operare incompatibil!$\r$\n$\r$\nY!Retro Messenger rulează strict pe Windows 7 (SP1), Windows 10 și Windows 11."
  Abort
FunctionEnd

Section "Install and Launch" SecMain
  InitPluginsDir

  ${If} ${RunningX64}
    StrCpy $R0 "electron-v22.3.27-win32-x64.zip"
    StrCpy $R1 "64-bit"
  ${Else}
    StrCpy $R0 "electron-v22.3.27-win32-ia32.zip"
    StrCpy $R1 "32-bit"
  ${EndIf}

  DetailPrint "Pregătire Y!Retro Messenger pentru Windows ($R1)..."
  nsExec::Exec 'cmd /C taskkill /F /IM YRetroMessenger.exe >nul 2>nul'
  Pop $9
  Sleep 300

  IfFileExists "$INSTDIR\YRetroMessenger.exe" 0 download_runtime
  IfFileExists "$INSTDIR\icudtl.dat" runtime_ready download_runtime

download_runtime:
  CreateDirectory "$INSTDIR"
  Delete "$PLUGINSDIR\electron-runtime.zip"
  DetailPrint "Se descarcă motorul desktop Electron 22 ($R1) — doar la prima instalare..."

  inetc::get /USERAGENT "electron-builder (Mozilla)" /CONNECTTIMEOUT 20 /RECEIVETIMEOUT 60 /RESUME "" "https://github.com/electron/electron/releases/download/v22.3.27/$R0" "$PLUGINSDIR\electron-runtime.zip" /END
  Pop $0

  ${If} $0 == "Cancelled"
    Abort
  ${EndIf}

  ${If} $0 != "OK"
    Delete "$PLUGINSDIR\electron-runtime.zip"
    DetailPrint "Reîncercare descărcare fără proxy ($0)..."
    inetc::get /NOPROXY /USERAGENT "electron-builder (Mozilla)" /CONNECTTIMEOUT 20 /RECEIVETIMEOUT 60 /RESUME "" "https://github.com/electron/electron/releases/download/v22.3.27/$R0" "$PLUGINSDIR\electron-runtime.zip" /END
    Pop $0
  ${EndIf}

  ${If} $0 == "Cancelled"
    Abort
  ${EndIf}

  ${If} $0 != "OK"
    Delete "$PLUGINSDIR\electron-runtime.zip"
    DetailPrint "Se încearcă serverul secundar CDN ($0)..."
    inetc::get /NOPROXY /USERAGENT "electron-builder (Mozilla)" /CONNECTTIMEOUT 20 /RECEIVETIMEOUT 60 /RESUME "" "https://cdn.npmmirror.com/binaries/electron/v22.3.27/$R0" "$PLUGINSDIR\electron-runtime.zip" /END
    Pop $0
  ${EndIf}

  ${If} $0 != "OK"
    Delete "$PLUGINSDIR\electron-runtime.zip"
    DetailPrint "Se încearcă descărcarea cu curl.exe ($0)..."
    nsExec::ExecToLog 'curl.exe -fL --connect-timeout 20 -o "$PLUGINSDIR\electron-runtime.zip" "https://github.com/electron/electron/releases/download/v22.3.27/$R0"'
    Pop $1
    ${If} $1 == 0
      StrCpy $0 "OK"
    ${EndIf}
  ${EndIf}

  ${If} $0 != "OK"
    Delete "$PLUGINSDIR\electron-runtime.zip"
    DetailPrint "Se descarcă prin PowerShell TLS 1.2 (compatibilitate Windows 7)..."
    System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("YRETRO_ZIP_URL", "https://github.com/electron/electron/releases/download/v22.3.27/$R0").r2'
    System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("YRETRO_ZIP_OUT", "$PLUGINSDIR\electron-runtime.zip").r2'
    nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "try { [Net.ServicePointManager]::SecurityProtocol = 3072 } catch {}; (New-Object Net.WebClient).DownloadFile($$env:YRETRO_ZIP_URL, $$env:YRETRO_ZIP_OUT)"'
    Pop $1
    ${If} $1 == 0
      StrCpy $0 "OK"
    ${EndIf}
  ${EndIf}

  IfFileExists "$PLUGINSDIR\electron-runtime.zip" zip_exists
  MessageBox MB_ICONSTOP|MB_OK "Nu s-a putut descărca motorul desktop Electron 22 ($R0).$\r$\nDetaliu: $0$\r$\nVerificați conexiunea la internet și încercați din nou."
  Abort

zip_exists:
  DetailPrint "Se dezarhivează motorul desktop..."
  nsisunz::Unzip "$PLUGINSDIR\electron-runtime.zip" "$INSTDIR"
  Pop $0

  ${If} $0 != "success"
    DetailPrint "Dezarhivare alternativă cu PowerShell ($0)..."
    System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("YRETRO_ZIP_OUT", "$PLUGINSDIR\electron-runtime.zip").r2'
    System::Call 'Kernel32::SetEnvironmentVariable(t, t)i ("YRETRO_INST_DIR", "$INSTDIR").r2'
    nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath $$env:YRETRO_ZIP_OUT -DestinationPath $$env:YRETRO_INST_DIR -Force"'
    Pop $1
    ${If} $1 == 0
      StrCpy $0 "success"
    ${EndIf}
  ${EndIf}

  Delete "$PLUGINSDIR\electron-runtime.zip"

  ${If} $0 != "success"
    MessageBox MB_ICONSTOP|MB_OK "Arhiva Electron nu a putut fi dezarhivată ($0). Vă rugăm să rulați din nou executabilul."
    Abort
  ${EndIf}

  Delete "$INSTDIR\resources\default_app.asar"
  Delete "$INSTDIR\YRetroMessenger.exe"
  Rename "$INSTDIR\electron.exe" "$INSTDIR\YRetroMessenger.exe"

runtime_ready:
  DetailPrint "Se instalează fișierele Y!Retro Messenger..."
  RMDir /r "$INSTDIR\resources\app"
  SetOutPath "$INSTDIR\resources\app"
  File /r ".win-staging\app\*.*"

  DetailPrint "Se creează scurtăturile Desktop și Start Menu..."
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Y!Retro Messenger"
  CreateShortCut "$SMPROGRAMS\Y!Retro Messenger\Y!Retro Messenger.lnk" "$INSTDIR\YRetroMessenger.exe" "" "$INSTDIR\resources\app\yretro.ico" 0
  CreateShortCut "$SMPROGRAMS\Y!Retro Messenger\Dezinstalează Y!Retro Messenger.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\resources\app\yretro.ico" 0
  CreateShortCut "$DESKTOP\Y!Retro Messenger.lnk" "$INSTDIR\YRetroMessenger.exe" "" "$INSTDIR\resources\app\yretro.ico" 0

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "DisplayName" "Y!Retro Messenger"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "DisplayIcon" "$INSTDIR\resources\app\yretro.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "Publisher" "Y!Retro Messenger"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "DisplayVersion" "1.0.0"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger" "NoRepair" 1

  DetailPrint "Se pornește Y!Retro Messenger..."
  Exec '"$INSTDIR\YRetroMessenger.exe"'
SectionEnd

Section "Uninstall"
  DetailPrint "Se oprește Y!Retro Messenger..."
  nsExec::Exec 'cmd /C taskkill /F /IM YRetroMessenger.exe >nul 2>nul'
  Pop $9
  Sleep 400

  DetailPrint "Se șterg scurtăturile și fișierele aplicației..."
  Delete "$DESKTOP\Y!Retro Messenger.lnk"
  RMDir /r "$SMPROGRAMS\Y!Retro Messenger"
  RMDir /r "$APPDATA\yretro-messenger"
  RMDir /r "$APPDATA\yretro-messenger-desktop"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger"

  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR"
SectionEnd
