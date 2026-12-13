<div align="center">

<img src="../desktop-client/build/icon.svg" width="72" alt="ai-instances logo">

# ai-instances documentation

Run several independent instances of Claude Code, GitHub Copilot CLI and Codex side by side.

</div>

<br/>

| | Guide | Read it to… |
|---|---|---|
| 🚀 | **[Getting started](getting-started.md)** | Install, create your first instances, log in and switch between them |
| 📖 | **[CLI reference](cli-reference.md)** | Look up every command, flag, alias, JSON output and environment variable |
| 🖥️ | **[Desktop app](desktop-app.md)** | Use the GUI: status, accounts, plan usage, editors and actions |
| 🧠 | **[How it works](how-it-works.md)** | Understand launchers, config folders, safety markers and the architecture |
| ❓ | **[FAQ & troubleshooting](faq.md)** | Fix a missing command, a wrong account, Copilot logins and more |
| 🧑‍💻 | **[Contributing](../CONTRIBUTING.md)** | Build, test, lint and release the CLI and the desktop app |
| 🔐 | **[Security](../SECURITY.md)** | See how logins and tokens are handled, and report a vulnerability |

## In one minute

```sh
ai-instances create claude-work        # creates the command: claude-work
ai-instances create copilot-work       # creates the command: copilot-work
ai-instances ls                        # list them, and your originals, with their accounts

claude-work                            # Claude Code, work login and settings
copilot-work                           # Copilot, work login and settings
copilot                                # your original Copilot, untouched
```

Each command is a tiny launcher. It points the AI's own config folder variable at `~/.ai-instances/<name>` and runs the normal program, so every instance has its own login, settings and history, while all of them share one install and its updates.

## Component docs

The two parts of the repository each have a README for developers:

- **[`core/`](../core/README.md)**: the Go CLI, its Clean Architecture layout, and the JSON contract the desktop app relies on.
- **[`desktop-client/`](../desktop-client/README.md)**: the Electron app, its project layout, packaging and Linux notes.
