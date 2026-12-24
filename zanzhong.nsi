Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
Name "攒钟 Zanzhong"
OutFile "攒钟-1.0.0-setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Zanzhong"
InstallDirRegKey HKCU "Software\Zanzhong" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Section "Main" SecMain
  SetOutPath "$INSTDIR"
  File /r "win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Zanzhong" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zanzhong" "DisplayName" "攒钟"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zanzhong" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zanzhong" "DisplayVersion" "1.0.0"
  CreateShortcut "$DESKTOP\攒钟.lnk" "$INSTDIR\攒钟.exe"
  CreateDirectory "$SMPROGRAMS\攒钟"
  CreateShortcut "$SMPROGRAMS\攒钟\攒钟.lnk" "$INSTDIR\攒钟.exe"
  CreateShortcut "$SMPROGRAMS\攒钟\卸载攒钟.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zanzhong"
  DeleteRegKey HKCU "Software\Zanzhong"
  Delete "$DESKTOP\攒钟.lnk"
  RMDir /r "$SMPROGRAMS\攒钟"
  RMDir /r "$INSTDIR"
SectionEnd
