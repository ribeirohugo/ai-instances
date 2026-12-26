# Privacy policy of AI Instances

Last updated: December 26, 2026

This policy is about the AI Instances desktop app installed from the Microsoft
Store. The app is made by Hugo Ribeiro, and its
[source code](https://github.com/ribeirohugo/ai-instances) is public.

## In short

We receive no data from the app. It has no telemetry, no analytics, no ads and
no account of its own. Everything it keeps stays on your computer.

## What the app reads on your computer

To show and manage your instances of Claude Code, GitHub Copilot CLI and OpenAI
Codex CLI, the app reads the files those tools keep in your user folder:

- the account (email or user name), organization, plan and login state;
- settings and instruction files, which you can also edit;
- the conversations those tools saved, when you open the Sessions page;
- the folders you told those tools to trust, when you open the Trusted folders tab
  or scan for projects. The app checks that they exist, and which Git repositories
  they hold;
- the branch and remote address of the projects you add;
- the list of running processes, to show which instances are in use.

None of this is sent to us.

## What the app keeps

- Your preferences, the folders you recently opened instances in, the projects
  you add with the tasks and scheduled prompts you write for them, and the last
  plan usage numbers with the account they belong to, in the app's own data
  folder. Windows deletes them when you uninstall the app. You can clear the
  recent folders in Settings → Projects.
- The instances you create, in the `.ai-instances` folder of your user folder,
  and their commands in `.local\bin`. These stay when you uninstall the app, so
  that you don't lose logins and history. To delete them, remove your instances
  in the app first, with their files, or delete those folders yourself.

## What is sent over the internet

| When | What | To |
|---|---|---|
| **Check plan usage** is on (you can turn it off in Settings → Privacy) | The login token of each Claude Code instance that is logged in, to read its plan usage. Also while the app runs in the tray | Anthropic (`api.anthropic.com`) |
| You ask the assistant something | Your messages; the app's settings and versions; the name, login state, plan, last use, size and plan usage of each instance. Not your emails, organizations, logins, files or conversations | Anthropic, through your own Claude Code |
| You start a 5-hour session, or turn on starting them automatically (off by default) | A short message, which you can change in Settings | Anthropic, through your own Claude Code |
| You schedule a prompt in a project | The prompt, when its time comes. For the next session or week, the app reads the plan usage when you schedule it | The maker of the AI you pick, through your own copy of it |

The app does not save your conversations with the assistant.

What Claude Code, GitHub Copilot CLI and OpenAI Codex CLI send when you use
them is up to those tools, under the privacy policies of
[Anthropic](https://www.anthropic.com/legal/privacy),
[GitHub](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)
and [OpenAI](https://openai.com/policies/privacy-policy/).

The Microsoft Store installs and updates the app, and may give us anonymous
totals, such as the number of downloads and crashes. Microsoft's
[privacy statement](https://privacy.microsoft.com/privacystatement) covers it.

## Children

The app is a tool for software developers. It is not aimed at children.

## Changes and contact

Changes to this policy are published on this page, with their date. For
questions, or to report a problem with the app or its assistant, open an
[issue](https://github.com/ribeirohugo/ai-instances/issues). Don't include
anything private: issues are public.
