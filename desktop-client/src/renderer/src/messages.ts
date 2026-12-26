// Messages the main process and src/shared send in English, for tm() in
// i18n.ts. {error} is translated too. i18n.test.ts checks that each one is
// still in the code it comes from. More specific ones go first.

export const MESSAGES: readonly string[] = [
  // names.ts
  'Enter a name',
  'Use lowercase letters, digits and dashes, starting with a letter or digit',
  "'{name}' is reserved, pick another name",
  "An instance or config folder named '{name}' already exists",
  // account.ts, codexStatus.ts
  'The login could not be checked: {error}',
  'Claude Code (claude) was not found on PATH',
  'OpenAI Codex CLI (codex) was not found on PATH',
  'Could not read the output of claude auth status',
  'Could not read the output of codex login status',
  'ai-instances could not read this instance',
  'Not available on macOS yet: Claude Code keeps the login in the Keychain there.',
  'No Claude subscription login in this instance.',
  'The access token expired. Claude Code renews it the next time this instance runs.',
  'The server rejected this login. Log in again.',
  'This login is not allowed to read plan usage.',
  'Too many requests. Try again in a minute.',
  'Usage is unavailable right now (HTTP {status}).',
  'The usage request timed out.',
  'Could not reach Anthropic: {error}',
  'Plan usage checks are turned off in Settings.',
  'Current session',
  'Weekly · all models',
  'Weekly · {model}',
  // planSession.ts
  'This instance is not logged in.',
  'Claude Code uses another login here ({method}), not the Claude subscription, so nothing was sent. An API key or token variable may be set.',
  'The server rejected this login.',
  'The server did not say whether a session is running.',
  'Claude Code exited with code {code}',
  // assistant.ts
  'The assistant needs a Claude Code instance',
  'The assistant is still answering',
  // index.ts
  'ai-instances was found but did not run',
  'ai-instances is not installed',
  'File not found: {path}',
  'The folder this session ran in no longer exists: {path}',
  'This file is too large to be a settings file',
  // trust.ts, index.ts
  'The list of trusted folders could not be read',
  'The list of trusted folders keeps changing. Try again in a moment',
  'Close {name} first. While it runs it writes the same file, which could undo the change.',
  // library.ts
  "'{name}' already exists",
  'Write a description',
  'It is no longer there',
  '{folder} is a link to {path}. Change it there',
  'settings.json is not valid JSON. Correct it first',
  'settings.json keeps changing. Try again in a moment',
  // projects.ts, index.ts
  'This project is no longer on the list',
  'This task is no longer on the list',
  'This project has too many tasks',
  'There are too many projects on the list',
  'Write what to do',
  'This task is too long',
  'This project has too many scheduled prompts',
  // schedules.ts
  'Pick a time in the future, within a year',
  'It is not known when that starts: {error}',
  'The server did not say when the limit resets.',
  'This scheduled prompt is no longer on the list',
  'This prompt was started already',
  'Instance not found: {name}',
  // settings.ts
  'This is not a settings file exported by AI Instances',
  'This settings file was made by a newer version of AI Instances. Update the app first',
  'This settings file has no settings',
  '{name} (not a valid value)',
  'the custom path of ai-instances (set it yourself)',
  'the start folder ({path} does not exist on this computer)',
  'the start folder of {name} ({path} does not exist on this computer)',
  // terminal.ts
  'Windows Terminal (wt.exe) could not be started',
  'No terminal emulator found (tried x-terminal-emulator, gnome-terminal, konsole, xterm, ...)',
  'Launcher not found: {path}',
  'Folder not found: {path}',
  // updater.ts, installer.ts
  'The download failed: {error}',
  'The new version could not be installed: {error}',
  'the new version is not available any more',
  'GitHub did not answer in time',
  'Could not reach GitHub: {error}',
  'GitHub is limiting requests from this network. Try again later',
  'GitHub answered with an error (HTTP {status})',
  "GitHub's answer could not be read",
  // paths.ts, assistant.ts, planSession.ts. Last: it fits the ones above too.
  '{ai} was not found on PATH'
]
