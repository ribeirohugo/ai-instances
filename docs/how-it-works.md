# 🧠 How it works

ai-instances has no daemon, no proxy and no patches. It builds on one feature every supported AI has, a variable that moves its config folder, and adds small, clearly marked files around it.

**Contents:** [The idea](#the-idea) · [The three AIs](#the-three-ais) · [Launchers](#launchers) · [Config folders](#config-folders) · [Originals](#originals) · [Safety](#safety-rules) · [Adding another AI](#adding-another-ai) · [Architecture](#architecture) · [App ↔ CLI](#how-the-desktop-app-uses-the-cli)

---

## The idea

Claude Code, Copilot and Codex each keep what makes them *yours* (login, settings, instructions, history) in one folder, and read a variable that says where it is. So an "instance" is just **a command that sets that variable to its own folder and then runs the AI**:

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant L as copilot-work (launcher)
    participant C as copilot
    participant D as ~/.ai-instances/copilot-work
    You->>L: copilot-work --continue
    L->>L: set COPILOT_HOME, AI_INSTANCE=copilot-work
    L->>C: exec copilot --continue
    C->>D: read settings, active user, history
    C-->>You: Copilot, signed in as your work account
```

Because launchers call the AI **by name**, they keep working after every update, and every instance runs the same, current version.

## The three AIs

| | Claude Code | GitHub Copilot CLI | OpenAI Codex CLI |
|---|---|---|---|
| Config folder variable | `CLAUDE_CONFIG_DIR` | `COPILOT_HOME` | `CODEX_HOME` |
| Original's folder | `~/.claude` | `~/.copilot` | `~/.codex` |
| Login | `claude auth status --json`, `codex login status`, or `ai-instances inspect` for Copilot, which has no such command |
| Account shown by `ls` | Email and organization | GitHub user name | Only whether it is logged in |
| Copied by `--copy-config` | `CLAUDE.md`, `settings.json`, `keybindings.json`, `skills/`, `agents/`, `commands/` | `copilot-instructions.md`, `settings.json`, `lsp-config.json`, `instructions/`, `skills/`, `agents/`, `hooks/` | `AGENTS.md`, `config.toml`, `prompts/`, `skills/`, `rules/` |
| Name badge | Status line and startup message | Status line and startup message | Not available |
| Original's instructions | Loaded through `@~/.claude/CLAUDE.md` in the instance's `CLAUDE.md` (`share`, on by default) | Not available | Not available |
| Plan usage in the desktop app | Yes | No | No |

**Copilot logins.** The keychain entry is per GitHub user, not per folder. That has three consequences:

- Instances on *different* accounts stay apart: each folder's `config.json` says which user it uses.
- A new instance has no user yet, so Copilot may pick up any Copilot login in the keychain, or the GitHub CLI's. Run `/login` in it once.
- Two instances on the *same* account share one entry, so `/logout` in one can log out the other.

This comes from reading Copilot's published code and its documentation; GitHub does not document it as a guarantee, so check with `/user`.

**Variables that win over a login.** `COPILOT_GITHUB_TOKEN`, `GH_TOKEN` and `GITHUB_TOKEN` (Copilot), `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `CLAUDE_CODE_OAUTH_TOKEN` (Claude Code) and `CODEX_ACCESS_TOKEN` (Codex) put every instance on one account. Launchers leave them alone, because other tools may need them; `doctor` warns about them.

## Launchers

Launchers live in `~/.local/bin`.

```sh
#!/bin/sh
# ai-instance-managed
# GitHub Copilot CLI instance 'copilot-work'. Manage with: ai-instances
AI_INSTANCE=copilot-work COPILOT_HOME="$HOME/.ai-instances/copilot-work" exec copilot "$@"
```

```bat
@echo off
rem ai-instance-managed
rem GitHub Copilot CLI instance 'copilot-work'. Manage with: ai-instances
set "COPILOT_HOME=%USERPROFILE%\.ai-instances\copilot-work"
set "AI_INSTANCE=copilot-work"
copilot %*
```

On Windows both files are written, so the instance works in PowerShell, cmd **and** Git Bash. The `ai-instance-managed` marker is how ai-instances recognizes its own files.

## Config folders

```
~/.ai-instances/
├── claude-work/
│   ├── .ai-instance         ← tag: "created by ai-instances"
│   └── ...                  ← what ~/.claude has for your original
├── copilot-work/
└── codex-work/
```

- **Account** comes from `.claude.json` (Claude Code) or the active user in `config.json` (Copilot). For Codex only the presence of `auth.json` is checked: the account is inside it next to the tokens, so it is not opened.
- **Last use** is the modified time of `.claude.json`, of Copilot's session store, or of Codex's history.
- **`rm`** deletes the launchers but keeps the folder. `create <name>` reuses it, and `prune` deletes it.
- **`rename`** moves the folder. Logins in a keychain entry tied to the folder's path (Claude Code on macOS, Codex when set to use the keychain) may not follow: log in again.

Project files, such as `<project>/CLAUDE.md`, `<project>/AGENTS.md` or `<project>/.github/`, are shared by every instance that opens the project, on purpose.

## Originals

Your plain `claude`, `copilot` and `codex` appear in every list under their own names, when they are installed or were used. You can `inspect`, `run`, `env` and `clone` them, but ai-instances **does not manage them**: it never writes to their folders (the desktop app does only when you save a file of theirs, change their skills and agents, or stop trusting a folder), and `rm copilot` and `rename copilot` are refused.

## Safety rules

| Rule | How it's enforced |
|---|---|
| Only touch our own launchers | `ls`, `rm` and `rename` only act on files that contain `ai-instance-managed`. A `claude-foo` that you or another tool (claude-instances, for example) created is left alone, and `create` refuses to overwrite it without `--force` |
| Only delete our own folders | `prune` and `rm --purge` only delete folders that have the `.ai-instance` tag |
| Never modify originals | Their folders are read only. They can't be removed, renamed or used as a name |
| Never copy logins | Copying is an allowlist of setup files. `.credentials.json`, `.claude.json`, `auth.json`, `config.json`, `mcp-config.json`, `providers.json` and history are never in it |
| Never mix AIs | `clone`, `--from` and `rename` are refused between two AIs |
| Safe names | Names are an AI, a dash and `[a-z0-9][a-z0-9-]*`, so a name can't contain a path |
| Deletes are deliberate | `rm` keeps data by default. `--purge` asks you to type the name. `prune` asks first |
| No downgrades | `self install` refuses to replace a newer version without `--force` |

Each rule has end-to-end tests. They build the real binary and fake `claude`, `copilot` and `codex` commands, then run every command in a throwaway home folder on Linux.

## Adding another AI

An AI fits when it keeps its login and settings in one folder and has a variable that moves that folder.

1. Add it to `Tools` in `core/internal/domain/tool.go`.
2. Teach `core/internal/adapter/filesystem/state.go` to read its account and last use.
3. Add it to `TOOLS` in `desktop-client/src/shared/tools.ts`, its commands to `actions.ts`, its last-use files to `src/main/paths.ts` and its login check to `src/main/account.ts`. A test fails while the two lists differ.

## Architecture

```mermaid
flowchart TB
    subgraph app["desktop-client/ (Electron)"]
        R["Renderer<br/>React + MUI"] <-->|IPC via preload| MP["Main process<br/>cli.ts · account.ts · processes.ts"]
    end
    subgraph core["core/ (Go)"]
        CLI["delivery/cli<br/>cobra commands"] --> UC["usecase<br/>create, ls, rm, self install…"]
        UC --> DOM["domain<br/>names, instances, versions"]
        UC -.ports.-> AD["adapter<br/>filesystem · runner · selfinstall"]
    end
    MP -->|"runs ai-instances … --json"| CLI
    MP -->|"login checks, actions"| CC["claude · copilot · codex"]
    AD -->|"writes"| FS[("~/.local/bin<br/>~/.ai-instances")]
    AD -->|"exec"| CC
```

The Go core follows **Clean Architecture**: dependencies point inwards only, and each layer can be tested without the outer ones.

```
core/
├── cmd/ai-instances/   main: wires adapters into use cases and the CLI (+ end-to-end tests)
├── internal/
│   ├── domain/             entities and rules: AIs, names, instances, versions. No dependencies
│   ├── usecase/            what the tool does, and the ports (interfaces) it needs
│   ├── adapter/
│   │   ├── filesystem/     launchers, config folders, name badge, accounts
│   │   ├── runner/         finds and runs the AIs (exec on Unix, child process on Windows)
│   │   └── selfinstall/    installs the program into the bin folder
│   ├── delivery/cli/       cobra commands: parse arguments, call use cases, print results
│   ├── platform/           folders per OS
│   └── release/            build version, set at release time
└── test/fakeai/            a stand-in for the AIs, used by the end-to-end tests
```

## How the desktop app uses the CLI

The app reimplements nothing. Each feature maps to a CLI call or a command of the AI:

| Feature | Under the hood |
|---|---|
| List | `ai-instances ls -a --size --json` (originals, instances and removed ones, in one run) |
| Create / clone | `create <name> [--copy-config \| --from <x>] [--no-badge] [--no-share]`, `clone` |
| Shared instructions | `share <name>`, `unshare <name>` |
| Compare and copy | `sync <from> <to> --json`, `sync <from> <to> <item>...` |
| Health | `doctor --json`. Its fixes are checked against a fixed list: `create <name> --force`, `share`, `prune --yes`, `run` |
| Rename / delete | `rename <old> <new>`, `rm <name>... [--purge --yes]` |
| Restore / prune | `create <name>` (reuses the kept folder), `prune --yes` |
| Shell lines | `env <name> --shell <powershell\|cmd\|sh>` |
| Open in terminal | Runs the launcher (or the plain command for an original) in a new terminal window |
| Login | `claude auth status --json`, `codex login status`, or `ai-instances inspect` for Copilot, which has no such command |
| Plan usage | Claude Code only: the endpoint `/usage` reads, with the instance's OAuth token |
| Actions | The AI's command with arguments from a fixed allowlist, and the instance's config folder |
| Config editors | Reads and writes the files in the config folder directly. A save is refused when the file changed since it was read, and replaces the file in one step |
| Install the CLI | `self status --json` and `self install --json` with the bundled copy |
