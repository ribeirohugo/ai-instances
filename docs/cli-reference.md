# 📖 CLI reference

Everything `ai-instances` can do. Run `ai-instances <command> --help` for the same information in your terminal.

```
ai-instances create <name> [--copy-config | --from <name>] [--force] [--no-badge] [--no-share]
ai-instances clone <src> <new> [--force] [--no-badge] [--no-share]
ai-instances ls [-a] [-q] [-s] [--json]
ai-instances run <name> [args...]
ai-instances inspect <name> [--json]
ai-instances rename <old> <new>
ai-instances rm <name>... | --all [--purge] [--yes]
ai-instances prune [--yes]
ai-instances share <name>... | --all
ai-instances unshare <name>... | --all
ai-instances sync <from> <to> [<item>... | --all] [--json]
ai-instances env [<name>] [--unset] [--shell sh|powershell|cmd]
ai-instances sessions [ls] [<name>] [-a] [-s <text>] [-p <folder> | --here] [-n <count>] [--json]
ai-instances sessions show <name> <id> [--tools] [--thinking] [--full] [--json]
ai-instances sessions resume <name> <id> [--fork] [-- args...]
ai-instances sessions rm <name> <id>... [--yes]
ai-instances hi <name>... | --all [--message <text>] [--force]
ai-instances doctor [--json]
ai-instances completion bash|zsh|fish|powershell
ai-instances self status | install | uninstall
ai-instances help | version
```

**Commands:** [`create`](#create) · [`clone`](#clone) · [`ls`](#ls) · [`run`](#run) · [`inspect`](#inspect) · [`rename`](#rename) · [`rm`](#rm) · [`prune`](#prune) · [`share`](#share--unshare) · [`sync`](#sync) · [`env`](#env) · [`sessions`](#sessions) · [`hi`](#hi) · [`doctor`](#doctor) · [`completion`](#completion) · [`self`](#self) · [`version`](#version)
**Also:** [Aliases](#aliases) · [Names](#names) · [Originals](#originals) · [Environment variables](#environment-variables) · [JSON output](#json-output)

---

## Instances

### `create`

Creates an instance: its command, and the config folder `~/.ai-instances/<name>`. The name starts with the AI it is for.

```sh
ai-instances create claude-work
ai-instances create copilot-personal --copy-config
ai-instances create codex-client-b --from codex-client-a
```

| Flag | Description |
|---|---|
| `--copy-config` | Copy the setup of your original of the same AI. [What is copied](how-it-works.md#the-three-ais) |
| `--from <name>` | Copy the same items from another instance of the same AI instead |
| `-f`, `--force` | Rewrite the launcher if it already exists |
| `--no-badge` | Don't show the instance name inside the AI (see [name badge](#name-badge)) |
| `--no-share` | Claude Code: don't load your original's `~/.claude/CLAUDE.md` (see [`share`](#share--unshare)) |

If a config folder kept by an earlier `rm` exists for that name, `create` reuses it, which restores the instance.

#### Name badge

For Claude Code and Copilot, unless you pass `--no-badge`, `create` adds two settings to the instance's `settings.json`. Codex has no setting for custom text. Each is added only if it isn't set already:

```json
{
  "statusLine": { "type": "command", "command": "echo copilot-work" },
  "companyAnnouncements": ["GitHub Copilot CLI instance: copilot-work"]
}
```

`rename` and `clone` keep the name in these settings up to date.

#### Shared instructions

A new Claude Code instance loads your original's `~/.claude/CLAUDE.md`, unless you pass `--no-share`: `create` puts the line `@~/.claude/CLAUDE.md` in the instance's own `CLAUDE.md`. With `--copy-config`, that file is then loaded rather than copied, so its instructions don't appear twice. A config folder kept by an earlier `rm` is reused as it is. See [`share`](#share--unshare).

### `clone`

```sh
ai-instances clone <src> <new>
```

Creates `<new>` with the setup of `<src>`, exactly like `create <new> --from <src>`. `clone copilot copilot-new` copies your original. Both must be the same AI. Logins and history are never copied. Takes `--force`, `--no-badge` and `--no-share`.

### `ls`

Lists, AI by AI, your original and then its instances. An AI that is neither installed nor used is left out.

```
NAME                 AI                  ACCOUNT                        LAST USED         CONFIG
claude               Claude Code         me@example.com                 2026-12-11 09:35  ~/.claude
claude-work          Claude Code         me@acme.dev                    2026-12-11 14:52  ~/.ai-instances/claude-work
copilot              GitHub Copilot CLI  octocat                        2026-12-10 21:14  ~/.copilot
copilot-work         GitHub Copilot CLI  octocat-acme                   2026-12-11 15:20  ~/.ai-instances/copilot-work
codex-work           OpenAI Codex CLI    (logged in)                    2026-12-11 16:03  ~/.ai-instances/codex-work
```

`(logged in)` means there is a login, but the AI keeps the account's name with its credentials, which ai-instances does not open.

| Flag | Description |
|---|---|
| `-a`, `--all` | Also list config folders left behind by `rm`, shown as `(removed)` |
| `-s`, `--size` | Add a `SIZE` column with each config folder's size |
| `-q`, `--quiet` | Names only, one per line, without the originals. Handy in scripts |
| `--json` | Print JSON (see [JSON output](#json-output)) |

```sh
# Example: list the MCP servers of every instance
for i in $(ai-instances ls -q); do ai-instances run "$i" mcp list; done
```

### `run`

```sh
ai-instances run <name> [args...]
```

Starts an instance. Everything after the name goes to the AI, so `run claude-work -c` continues the last conversation. `run copilot` runs your original, even in a shell where `env` pointed it at an instance. The exit code is the AI's.

Typing `claude-work` does the same thing. `run` is useful in scripts and when the launcher folder isn't on your `PATH`.

### `inspect`

```sh
ai-instances inspect claude-work
```

```
Name:       claude-work
AI:         Claude Code
Command:    claude-work
Config:     ~/.ai-instances/claude-work
Launcher:   ~/.local/bin/claude-work
Account:    me@acme.dev (Acme Inc.)
Last used:  2026-12-11 14:52
Size:       29.6 MB
```

`--json` prints the same as one [JSON object](#json-output).

### `rename`

```sh
ai-instances rename <old> <new>
```

Renames the command and moves the config folder. **Close the instance first.** On Windows, a running instance keeps its folder locked. An instance can't be renamed to another AI, and originals can't be renamed.

### `rm`

```sh
ai-instances rm <name>...
ai-instances rm --all
```

Removes the commands of one or more instances. **The config folders are kept**, so you can bring an instance back with `create <name>`, or delete it for good later with `prune`.

| Flag | Description |
|---|---|
| `-a`, `--all` | Every instance instead of the named ones. With `--purge`, also the config folders kept by earlier `rm`s; it lists them all and asks once |
| `--purge` | Also delete the config folder (login, history, settings). Asks you to type the name |
| `-y`, `--yes` | Don't ask for confirmation |

Originals can't be removed. A Copilot login stays in the system keychain: run `/logout` in the instance first to delete it.

### `prune`

```sh
ai-instances prune [--yes]
```

Deletes the config folders kept by earlier `rm`s. It asks first (`-y` skips the question), and it only deletes folders that carry the `.ai-instance` tag.

### `share` / `unshare`

```sh
ai-instances share claude-work         # load ~/.claude/CLAUDE.md in claude-work
ai-instances share --all               # in every Claude Code instance
ai-instances unshare claude-work       # stop loading it
```

With `CLAUDE_CONFIG_DIR` set, Claude Code no longer reads your `~/.claude/CLAUDE.md`, so an instance does not get the instructions you gave your original. `share` puts the line `@~/.claude/CLAUDE.md` at the top of the instance's own `CLAUDE.md`, creating the file if needed. Claude Code then loads your original's file as well, so you edit it in one place and every instance that shares it follows. `unshare` takes the line out again, and deletes the file if nothing else is left in it. The rest of the instance's `CLAUDE.md` is never changed.

New Claude Code instances share by default. `inspect` and `doctor` say which instances don't share. Copilot and Codex can't load another file from theirs: use `--copy-config` for them.

### `sync`

```sh
ai-instances sync claude claude-work                              # compare, change nothing
ai-instances sync claude claude-work settings.json skills/review  # copy these
ai-instances sync claude-work claude-home --all                   # copy everything that differs
```

Compares the setup of two instances of the same AI, and copies parts of it from `<from>` to `<to>`. It works with the same files as `--copy-config` ([which ones](how-it-works.md#the-three-ais)), and with each skill, agent or command on its own:

```
claude -> claude-work (what sync can copy: CLAUDE.md, settings.json, keybindings.json, skills, agents, commands; never logins or history)

  different  settings.json
  missing    skills/review
  extra      agents/triage.md

Copy with: ai-instances sync claude claude-work settings.json skills/review
       or: ai-instances sync claude claude-work --all
```

| State | Meaning |
|---|---|
| `different` | Both have it, and they differ |
| `missing` | Only `<from>` has it. Copying adds it to `<to>` |
| `extra` | Only `<to>` has it. `sync` leaves it alone |
| `same` | Nothing to copy |

Each item you copy **replaces** what `<to>` had; nothing is merged. `<to>` keeps its own name badge, and whether it loads your original's instructions. `<from>` can be your original, `<to>` never can. Logins, history and sessions are never copied. If a folder of `<to>` is a link to a place outside its config folder, `sync` refuses to write there.

### `env`

Prints the shell line that makes the plain command of an AI use an instance, in the **current shell only**:

```powershell
ai-instances env copilot-work | iex            # PowerShell
```

```sh
eval "$(ai-instances env copilot-work)"        # bash, zsh, Git Bash
```

```bat
for /f "delims=" %i in ('ai-instances env copilot-work --shell cmd') do %i
```

| Flag | Description |
|---|---|
| `--shell <sh\|powershell\|cmd>` | The shell to print for. Defaults to this system's shell (Git Bash counts as `sh`), or to `AI_INSTANCES_SHELL` |
| `-u`, `--unset` | Print the line that undoes it, for the AI of `<name>`, or for all of them without a name |

It sets the AI's [config variable](how-it-works.md#the-three-ais) and `AI_INSTANCE`. `env copilot` points `copilot` back at your original.

### `sessions`

Lists, reads, continues and deletes the conversations each AI kept in an instance's config folder. It reads the three formats and changes nothing unless you run `sessions rm`.

| AI | Where its sessions are | Resumed with |
|---|---|---|
| Claude Code | `projects/<folder>/<id>.jsonl` | `claude --resume <id>` (`--fork` adds `--fork-session`) |
| Copilot | `session-state/<id>/` (`events.jsonl`, `workspace.yaml`) | `copilot --resume=<id>` |
| Codex | `sessions/YYYY/MM/DD/rollout-*-<id>.jsonl` | `codex resume <id>` |

```sh
ai-instances sessions                          # all instances and originals, newest first
ai-instances sessions claude-work -s docker    # sessions of claude-work that mention docker
ai-instances sessions show copilot-work 6f21   # read one: the id, or its first characters
ai-instances sessions resume codex-work 6f21   # continue it in this terminal
ai-instances sessions rm claude-work 6f21      # delete it
```

```
INSTANCE           ID        UPDATED               SIZE  FOLDER                                TITLE
claude-work        6f2184d9  2026-12-15 15:17  350.0 KB  ~/code/api                            (open) Fix the flaky login test
copilot            4e451cf4  2026-10-11 19:23    1.3 MB  ~/code/site                           Add an RSS feed
```

The title is the session's name (Claude Code's `/rename`, Copilot's session name), else the one Claude Code generated, else the first prompt. **(open)** means a running Claude Code or Copilot has the session open; Codex does not say.

| Command | What it does |
|---|---|
| `sessions [ls] [<name>]` | List sessions, newest first. Without a name: the originals and every instance |
| `sessions show <name> <id>` | Print the conversation: your prompts, the AI's replies, slash commands and notes |
| `sessions resume <name> <id>` | Start the instance **in the folder the session ran in**, continuing it, so it works from anywhere. Arguments after `--` go to the AI |
| `sessions rm <name> <id>...` | Delete sessions for good. It asks first |

| Flag | Command | Description |
|---|---|---|
| `-a`, `--all` | `ls` | Also list the sessions of removed instances |
| `-s`, `--search <text>` | `ls` | Only sessions whose prompts or replies contain the text (case ignored). Reads every transcript in full, so it takes a few seconds on a large history |
| `-p`, `--project <folder>` | `ls` | Only sessions that ran in this folder or below it |
| `--here` | `ls` | The same, for the current folder |
| `-n`, `--limit <count>` | `ls` | Only the newest `count` |
| `-t`, `--tools` | `show` | Also show the tools the AI used and what they returned (cut to 2000 characters) |
| `--thinking` | `show` | Also show the AI's visible reasoning |
| `--full` | `show` | Do not cut tool inputs and results |
| `--fork` | `resume` | Continue in a new session and leave this one as it is. Claude Code only |
| `-y`, `--yes` | `rm` | Do not ask for confirmation |
| `--json` | `ls`, `show` | Print as JSON |

A session id can be shortened to its first characters (at least 4), as long as only one session of that instance starts with them. `rm` deletes what the AI keeps about the session: for Claude Code the transcript, the folder next to it and its entries in `file-history/`, `session-env/` and `todos/`; for Copilot the session's folder; for Codex the rollout file. It refuses sessions that a running AI has open. Sessions of a removed instance can be listed, read and deleted, but not resumed until you restore it.

---

## ai-instances itself

### `hi`

```sh
ai-instances hi claude-work       # start its 5-hour session, if none is running
ai-instances hi --all             # your original `claude` and every Claude Code instance
```

```
claude               already running, resets at 20:20
claude-work          started
```

The 5 hours of a Claude plan's session start with your first message. `hi` sends a tiny one, with the Haiku model at low effort, so they start now. It loads no tools, instructions, plugins or MCP servers, and keeps no conversation. It uses a little of the plan, the weekly limit included. Use it with your system's scheduler to start the day's session at a fixed time.

It first asks Claude Code for the plan's usage (`/usage`), which sends no prompt and uses no tokens, and sends nothing when a session is running or when it can't tell. Instances that use an API key or a token instead of a Claude plan are skipped.

| Option | |
|---|---|
| `-a`, `--all` | Your original `claude` and every Claude Code instance |
| `-m`, `--message <text>` | What to send instead of `hi`. It can't start with `/` |
| `-f`, `--force` | Send also when it can't tell whether a session is running. Never when one is |

The exit code is 1 when a message could not be sent or it couldn't tell, and for an instance you named that has no plan login. A session that was already running is not an error.

### `doctor`

Checks the setup and says how to fix what's wrong. It only reads, and never changes anything.

```
$ ai-instances doctor
  ok    Claude Code ('claude') is on PATH
  ok    GitHub Copilot CLI ('copilot') is on PATH
  info  OpenAI Codex CLI ('codex') is not installed
        Only needed if you want instances of it.
        -> https://developers.openai.com/codex/cli
  ok    /home/me/.local/bin is on PATH
  ok    3 instance(s), each launcher uses its own config folder
  info  No login of its own yet: copilot-personal
        Until you run /login in it, Copilot may start with a login it finds elsewhere: another instance's, or the GitHub CLI's (gh).
        -> ai-instances run copilot-personal (/login to log in, /user to see the account)
  WARN  GH_TOKEN is set in this shell
        GitHub Copilot CLI uses it instead of the login of each instance, so they can all end up on one account.
        -> Unset it, here or in your shell profile, if you want each instance to use its own login.
  ok    Plain 'claude' in this shell uses your original ~/.claude
  ok    Plain 'copilot' in this shell uses your original ~/.copilot

No problems, 1 warning(s).
```

| Check | Result when it's off |
|---|---|
| Each AI is on `PATH` | **FAIL** if it has instances, or if there is no AI at all. INFO otherwise |
| `copilot` is only VS Code's helper | INFO: it offers to install the real one |
| The launcher folder is on `PATH` | WARN: your instances' commands won't be found |
| Each launcher uses its instance's config folder | WARN: e.g. after `AI_INSTANCES_DIR` changed. Fix with `create <name> --force` |
| Each instance's config folder exists | WARN: its login and settings are gone |
| No two instances of an AI (or its original) share an account | WARN: usually a login mistake. Can't be checked for Codex |
| Each Copilot instance has a login of its own | INFO: it may start with another one |
| No variable overrides the logins | WARN, only for AIs with instances. Values are never printed |
| This shell's config variables | INFO: a plain command uses an instance here (after `env`) |
| Config folders kept by `rm` | INFO: restore with `create`, or delete with `prune` |

It exits with `1` only when something stops instances from working (a **FAIL**). `--json` prints `{"ok": true, "checks": [{"status", "id", "title", "detail", "fix", "fixArgs"}]}`: `id` names the kind of check and stays the same between versions, and `fixArgs`, when there is one, holds the arguments of the `ai-instances` command that fixes it. Paste its output when you [open an issue](https://github.com/ribeirohugo/ai-instances/issues).

### `completion`

Prints a script that completes commands, flags and **instance names** with <kbd>Tab</kbd>. Names are looked up when you press <kbd>Tab</kbd>, so new and renamed instances complete straight away.

```sh
echo 'eval "$(ai-instances completion bash)"' >> ~/.bashrc     # bash
echo 'eval "$(ai-instances completion zsh)"' >> ~/.zshrc       # zsh
ai-instances completion fish > ~/.config/fish/completions/ai-instances.fish   # fish
```

```powershell
Add-Content $PROFILE 'ai-instances completion powershell | Out-String | Invoke-Expression'
```

Open a new terminal afterwards. `run <name> <Tab>` then falls back to file completion, for the arguments that go to the AI.

### `self`

| Command | Description |
|---|---|
| `self status [--json]` | Show the installed `ai-instances`: where it is, its version, and whether it is older than this binary |
| `self install [--force] [--json]` | Install or update this binary as `ai-instances` in `~/.local/bin`. Refuses to downgrade unless you pass `--force` |
| `self uninstall` | Remove the command. Instances and their launchers keep working |

`self install` never touches your instances.

### `version`

```sh
ai-instances version          # ai-instances 0.1.0
ai-instances version --json   # {"arch": "amd64", "os": "windows", "version": "0.1.0"}
```

---

## Aliases

| Alias | Command |
|---|---|
| `add`, `new` | `create` |
| `list`, `ps` | `ls` |
| `remove` | `rm` |
| `start` | `run` |
| `mv` | `rename` |
| `session`, `history` | `sessions` |
| `cat`, `read` | `sessions show` |
| `continue`, `open` | `sessions resume` |
| `remove`, `delete` | `sessions rm` |
| `cp` | `clone` |

`ai-instance` (singular) works too.

## Names

- The AI (`claude`, `copilot` or `codex`), a dash, and a label of lowercase letters, digits and dashes: `claude-work`, `copilot-client-a`.
- The labels `instance`, `instances` and `code` are reserved, because `claude-instances` and `claude-code` would clash with existing commands.
- Anything else (uppercase, spaces, dots, slashes) is refused, so a name can never escape its folder.

## Originals

Your plain `claude`, `copilot` and `codex` appear under their own names:

| Works | Refused |
|---|---|
| `ls`, `inspect copilot`, `run copilot`, `env copilot`, `clone copilot <new>`, `sessions copilot`, `sync copilot <name>` | `rm copilot`, `rename copilot`, `create copilot`, `sync <name> copilot` |

ai-instances never writes to their folders, with one exception you have to ask for: `sessions rm copilot <id>` deletes those sessions.

## Environment variables

| Variable | Default | Used for |
|---|---|---|
| `AI_INSTANCES_DIR` | `~/.ai-instances` | Where instance config folders live |
| `AI_INSTANCE_BIN` | `~/.local/bin` | Where launchers and `ai-instances` are installed. Set it for the installer too |
| `AI_INSTANCES_SHELL` | this system's shell | Default `--shell` for `env` |
| `AI_INSTANCES_VERSION` | `latest` | The release the install scripts download |

Set **by launchers**, for the AI and your own scripts:

| Variable | Value |
|---|---|
| `CLAUDE_CONFIG_DIR`, `COPILOT_HOME` or `CODEX_HOME` | The instance's config folder. Only the AI's own variable is set |
| `AI_INSTANCE` | The instance name, e.g. `copilot-work` |

## JSON output

`ls --json`, `inspect --json`, `sessions --json`, `sessions show --json`, `sync --json`, `doctor --json`, `self status --json`, `self install --json` and `version --json` print stable JSON for scripts. The desktop app reads the same output.

<details>
<summary><b><code>inspect claude-work --json</code></b></summary>

```json
{
  "name": "claude-work",
  "tool": "claude",
  "command": "claude-work",
  "main": false,
  "config": "/home/me/.ai-instances/claude-work",
  "launchers": ["/home/me/.local/bin/claude-work"],
  "loggedIn": true,
  "account": "me@acme.dev",
  "org": "Acme Inc.",
  "lastUsed": "2026-12-11T14:52:00.000Z",
  "sizeBytes": 31000460,
  "shares": true
}
```

`main` is `true` for originals. `account` is an email or a GitHub user name, and `org` an organization or a GitHub host other than github.com. Both are `null` when unknown, which can happen with `loggedIn` `true` (Codex). `shares` says whether the instance loads its original's `~/.claude/CLAUDE.md`. It is left out for originals and for AIs that can't share.

`ls --json` prints an array of the same objects, without `sizeBytes` unless you pass `-s`. A removed instance (`ls -a`) has `"command": null` and no launchers. `lastUsed` is RFC 3339, or `null` if the instance was never started.

</details>

<details>
<summary><b><code>self status --json</code></b></summary>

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

`installed` is `null` when the command isn't installed. `outdated` is `true` when the installed one is older.

</details>
