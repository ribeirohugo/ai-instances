# 🔐 Security

ai-instances manages folders that hold logins of AI command line tools, so security matters here. This page explains how credentials are handled and how to report a problem.

## Reporting a vulnerability

**Please don't open a public issue for security problems.** Report them privately through GitHub's [private vulnerability reporting](https://github.com/ribeirohugo/ai-instances/security/advisories/new) (**Security** tab → **Report a vulnerability**).

Please include:

- what you found and its impact,
- steps to reproduce,
- the output of `ai-instances version`, and your OS.

You'll get an acknowledgement as soon as possible, and a fix or mitigation will be coordinated with you before anything is disclosed publicly.

## How credentials are handled

| | |
|---|---|
| **Storage** | Logins stay where each AI puts them: its config folder or the system keychain. ai-instances never stores or moves them |
| **Reading** | For `ls`, the CLI reads the account's name from Claude Code's `.claude.json` and Copilot's `config.json`. On a system without a keychain, Copilot can keep its token in that same file: only the active user's entry is used, and nothing else is shown. Codex's `auth.json` is never opened. The only token read is for the desktop app's usage check, below |
| **Copying** | `--copy-config`, `--from`, `clone` and `sync` copy an allowlist of setup files. Logins, state files, history and sessions are never copied, nor Copilot's `mcp-config.json` and `providers.json`, which often hold tokens. Settings files are copied as they are, so a token you wrote in `settings.json` or Codex's `config.toml` is copied with them |
| **Deleting** | `rm --purge` and `prune` delete config folders, after asking, and `prune` only those with the `.ai-instance` tag. A Copilot login stays in the system keychain until you `/logout` |
| **Network (CLI)** | None of its own: the CLI works offline. `hi` runs `claude`, which checks the plan's usage and sends a short message with the instance's own login. It reads no token itself. The install scripts download a release from GitHub and verify its SHA-256 checksum before running it |
| **Network (desktop app)** | The plan usage check, for Claude Code only, reads the instance's OAuth access token and sends it **only** to `api.anthropic.com`. It is never logged, and never renewed by the app. Turn it off in **Settings → Privacy** and the app reads no token. The update check asks `api.github.com` for the latest release, without any login; it can be turned off there too. With both off, the app makes no request on its own. Starting Claude's 5-hour session runs `claude` with a short message, which Claude Code sends with the instance's own login: only when you click it, or if you turn on doing it automatically (off by default, and it needs the usage check). The assistant runs `claude` the same way, only when you ask it something: it sends your messages, the app's settings, and the names and state of your instances, without emails, organizations, logins or config files. There is no telemetry |
| **Updates (desktop app)** | A new version is downloaded from this repository's GitHub releases, over HTTPS, and only after you ask for it (or turn on automatic downloads). Its SHA-512 is checked against the release's `latest.yml` before it can be installed, and installing always waits for you. The builds aren't code-signed, so there is no publisher signature to check; verify the attestation yourself if you need to know where a file came from |
| **Importing settings (desktop app)** | A settings file can't set the path of the `ai-instances` program, so importing someone else's file can't make the app run anything |
| **Assistant (desktop app)** | It runs Claude Code without tools, MCP servers, or the instance's instructions, hooks and plugins, and the app stops it if any tool or MCP server is on. What it suggests is treated as untrusted: the app rebuilds it from a fixed list of changes (`desktop-client/src/main/assistantProposals.ts`), shows it in its own words, and does it only when you click. It can't suggest the path of the `ai-instances` program |
| **Command execution** | The desktop app's actions come from a fixed allowlist (`desktop-client/src/shared/actions.ts`, `planSession.ts` for starting a session, and `assistant.ts` for the assistant; the messages of both are passed through stdin and never as an argument). The UI can't make it run anything else |

## Verifying a download

The install scripts check each archive against the release's `checksums.txt`. That catches a broken download, but both files come from the same place. To check where a file came from, use its **build provenance attestation**: the release workflow signs one for every file it publishes (CLI archives, `checksums.txt` and the desktop app), through GitHub's [artifact attestations](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations).

```sh
gh attestation verify ai-instances_linux_amd64.tar.gz --repo ribeirohugo/ai-instances
```

It succeeds only if the file was built by this repository's `.github/workflows/release-core.yml` from a tagged commit, and wasn't changed since.

## Guarding the repository

[`scripts/audit.sh`](scripts/audit.sh) runs in CI and in the pre-commit hook. It fails when a login, state or config file of a supported AI is tracked, when a tracked file contains an Anthropic, OpenAI or GitHub key or token or a private key, or when a locked npm dependency has a high or critical advisory. govulncheck checks the Go code on every push.

## Supported versions

Security fixes go into the latest release. The desktop app tells you when there is one, and updates the command too. Without it, update by running the installer again:

```sh
curl -fsSL https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.sh | sh
```

```powershell
irm https://raw.githubusercontent.com/ribeirohugo/ai-instances/main/install.ps1 | iex
```
