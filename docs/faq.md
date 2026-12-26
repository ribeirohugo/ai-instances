# ❓ FAQ & troubleshooting

**Jump to:** [General](#general) · [Troubleshooting](#troubleshooting) · [Desktop app](#desktop-app)

---

## General

<details>
<summary><b>Why not just an alias like <code>COPILOT_HOME=~/.copilot-work copilot</code>?</b></summary>

That's the core idea, and ai-instances uses the same variables. If one alias works for you, keep it. See the [comparison](../README.md#-why-not-just-an-alias) for what it adds.

</details>

<details>
<summary><b>Which AIs are supported?</b></summary>

Claude Code, GitHub Copilot CLI and OpenAI Codex CLI: the command line tools. Another one can be added if it keeps its login and settings in one folder that a variable can move. See [Adding another AI](how-it-works.md#adding-another-ai).

</details>

<details>
<summary><b>Can I use it together with claude-instances?</b></summary>

Yes. They use different folders (`~/.ai-instances` and `~/.claude-instances`) and different markers, and each ignores what the other made. One name can only belong to one of them: if claude-instances has a `claude-work`, `ai-instances create claude-work` refuses to replace it. Pick another name, or remove it there first. Logins don't move over; log in again.

</details>

<details>
<summary><b>Is it OK to use several accounts like this?</b></summary>

ai-instances is meant for keeping accounts you're entitled to apart, for example a work account from your employer and your own personal one. It never pools usage, rotates accounts or switches account for you when you hit a limit, and it won't add that. Each account is still subject to its provider's terms, and it's on you to follow them.

</details>

<details>
<summary><b>Does it send any data anywhere?</b></summary>

The CLI never uses the network itself; only `hi` has Claude Code send a message, when you run it. The install scripts download a release from GitHub, and that's all. The desktop app has no telemetry. It makes two requests on its own: the plan usage check of Claude Code instances, sent to `api.anthropic.com`, and the update check, which asks GitHub for the latest release. You can turn each off in **Settings → Privacy**. Commands of an AI that you run from the app, such as Codex's `doctor`, may go online themselves. So does [starting a Claude session](desktop-app.md#starting-the-5-hour-session), which is only automatic if you turn that on, and asking the [assistant](desktop-app.md#assistant). Details in [SECURITY.md](../SECURITY.md#how-credentials-are-handled).

</details>

<details>
<summary><b>Does it work with Copilot in VS Code, or other editor extensions?</b></summary>

Not with Copilot in VS Code: it signs in through the editor's own GitHub account. Extensions that run one of these command line tools use the environment the editor was started with, so by default your originals. To use an instance, start the editor from a terminal that points at it: `eval "$(ai-instances env claude-work)"`, then `code .` (PowerShell: `ai-instances env claude-work | iex`). Or run `claude-work` in the editor's integrated terminal.

</details>

<details>
<summary><b>Will my instances break when an AI updates?</b></summary>

Launchers call the AI by name, so they always run the version you have installed. If an AI changes the files its account is in, `ls` may stop showing the account, but the instance keeps working.

</details>

<details>
<summary><b>Are my originals affected?</b></summary>

No. They show up in `ls` and in the app, but can't be removed or renamed. The only exception: the desktop app writes to their folders when you save a file of theirs in its editor, or stop [trusting a folder](desktop-app.md#trusted-folders).

</details>

<details>
<summary><b>What does <code>--copy-config</code> copy?</b></summary>

Instructions, settings, skills and the like, per AI: see the [table](how-it-works.md#the-three-ais). **Never** logins or history. Copilot's `mcp-config.json` is left out because it often holds tokens. Codex keeps its MCP servers in `config.toml`, so they are copied with it: check it if you wrote tokens there.

To copy some of it later, or from one instance to another, use [`ai-instances sync`](cli-reference.md#sync) or the **Compare** tab of the app.

</details>

<details>
<summary><b>Can I keep the config folders somewhere else?</b></summary>

Yes. Set `AI_INSTANCES_DIR` (default `~/.ai-instances`). To put the launchers somewhere other than `~/.local/bin`, set `AI_INSTANCE_BIN`, for both the installer and the command.

</details>

## Troubleshooting

> [!TIP]
> Start with **`ai-instances doctor`**. It checks the AIs and the launcher folder on `PATH`, stale launchers, shared accounts and variables that override logins, and tells you the fix for each.

<details>
<summary><b>A new Copilot instance is already logged in, with the wrong account</b></summary>

Copilot shares one keychain between its instances, and a folder without a user yet may pick up a login that is already there, or the GitHub CLI's. Run `/login` in that instance with the right account, and check with `/user`. From then on it remembers that user.

</details>

<details>
<summary><b>All my Copilot instances use the same account</b></summary>

`COPILOT_GITHUB_TOKEN`, `GH_TOKEN` or `GITHUB_TOKEN` is probably set: Copilot uses it before any saved login. `ai-instances doctor` tells you which one. Unset it in your shell profile.

</details>

<details>
<summary><b>Logging out of one Copilot instance logged out another</b></summary>

They were on the same GitHub account, so they shared one keychain entry. Log in again in the one you want to keep.

</details>

<details>
<summary><b><code>'work' does not say which AI it is for</code></b></summary>

Names start with the AI: use `claude-work`, `copilot-work` or `codex-work`.

</details>

<details>
<summary><b><code>copilot-work</code>: command not found</b></summary>

1. **Open a new terminal.** Your current one may have started before the install.
2. Check that `~/.local/bin` is on your `PATH`. `ai-instances doctor` tells you.
3. Until then, `ai-instances run copilot-work` works from anywhere.

</details>

<details>
<summary><b>"GitHub Copilot CLI was not found"</b></summary>

The `copilot` on your `PATH` is VS Code's helper, and the real one isn't installed. Run `copilot` in a terminal to install it.

</details>

<details>
<summary><b>A plain command opens with an instance's account</b></summary>

Something in your shell has set its config variable, for example an earlier `ai-instances env <name>`. Run `ai-instances env --unset` (piped to `iex`, or in `eval`) or open a new terminal.

</details>

<details>
<summary><b>macOS: two Claude Code instances show the same account</b></summary>

On macOS, Claude Code stores logins in the Keychain instead of the config folder. Run `/status` in each. If one shows the wrong account, run `/login` in it again.

</details>

<details>
<summary><b><code>rename</code> fails on Windows</b></summary>

The instance is probably still running, and Windows keeps its folder locked. Close it and try again.

</details>

<details>
<summary><b>"… already exists and was not created by ai-instances"</b></summary>

A file with that name exists in the launcher folder, but without the `ai-instance-managed` marker, so ai-instances won't touch it. It may belong to claude-instances. Pick another name, or pass `--force` if you're sure you want to replace it.

</details>

<details>
<summary><b>I removed an instance by mistake</b></summary>

Unless you used `--purge`, the config folder is still there. `ai-instances ls -a` shows it as `(removed)`, and `ai-instances create <name>` brings it back.

</details>

## Desktop app

<details>
<summary><b>Windows says the app is from an unknown publisher</b></summary>

The release builds aren't code-signed yet, so SmartScreen asks before the first start. Click **More info → Run anyway**. Every release file has a signed build provenance attestation, so you can check where it came from first: `gh attestation verify <file> --repo ribeirohugo/ai-instances`. Or [build it yourself](desktop-app.md#get-the-app).

</details>

<details>
<summary><b>The plan usage column says "Outdated" or "Unavailable"</b></summary>

The usage comes from the endpoint Claude Code's `/usage` reads, which is not a documented API. When the app can't read it, for example because you're offline, or the instance hasn't run for some hours and its access token expired, it keeps the last numbers and marks them "Outdated" with their age. If it never had any, it shows "Unavailable". Hover over it for the reason. The app tries again every minute, and when the network is back. On macOS usage isn't available, because the login is in the Keychain.

</details>

<details>
<summary><b>Copilot and Codex show no plan usage</b></summary>

Only Claude Code's can be read by the app. For Copilot, type `/usage` in a session or see your Copilot settings on GitHub; for Codex, type `/status` in a session.

</details>

<details>
<summary><b>An instance shows "access token expired"</b></summary>

The app never renews tokens itself, because doing so could log out a running session. Start the instance once and the status updates. **Start 5-hour session** also has Claude Code renew it.

</details>

<details>
<summary><b>An instance is running but shows as idle</b></summary>

The app recognizes instances started through their own command or `ai-instances run`. A plain command started after `ai-instances env <name>` is not recognized as that instance.

</details>

<details>
<summary><b>The AppImage won't start on Ubuntu 24.04</b></summary>

AppArmor blocks Electron's sandbox for AppImages. Start it with `--no-sandbox`, or add an AppArmor profile for it. On minimal systems such as WSL, install `libnss3` and `libasound2`.

</details>

---

Still stuck? [Open an issue](https://github.com/ribeirohugo/ai-instances/issues) with the output of `ai-instances version` and `ai-instances doctor`.
