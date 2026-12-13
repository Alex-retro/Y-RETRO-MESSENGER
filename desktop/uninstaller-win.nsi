Unicode True
!include "LogicLib.nsh"

SetCompressor /SOLID lzma
ManifestSupportedOS all
RequestExecutionLevel user
AutoCloseWindow false
ShowInstDetails show

Name "Y!Retro Messenger — Dezinstalare"
Caption "Dezinstalare Y!Retro Messenger"
OutFile "../release/YRetro-Messenger-Uninstall.exe"
Icon ".win-staging\yretro.ico"

Page instfiles

VIProductVersion "1.0.0.0"
VIAddVersionKey "ProductName" "Y!Retro Messenger Uninstaller"
VIAddVersionKey "CompanyName" "Y!Retro Messenger"
VIAddVersionKey "FileDescription" "Dezinstalare Y!Retro Messenger (Windows 7 / 10 / 11)"
VIAddVersionKey "FileVersion" "1.0.0.0"

Section "Dezinstalare" SecUninstall
  MessageBox MB_YESNO|MB_ICONQUESTION "Sigur dorești să dezinstalezi complet Y!Retro Messenger de pe acest PC?" IDYES proceed_uninstall
  Quit

proceed_uninstall:
  DetailPrint "Se oprește Y!Retro Messenger..."
  nsExec::Exec 'cmd /C taskkill /F /IM YRetroMessenger.exe >nul 2>nul'
  Pop $9
  Sleep 400

  DetailPrint "Se șterg scurtăturile Desktop și Start Menu..."
  Delete "$DESKTOP\Y!Retro Messenger.lnk"
  RMDir /r "$SMPROGRAMS\Y!Retro Messenger"

  DetailPrint "Se elimină fișierele aplicației și datele locale..."
  RMDir /r "$LOCALAPPDATA\YRetroMessenger"
  RMDir /r "$APPDATA\yretro-messenger"
  RMDir /r "$APPDATA\yretro-messenger-desktop"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\YRetroMessenger"

  DetailPrint "Dezinstalare completă!"
  MessageBox MB_ICONINFORMATION|MB_OK "Y!Retro Messenger a fost dezinstalat complet de pe acest calculator."
SectionEnd
