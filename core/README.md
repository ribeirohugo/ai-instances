# ai-instances core (Go)

> 📚 Looking for user documentation? See the [docs](../docs/README.md): [getting started](../docs/getting-started.md), [CLI reference](../docs/cli-reference.md) and [how it works](../docs/how-it-works.md).

The `ai-instances` command: one Go program for Linux, macOS and Windows that
manages instances of Claude Code, GitHub Copilot CLI and OpenAI Codex CLI.

```sh
ai-instances create copilot-work       # creates the command: copilot-work
ai-instances ls                        # list them, and your originals
copilot-work                           # Copilot, work login and settings
```

## Install

Core can be installed on its own, or by the desktop app (see below).

```sh
# Linux / macOS
curl -fsSL https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.sh | sh
```

```powershell
# Windows
irm https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.ps1 | iex
```

Both (`install.sh` and `install.ps1` at the repository root) download the release for the system, check its checksum and run
`ai-instances self install`. From a clone:

```sh
cd core
go run ./cmd/ai-instances self install
```

## Commands

| Command                     | What it does                                                            |
|-----------------------------|-------------------------------------------------------------------------|
| `create <name>`             | Create an instance, e.g. `copilot-work` (`--copy-config`, `--from <name>`, `--force`, `--no-badge`, `--no-share`) |
| `clone <src> <new>`         | Create `<new>` with the config of `<src>` (no login/history)            |
| `ls`                        | List instances and originals (`-a` removed too, `-q` names, `--json`)   |
| `inspect <name>`            | Details: command, config, account, size, last use (`--json`)            |
| `run <name> [args]`         | Start an instance; extra args go to the AI                              |
| `rename <old> <new>`        | Rename an instance, config folder included                              |
| `rm <name>...`              | Remove commands; config kept unless `--purge` (`-y` to not ask); `--all` for every instance |
| `prune`                     | Delete config folders of removed instances (`-y`)                       |
| `share <name>...`           | Load `~/.claude/CLAUDE.md` in Claude Code instances (`unshare`, `--all`) |
| `sync <from> <to> [item]`   | Compare two instances, and copy settings, skills or agents (`--all`, `--json`) |
| `hi <name>...`              | Start the 5-hour session of a Claude plan, if none is running (`--all`, `--message`, `--force`) |
| `env <name>`                | Print the line that points the plain command in this shell at an instance (`-u`, `--shell sh\|powershell\|cmd`) |
| `version`                   | Print the version (`--json`)                                            |
| `self status`               | Show the installed `ai-instances` and if it is older (`--json`)     |
| `self install`              | Install this program as `ai-instances` (`--force`, `--json`)        |
| `self uninstall`            | Remove the command; instances are kept                                  |

Aliases: `add`/`new` = create, `list`/`ps` = ls, `remove` = rm, `start` = run,
`mv` = rename, `cp` = clone.

Environment: `AI_INSTANCES_DIR` (config folders, default
`~/.ai-instances`), `AI_INSTANCE_BIN` (launchers and the command,
default `~/.local/bin`), `AI_INSTANCES_SHELL` (default shell for `env`).

## Desktop app and core

People can install **core alone** or **the desktop app with core**. The app
ships a copy of the core binary for its platform and installs it only when
needed:

1. The app runs its bundled binary: `ai-instances self status --json`.

   ```json
   {
     "version": "0.2.0",
     "installed": { "path": "/home/me/.local/bin/ai-instances", "version": "0.1.0" },
     "self": false,
     "outdated": true,
     "binDir": "/home/me/.local/bin",
     "binDirOnPath": true
   }
   ```

2. `installed` is `null`: core is not installed yet, so the app offers to
   install it (`self install --json`).
3. `outdated` is `true`: the installed one is older, so the app offers to update it (`self install --json`).
4. Otherwise core is already installed, at the same or a newer version, and
   the app leaves it alone. `self install` refuses to downgrade unless it is
   given `--force`.

The Windows installer of the app runs `self install` too, when its checkbox is
ticked (`desktop-client/build/installer.nsh`). It recognizes the "not on your
PATH" warning in the output, so keep those words. The uninstaller runs
`ls --all --quiet`, `rm --all --purge --yes` and `self uninstall`, only for
what the user ticked.

`self install` never touches instances.

`ls -a --json` returns every instance in one call (no sizes), and
`inspect <name> --json` returns one with its size. Both use the keys the app
reads today (`name`, `tool`, `command`, `main`, `config`, `launchers`,
`loggedIn`, `account`, `org`, `lastUsed`, `sizeBytes`), with `lastUsed` in RFC 3339.

## Architecture

Clean Architecture: dependencies point inwards only, and each layer can be
tested without the outer ones.

```
cmd/ai-instances/      main: wires adapters into use cases and the CLI (and end-to-end tests)
internal/
  domain/                  entities and rules: AIs (tool.go), names, instances, versions.
  usecase/                 what the tool does (create, ls, rm, self install...),
                           and the ports (interfaces) it needs: ports.go
  adapter/
    filesystem/            launchers, config folders, name badge, accounts (state.go)
    runner/                finds and runs the AIs (exec on Unix, child process on Windows)
    selfinstall/           installs the program into the bin folder
  delivery/cli/            cobra commands: parse arguments, call use cases, print results
  platform/                folders per OS (home, ~/.local/bin, ~/.ai-instances)
  release/                 build version, set at release time
test/fakeai/               a stand-in for the AIs, used by the end-to-end tests
```

## Development

Requires Go 1.27.

```sh
cd core
go test ./...                 # unit and end-to-end tests
golangci-lint run ./...       # lint (v2 config: .golangci.yml)
go run ./cmd/ai-instances ls
goreleaser release --snapshot --clean   # build every platform into dist/
```

The end-to-end tests (`cmd/ai-instances/main_test.go`) build the program
and fake AI commands, then run every command in a temporary home folder. CI runs
them on Linux.

Releases: pushing a `v*` tag runs `.github/workflows/release-core.yml`,
which publishes the binaries and `checksums.txt` that the install scripts
download, each with a signed build provenance attestation.
