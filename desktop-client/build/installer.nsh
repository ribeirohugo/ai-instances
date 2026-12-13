# Additions to electron-builder's Windows installer and uninstaller:
#
# - The installer has a page that offers to install the ai-instances command
#   too, with the copy that ships with the app (resources\core). It runs
#   'ai-instances self install', which updates an older command and leaves the
#   same or a newer one alone. Silent installs (/S) install the command as
#   well; /nocli leaves it out. Updates from the app, which run silently with
#   --updated, only update a command that is installed: they never bring back
#   one the user left out or removed.
# - The uninstaller has a page that offers to delete the instances and the
#   command too. Nothing is ticked: by default only the app goes. Instances are
#   deleted only after a second question that names them, and the originals are
#   never touched. Silent uninstalls, which every update runs, keep both;
#   /removeinstances and /removecli remove them.
#
# This file is included before the libraries its code needs, so the code is in
# macros, which electron-builder's templates insert later.

!ifndef BUILD_UNINSTALLER
  Var installCli          # "1" to install the command
  Var installCliCheckbox
!else
  Var removeInstances     # "1" to delete every instance
  Var removeCli           # "1" to remove the command
  Var removeInstancesCheckbox
  Var removeCliCheckbox
!endif

# ---- installer ----------------------------------------------------------------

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
    ${If} ${isUpdated}
    ${AndIfNot} ${FileExists} "$2\ai-instances.exe"
      StrCpy $0 "0"
      StrCpy $1 ""
      Return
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

# ---- uninstaller --------------------------------------------------------------

# In un.onInit.
!macro customUnInit
  StrCpy $removeInstances "0"
  StrCpy $removeCli "0"
  ${IfNot} ${isUpdated}
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/removeinstances" $R1
    ${IfNot} ${Errors}
      StrCpy $removeInstances "1"
    ${EndIf}
    ClearErrors
    ${GetOptions} $R0 "/removecli" $R1
    ${IfNot} ${Errors}
      StrCpy $removeCli "1"
    ${EndIf}
  ${EndIf}
  ClearErrors
!macroend

# Runs the copy of ai-instances that ships with the app, as the user who
# started the uninstaller: the files are in their home folder, and removing an
# installation for all users runs elevated, maybe as another account.
# Out: $0 = exit code (or "error"), $1 = output.
!macro runCliAsUser ARGS
  StrCpy $1 "${ARGS}"
  !insertmacro UAC_AsUser_Call Function un.runCli ${UAC_SYNCREGISTERS}|${UAC_SYNCINSTDIR}
!macroend

# The welcome page, and then ours.
!macro customUnWelcomePage
  !insertmacro MUI_UNPAGE_WELCOME
  UninstPage custom un.removePageShow un.removePageLeave

  # In: $1 = arguments.
  Function un.runCli
    nsExec::ExecToStack '"$INSTDIR\resources\core\ai-instances.exe" $1'
    Pop $0
    Pop $1
  FunctionEnd

  Function un.removePageShow
    # An installation for all users starts the uninstaller again, elevated,
    # after this page: ask there only.
    ${If} $hasPerMachineInstallation == "1"
    ${AndIf} $hasPerUserInstallation == "0"
    ${AndIfNot} ${UAC_IsAdmin}
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Instances and Command Line Tool" "Choose what else to remove. What you do not tick is kept."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      # Never remove what the user was not asked about.
      StrCpy $removeInstances "0"
      StrCpy $removeCli "0"
      Abort
    ${EndIf}

    ${NSD_CreateCheckbox} 0u 0u 300u 12u "Delete my &instances"
    Pop $removeInstancesCheckbox
    ${If} $removeInstances == "1"
      ${NSD_Check} $removeInstancesCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 12u 14u 288u 26u "Their commands, logins, settings and history. Once deleted, they cannot be recovered."
    Pop $0

    ${NSD_CreateCheckbox} 0u 44u 300u 12u "Remove the &ai-instances command"
    Pop $removeCliCheckbox
    ${If} $removeCli == "1"
      ${NSD_Check} $removeCliCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 12u 58u 288u 26u "You manage instances from your terminal with it. Instances you keep go on working without it."
    Pop $0

    ${NSD_CreateLabel} 0u 92u 300u 30u "Your original claude, copilot and codex are not instances: they are never touched."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function un.removePageLeave
    StrCpy $removeInstances "0"
    StrCpy $removeCli "0"
    ${NSD_GetState} $removeCliCheckbox $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $removeCli "1"
    ${EndIf}
    ${NSD_GetState} $removeInstancesCheckbox $0
    ${If} $0 == ${BST_CHECKED}
      !insertmacro runCliAsUser "ls --all --quiet"
      ${If} $0 != "0"
        MessageBox MB_OK|MB_ICONEXCLAMATION "Your instances could not be read, so they will be kept.$\r$\n$\r$\n$1"
      ${ElseIf} $1 != ""
        # Strings hold 1024 characters: keep room for the question.
        StrLen $2 $1
        ${If} $2 > 500
          StrCpy $1 $1 500
          StrCpy $1 "$1..."
        ${EndIf}
        MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Delete these instances, with their logins, settings and history? This cannot be undone.$\r$\n$\r$\n$1$\r$\nClose them first if they are running." IDYES +2
        Abort
        StrCpy $removeInstances "1"
      ${EndIf}
    ${EndIf}
  FunctionEnd
!macroend

# Before the app's files are removed. A failure here never stops the uninstall.
!macro customUnInstall
  ${If} $removeInstances == "1"
    deleteInstances:
    !insertmacro runCliAsUser "rm --all --purge --yes"
    ${If} $0 != "0"
      StrCpy $1 $1 700
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Some instances could not be deleted. Close them if they are running, and try again. Cancel leaves the rest where it is.$\r$\n$\r$\n$1" /SD IDCANCEL IDRETRY deleteInstances
    ${EndIf}
  ${EndIf}
  ${If} $removeCli == "1"
    !insertmacro runCliAsUser "self uninstall"
    ${If} $0 != "0"
      StrCpy $1 $1 700
      MessageBox MB_OK|MB_ICONEXCLAMATION "The ai-instances command could not be removed.$\r$\n$\r$\n$1" /SD IDOK
    ${EndIf}
  ${EndIf}
!macroend
