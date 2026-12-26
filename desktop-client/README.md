# AI Instances (desktop app)

> 📚 For the user guide with screenshots, see [docs/desktop-app.md](../docs/desktop-app.md). This README is for developers.

A desktop app to manage your Claude Code, GitHub Copilot CLI and Codex
instances visually: a GUI for the
[`ai-instances`](../README.md) command line tool, in the style of Docker
Desktop.

Built with the same stack as Docker Desktop: **Electron + React + TypeScript +
Material UI (MUI)**. Runs on Windows, macOS and Linux (tested on Windows 11).

What it does, and how, is in the [user guide](../docs/desktop-app.md) and in
[How it works](../docs/how-it-works.md#how-the-desktop-app-uses-the-cli). In
short: every change goes through the `ai-instances` CLI, and the app ships
with its own copy of it.

What differs between AIs is in a few places:

| What | Where |
|---|---|
| The AIs, their editable files, texts and abilities | `src/shared/tools.ts` (a test checks it against `core/internal/domain/tool.go`) |
| Commands the app can run for an instance | `src/shared/actions.ts` (a fixed list; the UI only sends an id) |
| Config folders and the files that tell the last use | `src/main/paths.ts` |
| Login checks, and plan usage for Claude Code | `src/main/account.ts` |
| Starting the 5-hour session of a Claude plan, on a click or automatically | `src/main/planSession.ts`, `src/shared/planSession.ts` |
| The assistant: its arguments and the changes it may suggest | `src/shared/assistant.ts` |
| What the assistant is told (with the guides in `../docs`, built in), and the check of what it suggests | `src/main/assistantPrompt.ts`, `src/main/assistantProposals.ts` |
| Telling which AI a process is | `src/main/processes.ts` |
| What the open sessions of Claude Code are doing | `src/main/activity.ts` |
| The options offered when opening an AI, and how a task becomes its first message | `src/shared/launch.ts` |
| The doctor fixes the app agrees to run | `src/main/health.ts` |
| Projects, their tasks and the scan | `src/main/projects.ts` |
| Scheduled prompts: when they start, and starting them | `src/main/schedules.ts`, `src/shared/schedule.ts` |
| Folder rules and start folders | `src/shared/projects.ts` |
| Reading and removing trusted folders | `src/main/trust.ts` |
| Skills, agents and commands of Claude Code: listing, editing, turning off, and what they add to the context | `src/main/library.ts`, `src/shared/library.ts` |
| Changing one key of `settings.json` without touching the rest, which the name badge needs | `src/main/jsonEdit.ts` |

The texts of the UI are in English in the code, inside `t()` (see
`src/renderer/src/i18n.ts`), and their translations in
`src/renderer/src/locales/`. A test fails when a language misses one. To add a
language, add it to `src/shared/languages.ts` and `i18n.ts`, with its file. In Arabic the
window is mirrored: commands, paths and code need `dir="ltr"` (as `Mono` has).

Login checks and actions put back the modified time of the files that tell an
instance's last use, so checking an instance does not make it look used.

## Development

Requires Node.js 22 or later.

```sh
cd desktop-client
npm install
npm run dev          # starts the app with hot reload
npm run typecheck
npm run build        # type-checks and builds to out/
npm start            # runs the built app
```

## Packaging

```sh
npm run dist         # installer for the current platform, in dist/
npm run dist:win     # Windows: NSIS installer + portable .exe
npm run dist:mac     # macOS: .dmg
npm run dist:linux   # Linux: AppImage
```

The Microsoft Store package (`npm run msix`) has a folder of its own: see
[`msix/README.md`](msix/README.md).

Build each platform's package on that platform (or in CI): Linux packages on
Linux, macOS ones on a Mac. Packaging needs Go 1.27: `npm run build:core`
builds `../core` for the target into `core-bin/`, which is bundled into the
package (`resources/core`). Set `AI_INSTANCES_VERSION` to stamp a release
version on it. Run `npm run build:core` once before `npm run dev` too.

`electron-builder.yml` names the files without spaces, and packaging writes
`latest.yml` (`latest-linux.yml`), which installed copies of the app read to
update themselves. The release workflow uploads it after the files it names;
until it is there, the app only links to the release page. In development the
app checks for new versions but does not install them.

The Windows installer also offers to install the `ai-instances` command, and
the uninstaller offers to delete the instances and the command, with pages added
in `build/installer.nsh`. To try them without touching your own installation,
build under another name, and set **both** `AI_INSTANCE_BIN` and
`AI_INSTANCES_DIR` to scratch folders in the shell you start them from.
Otherwise the uninstaller can delete your real instances:

```sh
npm run build && npm run build:core
npx electron-builder --win nsis -c.appId=test.installer -c.productName="Installer Test" -c.directories.output=dist/test
```

**Linux notes**

- "Open in terminal" uses the first of `x-terminal-emulator`, `gnome-terminal`,
  `konsole`, `xfce4-terminal`, `kitty`, `alacritty`, `wezterm` or `xterm` it finds.
- On Ubuntu 24.04 and later, AppArmor blocks Electron's sandbox for AppImages
  (a general Electron issue): start the AppImage with `--no-sandbox`, or add an
  AppArmor profile for it.
- On a minimal system (e.g. WSL), Electron needs `libnss3` and `libasound2`.

Builds are unsigned. The app icon is drawn in `build/icon.svg`; after changing
it, run `sh build/make-icons.sh` (needs ImageMagick 7) to regenerate
`build/icon.ico` (Windows) and `build/icon.png` (macOS and Linux).

## Project layout

```
src/
  main/          Electron main process
    cli.ts         finds, runs and installs the ai-instances command
    account.ts     login status of each AI, and plan usage
    planSession.ts starts the 5-hour session of a Claude plan
    assistant.ts   runs the assistant of the sidebar (also assistantPrompt.ts, assistantProposals.ts)
    codexStatus.ts reads `codex login status`
    actions.ts     runs the commands of src/shared/actions.ts
    paths.ts       folders, files and environment of an instance
    processes.ts   running-status detection
    activity.ts    which sessions are working or need the user
    runAi.ts       runs an AI for a check, and collects its output
    terminal.ts    opens an instance in a terminal window
    settings.ts    app preferences (stored in Electron's userData folder), export and import
    projects.ts    the Projects page: the list, its tasks, and finding Git repositories
    schedules.ts   starts the scheduled prompts of the projects
    recentFolders.ts folders instances were opened in
    configFiles.ts reads and saves config files, without losing a change made elsewhere
    trust.ts       the folders each AI trusts: reads them, and takes them off the list
    health.ts      reads `doctor --json` and `sync --json`
    monitor.ts     watches logins and usage in the background
    alerts.ts      decides when to notify
    tray.ts        the tray icon and its menu
    updater.ts     finds new versions, and tracks their download and installation
    installer.ts   downloads and installs them (electron-updater)
    index.ts       window and IPC handlers
  preload/       the window.api bridge (context-isolated)
  shared/        languages, types, AIs, actions and name rules used by both sides
  renderer/      React + MUI user interface
    src/components/  pages, dialogs, terminal panel, assistant, status bar
```

For screenshots and debugging, `AI_INSTANCES_DESKTOP_VIEW` opens a given
page (e.g. `instance/copilot-work/settings.json&console` or `settings/updates`; `&assistant` opens the assistant) and
`AI_INSTANCES_DESKTOP_SCREENSHOT=<file.png>` saves a screenshot of the
window after it loads, then quits. `AI_INSTANCES_DESKTOP_SCREENSHOT_SIZE=1400x950`
sets the size of the window for it.

Not affiliated with Anthropic, GitHub, OpenAI or Docker.
