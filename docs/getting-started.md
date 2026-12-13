# 🚀 Getting started

This guide takes you from nothing to two AI accounts running side by side in about two minutes.

**Contents:** [Requirements](#requirements) · [Install](#1-install) · [Create instances](#2-create-your-instances) · [Log in](#3-log-in) · [Daily use](#4-daily-use) · [Use an instance in the current shell](#5-use-an-instance-in-the-current-shell) · [Tidy up](#6-rename-clone-and-remove) · [Update and uninstall](#update-and-uninstall)

---

## Requirements

- **At least one AI** installed, on your `PATH`: Claude Code (`claude`), GitHub Copilot CLI (`copilot`) or OpenAI Codex CLI (`codex`). Check with `copilot --version`, for example.
- VS Code adds a `copilot` of its own to the `PATH`, which only starts the real one and offers to install it. `ai-instances doctor` tells you when that is all you have.
- **Windows 10/11, macOS or Linux.** On Windows, PowerShell, cmd and Git Bash all work.

## 1. Install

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

**Windows, from cmd or Explorer:** download [`install.bat`](../install.bat) and double-click it, or run this in cmd:
```bat
curl -fsSLO https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.bat && install.bat
```
It runs `install.ps1` for you, so it does exactly the same thing.

The installer:

1. downloads the release for your OS and CPU from GitHub,
2. checks it against the release's `checksums.txt`,
3. runs `ai-instances self install`, which copies it to `~/.local/bin`.

It never replaces a newer version. **Open a new terminal** afterwards, then check:

```sh
ai-instances version
ai-instances doctor      # checks your AIs and the launcher folder are on PATH
```

Optional: <kbd>Tab</kbd> completion for commands and instance names (see [`completion`](cli-reference.md#completion) for zsh, fish and PowerShell):

```sh
echo 'eval "$(ai-instances completion bash)"' >> ~/.bashrc
```

<details>
<summary><b>Other ways to install</b></summary>

- **A specific release:** set `AI_INSTANCES_VERSION` first.
  ```sh
  curl -fsSL https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.sh | AI_INSTANCES_VERSION=v0.1.0 sh
  ```
  ```powershell
  $env:AI_INSTANCES_VERSION = 'v0.1.0'; irm https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.ps1 | iex
  ```
- **From a clone** (needs Go 1.27):
  ```sh
  cd core && go run ./cmd/ai-instances self install
  ```
- **With the desktop app:** it ships with its own copy of the CLI. The Windows installer installs the command too, unless you untick it. The portable version, Linux and macOS have no installer, so there the app offers to when the command is missing or older. See [Desktop app](desktop-app.md).
- **Another folder:** set `AI_INSTANCE_BIN` for both the installer and the command.

</details>

## 2. Create your instances

```sh
ai-instances create claude-work
ai-instances create copilot-work
```

The name is the command, and starts with the AI it is for: `claude-`, `copilot-` or `codex-`. Each `create` makes:

- the command, in `~/.local/bin`,
- a config folder, `~/.ai-instances/<name>`,
- for Claude Code and Copilot, a name badge in that folder's `settings.json`, so the AI shows which instance it is.

### Start from an existing setup

A new instance starts empty by default. To reuse the instructions, settings, skills and agents you already have:

```sh
ai-instances create copilot-personal --copy-config        # copy from your original ~/.copilot
ai-instances create claude-client-b --from claude-client-a # copy from another instance
ai-instances clone claude-client-a claude-client-b         # the same thing
```

Setups can only be copied between instances of the same AI, because their files are different. What is copied is in the [table](how-it-works.md#the-three-ais).

> [!IMPORTANT]
> Only setup is copied. **Logins and history are never copied.**

### Naming rules

After the AI, names use lowercase letters, digits and dashes, for example `claude-work` or `copilot-client-a`. `claude`, `copilot` and `codex` on their own are your originals.

## 3. Log in

Start each instance once and log in:

| AI | Log in | See the account |
|---|---|---|
| Claude Code | It asks the first time, or `/login` | `/status` |
| GitHub Copilot CLI | `/login` | `/user` |
| OpenAI Codex CLI | It asks the first time, or `codex-work login` | `codex-work login status` (how, not which account) |

> [!IMPORTANT]
> **Log in to each new Copilot instance yourself.** Copilot keeps its logins in the system keychain, shared by all its instances, and each instance only remembers which user it last used. Until you run `/login` in a new one, Copilot may start with a login it finds elsewhere: another instance's, or the GitHub CLI's. Check with `/user`. After that, each instance stays on its own account.

Then confirm which account each one uses:

```sh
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

`ai-instances doctor` warns if two instances ended up on the same account, or if a variable such as `GH_TOKEN` overrides the login of all of them.

## 4. Daily use

```sh
copilot-work                          # start the work instance
copilot-work --continue               # any argument of the AI works
ai-instances run copilot-work --continue  # the same, through the CLI
copilot                               # your original, as always
```

Instances can run **at the same time**, in different terminals or even in the same project folder.

Launchers also set `AI_INSTANCE=<name>`, which you can use in your own status line script, hooks or shell prompt. Don't want the badge? Create with `--no-badge`, or remove `statusLine` and `companyAnnouncements` from the instance's `settings.json`.

## 5. Use an instance in the current shell

Sometimes you want the plain command, or a tool that calls it, to use an instance. `env` prints the line that does it for the current shell only:

```powershell
ai-instances env copilot-work | iex          # PowerShell
```

```sh
eval "$(ai-instances env copilot-work)"      # bash / zsh / Git Bash
```

`ai-instances env copilot` switches Copilot back to your original, and `ai-instances env --unset` does it for every AI.

## 6. Rename, clone and remove

```sh
ai-instances rename claude-client-a claude-acme   # close the instance first
ai-instances rm claude-acme                       # removes the command, keeps the config folder
ai-instances ls -a                                # kept folders show as (removed)
ai-instances create claude-acme                   # brings it back, reusing the kept folder
ai-instances prune                                # deletes kept folders (asks first)
ai-instances rm claude-acme --purge               # removes both (asks you to type the name)
```

Deleting a Copilot instance does not delete its login from the system keychain. Run `/logout` in it first if you want that.

## Update and uninstall

**Update:** run the installer again. `self status` tells you whether the installed version is older. With the desktop app, update the app instead: it [tells you about new versions](desktop-app.md#updates), and brings the command up to date too.

**Uninstall:**

```sh
ai-instances rm claude-work --purge  # optional, per instance
ai-instances self uninstall      # removes ai-instances itself
```

The commands of your instances keep working after the tool is uninstalled. Remove them with `rm` first if you want them gone: `ai-instances rm --all --purge` deletes every instance, with its login and history.

The Windows uninstaller of the desktop app can do both for you. See [Desktop app](desktop-app.md#uninstall).

---

**Next:** [CLI reference](cli-reference.md) · [Desktop app](desktop-app.md) · [How it works](how-it-works.md)
