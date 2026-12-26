<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg">
  <img alt="ai-instances: run independent Claude Code, Copilot and Codex instances side by side" src="docs/assets/banner-light.svg" width="100%">
</picture>

<br/>

[![Tests](https://img.shields.io/github/actions/workflow/status/ribeirohugo/ai-instances/test-and-lint.yml?branch=main&style=flat-square&label=tests&logo=githubactions&logoColor=white)](https://github.com/ribeirohugo/ai-instances/actions/workflows/test-and-lint.yml)
[![Release](https://img.shields.io/github/v/release/ribeirohugo/ai-instances?include_prereleases&style=flat-square&color=3456e0&logo=github)](https://github.com/ribeirohugo/ai-instances/releases)
[![Go](https://img.shields.io/github/go-mod/go-version/ribeirohugo/ai-instances?filename=core%2Fgo.mod&style=flat-square&logo=go&logoColor=white&color=00ADD8)](core/go.mod)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-7a91ee?style=flat-square)](#-install)
[![License: MIT](https://img.shields.io/badge/license-MIT-b3c0f6?style=flat-square)](LICENSE)

**[Why?](#-why-not-just-an-alias)** · **[Install](#-install)** · **[Quick start](#-quick-start)** · **[Desktop app](#%EF%B8%8F-desktop-app)** · **[How it works](#-how-it-works)** · **[Commands](#-commands)** · **[Docs](docs/README.md)** · **[FAQ](docs/faq.md)**

</div>

<br/>

**ai-instances** runs several fully independent instances of your AI command line tools on one machine: [Claude Code](https://claude.com/claude-code), [GitHub Copilot CLI](https://docs.github.com/copilot/how-tos/copilot-cli) and [OpenAI Codex CLI](https://developers.openai.com/codex/cli). For example, a work account and a personal account of each. Every instance gets its own command, login, settings, MCP servers and history. Your original `claude`, `copilot` and `codex` stay exactly as they are.

A handful of familiar commands manage everything: `create`, `ls`, `run`, `inspect`, `rename`, `rm`, `prune`. It comes as one small Go binary for every platform, plus an optional desktop app.

<p align="center">
  <img src="docs/assets/terminal.svg" alt="Terminal session: ai-instances create claude-work, create copilot-work, ls, then both commands" width="860">
</p>

## ✨ Highlights

<table>
<tr>
<td width="33%" valign="top">

### 🔐 Truly separate
Every instance has its own login, settings, instructions, skills, MCP servers, plugins and history.

</td>
<td width="33%" valign="top">

### ⚡ One command each
`claude-work`, `copilot-personal`, `codex-client-a`… Run them **at the same time** in different terminals. Each takes the same arguments as the AI it runs.

</td>
<td width="33%" valign="top">

### 🧩 Zero patching
It uses each AI's own config folder variable. Launchers call the AI by name, so they **keep working through every update**.

</td>
</tr>
<tr>
<td valign="top">

### 🏷️ Know where you are
Claude Code and Copilot show the instance's name in their status line and startup message. `AI_INSTANCE` is set for your own scripts and prompts.

</td>
<td valign="top">

### 🖥️ Desktop app
A visual dashboard with status, accounts, login state, config editors and actions for every AI. Every change goes through the CLI.

</td>
<td valign="top">

### 🛡️ Safe by design
It only touches files it created, never copies logins, never modifies your originals, and asks before deleting anything.

</td>
</tr>
</table>

## 🤔 Why not just an alias?

You can! `alias claude-work='CLAUDE_CONFIG_DIR=~/.claude-work claude'` is the core of it, and ai-instances uses the same variables. If one alias does the job for you, keep it. ai-instances is for the rest:

| | A shell alias | ai-instances |
|---|---|---|
| Works in bash, zsh, PowerShell, cmd and Git Bash, and from scripts and other tools | One shell, interactive only | ✅ Real commands on your `PATH` |
| One way of working for every AI | A different variable for each | ✅ Same commands for all |
| Which account does each one use? | Start each and ask | ✅ `ai-instances ls` |
| Start from your current setup without copying your login | `cp -r` and hope | ✅ `--copy-config` / `clone` copy an allowlist, never credentials |
| Rename, remove, restore | By hand | ✅ Only touches its own files, asks before deleting |
| Two instances on one account, a token variable that overrides every login, `PATH` problems | – | ✅ `ai-instances doctor` |

## 📦 Install

> [!NOTE]
> Install the AIs you want to use first: `claude`, `copilot` or `codex` on your `PATH`. You only need the ones you make instances of.

<table>
<tr><th>🪟 Windows (PowerShell)</th><th>🍎 macOS · 🐧 Linux</th></tr>
<tr>
<td>

```powershell
irm https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.ps1 | iex
```

</td>
<td>

```sh
curl -fsSL https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.sh | sh
```

</td>
</tr>
</table>

**Windows, from cmd or Explorer:** download [`install.bat`](install.bat) and double-click it, or run this in cmd:
```bat
curl -fsSLO https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.bat && install.bat
```
It runs `install.ps1` for you, so it does exactly the same thing.

The installer downloads the release for your system, **verifies its checksum**, and puts `ai-instances` in `~/.local/bin`, the same folder the native Claude Code installer uses. Open a new terminal afterwards.

- **Update:** run the installer again. It never replaces a newer version. The desktop app updates itself and the command.
- **Pin a version:** set `AI_INSTANCES_VERSION=v0.1.0` before running it.
- **From source** (Go 1.27): `cd core && go run ./cmd/ai-instances self install`
- **Desktop app:** it comes with the CLI. The Windows installer installs the command too, unless you untick it; everywhere else the app offers to when it starts. See [Desktop app](#%EF%B8%8F-desktop-app).
- **Rather not pipe a script into your shell?** Read [`install.sh`](install.sh) / [`install.ps1`](install.ps1) first (they're short), or download the archive for your system from [Releases](https://github.com/ribeirohugo/ai-instances/releases) yourself. Each release file comes with a signed [build provenance attestation](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations), so you can check it was built by this repository's release workflow and not changed since:
  ```sh
  gh attestation verify ai-instances_linux_amd64.tar.gz --repo ribeirohugo/ai-instances
  ```

Using [claude-instances](https://github.com/ribeirohugo/claude-instances)? Both can be installed: each only manages the instances it made. See the [FAQ](docs/faq.md).

## 🚀 Quick start

```sh
# 1. Create instances. The name is the command, and starts with the AI
ai-instances create claude-work
ai-instances create copilot-work
ai-instances create codex-personal --copy-config  # starting from your ~/.codex setup

# 2. Start one, and log in
copilot-work

# 3. See everything at a glance
ai-instances ls
```

```
NAME                 AI                  ACCOUNT                        LAST USED         CONFIG
claude               Claude Code         me@example.com                 2026-12-11 09:35  ~/.claude
claude-work          Claude Code         me@acme.dev                    2026-12-11 14:52  ~/.ai-instances/claude-work
copilot              GitHub Copilot CLI  octocat                        2026-12-10 21:14  ~/.copilot
copilot-work         GitHub Copilot CLI  octocat-acme                   2026-12-11 15:20  ~/.ai-instances/copilot-work
codex-work           OpenAI Codex CLI    (logged in)                    2026-12-11 16:03  ~/.ai-instances/codex-work
```

> [!IMPORTANT]
> **Log in to each new Copilot instance yourself.** Copilot keeps its logins in the system keychain, shared by all its instances, and each instance only remembers which user it last used. Until you run `/login` in a new one, Copilot may start with a login it finds elsewhere: another instance's, or the GitHub CLI's. Check with `/user`. After that, each instance stays on its own account.

> [!TIP]
> Want plain `copilot` to use an instance in the current shell only?
> `ai-instances env copilot-work | iex` (PowerShell) or `eval "$(ai-instances env copilot-work)"` (bash/zsh). Then `env copilot` switches back.

After the AI, names use lowercase letters, digits and dashes: `claude-work`, `copilot-client-a`. **Logins and history are never copied.**

More in the **[Getting started guide →](docs/getting-started.md)**

## 🖥️ Desktop app

A visual home for all your instances. It is built with Electron, React and Material UI, and runs on Windows, macOS and Linux. It's optional: the CLI does everything on its own.

**Download** the Windows installer (or portable `.exe`) and the Linux AppImage from [Releases](https://github.com/ribeirohugo/ai-instances/releases). They aren't code-signed yet, so Windows SmartScreen asks you to confirm (**More info → Run anyway**). On macOS, [build it from source](docs/desktop-app.md#get-the-app) for now.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/instances-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/screenshots/instances-light.png">
  <img alt="AI Instances desktop app: the instances list with status, account, plan, last use and size" src="docs/assets/screenshots/instances-light.png">
</picture>

<table>
<tr>
<td width="50%"><img src="docs/assets/screenshots/create-dark.png" alt="Create instance dialog: pick the AI, name it, and see the equivalent CLI command"></td>
<td width="50%"><img src="docs/assets/screenshots/actions-dark.png" alt="Actions of a Codex instance: log in, log out, doctor, MCP servers"></td>
</tr>
<tr>
<td align="center"><sub><b>Create</b>: pick the AI, see the equivalent command</sub></td>
<td align="center"><sub><b>Actions</b>: login, doctor, MCP, plugins</sub></td>
</tr>
</table>

- **At a glance:** the AI, running/idle status (for Claude Code also which sessions are working or need you), account, login state, last use and disk size of every instance, and plan usage for Claude Code.
- **Start the 5-hour session** of a Claude plan with one click, or automatically if you turn that on. It sends a tiny message, only when no session is running.
- **Manage:** create, clone, rename, delete and restore instances. Every dialog shows the equivalent CLI command.
- **Open in terminal:** Windows Terminal, Terminal.app or your Linux terminal, with an optional project folder, continuing the last conversation, and extra arguments. For Claude Code also the model, effort, permission mode, a Git worktree, Chrome and Remote Control.
- **Projects:** find the Git repositories in the folders your instances trust, or add folders yourself. Keep a task list for each, and open any AI there with the model, effort and task you pick. Schedule a prompt for a set time, or for when your next 5-hour session or week starts.
- **Folder rules:** give each instance a start folder, and link folders to instances: the app asks before it opens the wrong one there.
- **Compare** two instances, and copy settings, skills or agents between them.
- **Skills & agents:** list, create, edit, delete and turn off the skills, agents and commands of your Claude Code instances, all in one page or one instance at a time, and see about how much context they take in every session.
- **Trusted folders:** see where each instance starts without asking, and make it ask again.
- **Health:** what `ai-instances doctor` finds, with buttons to fix it.
- **Tray and notifications:** keep it running with the window closed, and get told when a Claude Code session needs you, at 80% of a plan limit, when it resets, or when a login expires.
- **Edit:** the settings and instructions of each instance: `settings.json`, `CLAUDE.md`, `copilot-instructions.md`, `mcp-config.json`, `config.toml`, `AGENTS.md`.
- **Built-in terminal panel** (<kbd>Ctrl</kbd>+<kbd>`</kbd>): shows every command the app runs, and lets you type your own.
- **Light and dark** themes that follow your system.
- **Updates:** the app tells you when there is a new version, and downloads and installs it when you say so. The CLI comes with it.
- **Settings** in tabs, which you can export to a file and import on another computer.

The login and usage checks never send a prompt, so they never use tokens. Only starting a 5-hour session does, when you click it or turn on doing it automatically, the prompts you schedule, and the built-in assistant, when you ask it something. The app makes only two network requests on its own, the usage check and the update check, and you can turn each off in **Settings → Privacy**. Read the **[Desktop app guide →](docs/desktop-app.md)**

## 🧠 How it works

Each AI keeps its login, settings and history in one folder, and has a variable that moves it. An instance is a tiny launcher script that sets that variable to its own folder, then runs the normal command:

```mermaid
flowchart LR
    W["<b>claude-work</b>"] -- "CLAUDE_CONFIG_DIR" --> CW[("~/.ai-instances/claude-work")]
    C["<b>copilot-work</b>"] -- "COPILOT_HOME" --> PW[("~/.ai-instances/copilot-work")]
    X["<b>codex-work</b>"] -- "CODEX_HOME" --> XW[("~/.ai-instances/codex-work")]
    CW -.- CC{{"your claude"}}
    PW -.- PC{{"your copilot"}}
    XW -.- XC{{"your codex"}}
```

| | Claude Code | GitHub Copilot CLI | OpenAI Codex CLI |
|---|---|---|---|
| Config folder variable | `CLAUDE_CONFIG_DIR` | `COPILOT_HOME` | `CODEX_HOME` |
| Original's folder | `~/.claude` | `~/.copilot` | `~/.codex` |
| Login | In the folder (macOS: Keychain) | System keychain, one entry per GitHub user; the folder says which user is active | In the folder (or the keychain, per folder, if you configure it) |
| Account shown by `ls` | Email and organization | GitHub user name | Only whether it is logged in |
| Copied by `--copy-config` | `CLAUDE.md`, `settings.json`, `keybindings.json`, `skills/`, `agents/`, `commands/` | `copilot-instructions.md`, `settings.json`, `lsp-config.json`, `instructions/`, `skills/`, `agents/`, `hooks/` | `AGENTS.md`, `config.toml`, `prompts/`, `skills/`, `rules/` |
| Name badge | Status line and startup message | Status line and startup message | Not available |
| Plan usage in the desktop app | Yes | No | No |

The AI programs themselves (and their updates) and your project files are shared by all instances.

Deep dive: **[How it works →](docs/how-it-works.md)**

## 📖 Commands

| Command | What it does |
|---|---|
| `create <name>` | Create an instance, e.g. `claude-work` or `copilot-work`. Options: `--copy-config`, `--from <name>`, `--no-badge`, `--no-share`, `--force` |
| `clone <src> <new>` | New instance with the config of another one of the same AI (no login or history) |
| `ls` | List instances and originals, AI by AI. Options: `-a` (also removed ones), `-s` (sizes), `-q` (names only), `--json` |
| `run <name> [args…]` | Start an instance. Extra arguments go to the AI, e.g. `run claude-work -c` |
| `inspect <name>` | Launchers, config folder, account and org, last use, size (`--json`) |
| `rename <old> <new>` | Rename the command and move the config folder |
| `rm <name>…` | Remove the commands but keep the config folders. `--purge` deletes them too, `--all` takes every instance |
| `prune` | Delete config folders kept by earlier `rm`s |
| `share <name>…` | Claude Code: load your `~/.claude/CLAUDE.md` in an instance too (new instances do by default). `unshare` stops it, `--all` takes every instance |
| `sync <from> <to> [item…]` | Compare the setup of two instances, and copy settings, skills or agents between them (`--all` for everything that differs). Never logins or history |
| `env <name>` | Print the line that points the plain command at an instance in the current shell |
| `sessions [<name>]` | List, search, read (`show`), continue (`resume`) and delete (`rm`) the conversations of Claude Code, Copilot and Codex instances. `resume` opens the session in the folder it ran in |
| `hi <name>…` | Claude Code: start the 5-hour session of the plan with a tiny message, only if none is running. `--all` takes every instance |
| `doctor` | Check the setup and say how to fix it: AIs and launchers on `PATH`, stale launchers, two instances on one account, variables that override logins |
| `completion <shell>` | <kbd>Tab</kbd> completion for bash, zsh, fish and PowerShell, instance names included |
| `self status \| install \| uninstall` | Manage the `ai-instances` command itself |

Aliases: `add`/`new` → `create` · `list`/`ps` → `ls` · `remove` → `rm` · `start` → `run` · `mv` → `rename` · `cp` → `clone` · `history` → `sessions`

Every flag, JSON output and environment variable is in the **[CLI reference →](docs/cli-reference.md)**

## 🏷️ Seeing which instance you are in

For Claude Code and Copilot, `create` adds two settings to the instance's `settings.json`, so it shows its name inside the AI:

```json
{
  "statusLine": { "type": "command", "command": "echo copilot-work" },
  "companyAnnouncements": ["GitHub Copilot CLI instance: copilot-work"]
}
```

A setting is only added if it isn't there already, so your own status line is kept. Use `--no-badge` to skip both. Codex has no setting for custom text. Launchers also export `AI_INSTANCE=<name>` for your own scripts.

## 🛡️ Safety guarantees

- ✅ **Your originals are never modified.** Plain `claude`, `copilot` and `codex` are listed and can be inspected, run or cloned, but `rm copilot` and `rename copilot` are refused. The only change ai-instances makes in their folders is deleting sessions you name with `sessions rm`.
- ✅ **It only touches its own files.** Launchers carry a `ai-instance-managed` marker and config folders a `.ai-instance` tag. `ls`, `rm`, `rename` and `prune` ignore everything else.
- ✅ **Logins are never copied.** `--copy-config` and `clone` copy an allowlist of setup files. Copilot's MCP servers are left out too, because that file often holds tokens.
- ✅ **Deletes are deliberate.** `rm` keeps the config folder by default, and `--purge` asks you to type the name.
- ✅ **No telemetry.** The CLI never uses the network itself; only `hi` has Claude Code send a message, when you run it. The desktop app makes two, both optional: the plan usage check of Claude Code, sent to `api.anthropic.com`, and the update check, which asks GitHub for the latest release.
- ✅ **Tested for all of this.** The end-to-end tests run the real binary against a throwaway home folder on Linux, on every push.

> [!IMPORTANT]
> **For accounts you're entitled to.** ai-instances keeps separate accounts apart: work and personal, or one per client or organization. It never pools usage or switches accounts for you, and it isn't a way around plan limits. Each account remains subject to the terms of its provider.

## 🗂️ Where things live

| | Location |
|---|---|
| `ai-instances` | `~/.local/bin/ai-instances` (`.exe` on Windows) |
| Launchers | `~/.local/bin/<name>` (+ `<name>.cmd` on Windows) |
| Instance config | `~/.ai-instances/<name>/` |

Override them with `AI_INSTANCE_BIN` (launchers and the command) and `AI_INSTANCES_DIR` (config folders).

## 🧑‍💻 Development

The repo has two parts:

| Folder | What | Stack |
|---|---|---|
| [`core/`](core/README.md) | The `ai-instances` CLI | Go 1.27, Cobra, Clean Architecture |
| [`desktop-client/`](desktop-client/README.md) | The desktop app | Electron, React, TypeScript, MUI |

```sh
cd core && go test ./...                                      # CLI: unit + end-to-end tests
cd desktop-client && npm install && npm run build:core && npm run dev   # desktop app with hot reload
```

Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for the full workflow: lint, the security audit, pre-commit hooks and releases.

## 🧹 Uninstall

```sh
ai-instances rm claude-work --purge  # optional, per instance
ai-instances self uninstall      # removes the command; your instances keep working
```

To delete **every** instance, with its login and history, run `ai-instances rm --all --purge` first. Your original `claude`, `copilot` and `codex` are never touched.

**Desktop app on Windows:** uninstall it from Windows Settings. It removes only the app, unless you tick **Delete my instances** or **Remove the ai-instances command**.

## 📄 License

[MIT](LICENSE) © Hugo Ribeiro

<sub>ai-instances is an independent project. It is not affiliated with or endorsed by Anthropic, GitHub, Microsoft or OpenAI. Claude, Claude Code, GitHub Copilot and Codex are trademarks of their owners.</sub>
