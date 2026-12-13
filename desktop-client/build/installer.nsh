# Additions to electron-builder's Windows installer: a page that offers to
# install the ai-instances command too, with the copy that ships with the app
# (resources\core). It runs 'ai-instances self install', which updates an older
# command and leaves the same or a newer one alone.
#
# Silent installs (/S) install the command as well; /nocli leaves it out.
# Uninstalling the app keeps the command: the user may have had it before, and
# the old version is uninstalled on every update. 'ai-instances self uninstall'
# removes it.
#
# This file is included before the libraries its code needs, so the code is in
# macros, which electron-builder's templates insert later.

!ifndef BUILD_UNINSTALLER
  Var installCli          # "1" to install the command
  Var installCliCheckbox
!endif

# In .onInit.
!macro customInit
  StrCpy $installCli "1"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/nocli" $R1
  ${IfNot} ${Errors}
    StrCpy $installCli "0"
  ${EndIf}
  ClearErrors
!macroend

# Between the folder page and the installation.
!macro customPageAfterChangeDir
  Page custom cliPageShow cliPageLeave

  Function cliPageShow
    !insertmacro MUI_HEADER_TEXT "Command Line Tool" "Choose whether to use ai-instances in your terminal too."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}

    ${NSD_CreateCheckbox} 0u 0u 300u 12u "&Install the ai-instances command"
    Pop $installCliCheckbox
    ${If} $installCli == "1"
      ${NSD_Check} $installCliCheckbox
    ${EndIf}

    ${NSD_CreateLabel} 12u 16u 288u 50u "Manage your instances from PowerShell, cmd and Git Bash, as well as from the app.$\r$\n$\r$\nIf the command is installed already, it is only updated when it is older. The app also works without it, and can install it later."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function cliPageLeave
    ${NSD_GetState} $installCliCheckbox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $installCli "1"
    ${Else}
      StrCpy $installCli "0"
    ${EndIf}
  FunctionEnd

  # Out: $0 = exit code (or "error"/"timeout"), $1 = output, $2 = the folder
  # of the command.
  Function runCliInstall
    ReadEnvStr $2 "AI_INSTANCE_BIN"
    ${If} $2 == ""
      StrCpy $2 "$PROFILE\.local\bin"
    ${EndIf}
    nsExec::ExecToStack /TIMEOUT=60000 '"$INSTDIR\resources\core\ai-instances.exe" self install'
    Pop $0
    Pop $1
  FunctionEnd
!macroend

# After the app's files are installed. A failure here never fails the setup:
# the app works with its own copy, and offers to install the command again.
!macro customInstall
  ${If} $installCli == "1"
    # The command goes in the user's home folder. An installation for all users
    # runs elevated, maybe as another account, so this runs in the installer
    # process the user started.
    !insertmacro UAC_AsUser_Call Function runCliInstall ${UAC_SYNCREGISTERS}|${UAC_SYNCINSTDIR}
    ${If} $0 != "0"
      MessageBox MB_OK|MB_ICONEXCLAMATION "AI Instances was installed, but the ai-instances command was not. You can install it from the app.$\r$\n$\r$\n$1" /SD IDOK
    ${Else}
      ${StrContains} $3 "not on your PATH" $1
      ${If} $3 != ""
        MessageBox MB_OK|MB_ICONINFORMATION "The ai-instances command was installed, but its folder is not on your PATH, so terminals will not find it or the commands of your instances.$\r$\n$\r$\nAdd this folder to your PATH environment variable:$\r$\n$2" /SD IDOK
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
