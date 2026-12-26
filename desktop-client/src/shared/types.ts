// Types shared by the Electron main process, the preload bridge and the UI.

import type { ActionId } from './actions'
import type { AssistantReply, AssistantRequest } from './assistant'
import type { LanguageSetting } from './languages'
import type { LibraryKind, LibraryState } from './library'
import type { ScheduleWhen } from './schedule'
import type { ToolId } from './tools'

/** One instance of an AI, as reported by `ai-instances inspect --json`. */
export interface Instance {
  /** Also the command that starts it, e.g. `copilot-work`. */
  name: string
  tool: ToolId
  /** Same as the name, or null when the instance was removed and only its config folder is left. */
  command: string | null
  config: string
  launchers: string[]
  /** The config folder has a login. */
  loggedIn: boolean
  /** Email or user name, when the AI's files show it. */
  account: string | null
  org: string | null
  /** ISO date of the last use, or null if never used. */
  lastUsed: string | null
  sizeBytes: number
  /** True for config folders kept by `rm` (shown by `ls -a` as "(removed)"). */
  removed: boolean
  /** True for an AI's original (e.g. `claude`, ~/.claude), which ai-instances never changes or removes. */
  main: boolean
  /**
   * The instance loads its original's instructions (e.g. ~/.claude/CLAUDE.md);
   * null for originals and AIs that cannot.
   */
  shares: boolean | null
}

/**
 * - logged-in: the AI has a login it considers valid.
 * - logged-out: never logged in, or logged out.
 * - expired: the login itself has expired.
 * - rejected: the login looks valid locally, but the server refused it.
 * - unknown: the check could not run (see error).
 */
export type LoginState = 'logged-in' | 'logged-out' | 'expired' | 'rejected' | 'unknown'

/** An instance's login, as its AI reports it. */
export interface LoginStatus {
  state: LoginState
  /** How it logs in, as the AI names it, e.g. `claude.ai` or `ChatGPT`. */
  method: string | null
  /** Email or user name; null when the AI does not tell. */
  user: string | null
  org: string | null
  /** Subscription plan, e.g. `pro` or `max`. */
  plan: string | null
  /** ISO date the login expires (not the short-lived access token). */
  expiresAt: string | null
  /** Why the state is unknown. */
  error: string | null
  checkedAt: number
}

/** One usage limit of a plan, e.g. the 5-hour session or the weekly limit. */
export interface UsageLimit {
  kind: string
  label: string
  /** 0-100 */
  percent: number
  /** ISO date the limit resets. */
  resetsAt: string | null
  /** As the server rates it, e.g. `normal`. */
  severity: string | null
}

/** Plan usage, as Claude Code's /usage shows it. The app cannot read that of other AIs. */
export interface PlanUsage {
  limits: UsageLimit[]
  /** Extra usage (pay as you go past the plan limits), when the plan has it. */
  extraUsage: { enabled: boolean; percent: number | null } | null
  /** Why there are no numbers. */
  error: string | null
  /** True when the server refused the login. */
  rejected: boolean
  /** The check failed for a reason that may be gone soon (offline, expired access token): try again before long. */
  retry: boolean
  /** It failed because the access token expired, which Claude Code renews when it runs. */
  expired?: boolean
  checkedAt: number
  /** When the numbers were read; null when there are none. */
  measuredAt: number | null
}

/** What starting the 5-hour session of an instance's plan did. */
export type StartSessionResult =
  | { outcome: 'started' }
  /** One was running already, so nothing was sent. */
  | { outcome: 'running'; resetsAt: string | null }
  /** It could not be checked, so nothing was sent. */
  | { outcome: 'unknown'; reason: string }
  /** `retry`: the login could not be checked, so nothing was sent and it can be tried again soon. */
  | { outcome: 'failed'; reason: string; retry?: boolean }

/** Instance name -> process ids of its AI's processes. */
export type RunningMap = Record<string, number[]>

/**
 * What an open session is doing: working on an answer, waiting for the user to
 * allow or answer something, or idle at its prompt.
 */
export type SessionState = 'working' | 'waiting' | 'idle'

/** A session that is open now, or runs in the background. Only Claude Code tells. */
export interface LiveSession {
  /** Tells it from the other sessions of its instance. */
  key: string
  /** The session id, as in SessionInfo; null while it has none. */
  id: string | null
  title: string | null
  cwd: string
  background: boolean
  /** It has a process. A background session can wait for the user without one. */
  alive: boolean
  state: SessionState
  /** What it waits for, as Claude Code says it, e.g. `permission prompt`. */
  waitingFor: string | null
}

/** Instance name -> its open sessions. Without the instances that have none. */
export type ActivityMap = Record<string, LiveSession[]>

export type CliSource = 'custom' | 'installed' | 'bundled' | 'none'

/**
 * What installing with the program bundled with the app would do: install the
 * missing command, update an older one, or nothing (null).
 */
export type CliInstallAction = 'install' | 'update' | null

/** The ai-instances command installed on this computer. */
export interface InstalledCli {
  path: string
  version: string | null
}

export interface SystemInfo {
  platform: string
  appVersion: string
  /** Installed from the Microsoft Store, which updates it. */
  storeApp: boolean
  electronVersion: string
  home: string
  binDir: string
  cli: {
    found: boolean
    source: CliSource
    path: string | null
    version: string | null
    error: string | null
    /** The installed command, when the bundled program could check; null when it is not installed. */
    installed: InstalledCli | null
    /** What the "install" button would do. */
    installAction: CliInstallAction
    /** False when the launchers folder is missing from PATH, so terminals cannot find the commands. */
    binDirOnPath: boolean
  }
  /** Version of each AI, or null when it is not installed. */
  tools: Record<ToolId, string | null>
  hasWindowsTerminal: boolean
}

/** One execution of the CLI, streamed to the UI's terminal panel. */
export interface CliRun {
  id: number
  args: string[]
  /** Shown instead of the args when one run covers several commands. */
  display?: string
  /** Background calls the app makes on its own (refreshing the list, etc.). */
  quiet: boolean
  startedAt: number
  finishedAt: number | null
  exitCode: number | null
  stdout: string
  stderr: string
}

export type ThemeSetting = 'system' | 'light' | 'dark'
export type TerminalSetting = 'auto' | 'wt' | 'console'

/** Links folders to an instance: opening another instance of its AI there asks first. */
export interface FolderRule {
  /** A folder (it covers its subfolders too), or a pattern: * is one folder name, ** any number. ~ is the home folder. */
  pattern: string
  instance: string
}

export interface AppSettings {
  language: LanguageSetting
  theme: ThemeSetting
  /** Windows only: which terminal opens an instance. */
  terminal: TerminalSetting
  /** Folder instances start in; empty means the home folder. */
  defaultCwd: string
  /** Path to the ai-instances program; empty means detect automatically. */
  cliPath: string
  /** Show the app's own background CLI calls in the terminal panel. */
  showBackground: boolean
  /**
   * Fetch plan usage from api.anthropic.com with the OAuth token of each
   * Claude Code instance.
   */
  checkUsage: boolean
  /**
   * Look for a new version of the app on GitHub, at start and a few times a day.
   * With this and checkUsage off, the app makes no network requests on its own
   * (autoStartSession needs checkUsage).
   */
  checkUpdates: boolean
  /** Download a new version as soon as it is found. Installing it is always up to the user. */
  downloadUpdates: boolean
  /** What to send to start the 5-hour session of a Claude plan. */
  sessionMessage: string
  /** Send it without being asked when no session is running, for every Claude Code instance. Uses tokens. */
  autoStartSession: boolean
  /** Folder each instance starts in, by name; one without uses defaultCwd. */
  instanceFolders: Record<string, string>
  folderRules: FolderRule[]
  /** Closing the window keeps the app running in the tray (the menu bar on macOS). */
  closeToTray: boolean
  /** System notifications: a session that needs the user, usage at 80%, a limit that reset, a login that expired. */
  notifications: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'system',
  theme: 'system',
  terminal: 'auto',
  defaultCwd: '',
  cliPath: '',
  showBackground: false,
  checkUsage: true,
  checkUpdates: true,
  downloadUpdates: false,
  sessionMessage: 'hi',
  autoStartSession: false,
  instanceFolders: {},
  folderRules: [],
  closeToTray: false,
  notifications: true
}

/** Texts of the system's dialogs, in the language of the app. */
export interface SettingsFileLabels {
  title: string
  filter: string
}

export interface PickFileLabels {
  program: string
  all: string
}

/** What importing a settings file did. */
export interface SettingsImport {
  settings: AppSettings
  /** Settings of the file that were left out, and why. */
  skipped: string[]
}

/**
 * - idle: no newer version known (not checked yet, or up to date: see checkedAt).
 * - available: there is a newer version.
 * - downloading, ready: it is being downloaded, or waits for a restart to be installed.
 * - installing: the app is about to quit and install it.
 */
export type UpdatePhase = 'idle' | 'available' | 'downloading' | 'ready' | 'installing'

/** What the app knows about a newer version of itself (and of the CLI it ships with). */
export interface UpdateState {
  phase: UpdatePhase
  checking: boolean
  /** The newer version, e.g. `0.4.0`; null when there is none. */
  version: string | null
  /** Its release page. */
  url: string | null
  /** False when the app cannot replace itself: the user downloads it from the release page. */
  canInstall: boolean
  /** Download progress, 0-100. */
  percent: number
  /** Why the last check, download or installation failed. */
  error: string | null
  /** When the last successful check ended. */
  checkedAt: number | null
}

export const NO_UPDATE: UpdateState = {
  phase: 'idle',
  checking: false,
  version: null,
  url: null,
  canInstall: false,
  percent: 0,
  error: null,
  checkedAt: null
}

export type CreateSource = { kind: 'empty' } | { kind: 'original' } | { kind: 'instance'; name: string }

export interface CreateOptions {
  name: string
  source: CreateSource
  badge: boolean
  /** Load the original's instructions (AIs with `share` only). */
  share: boolean
}

export interface StartOptions {
  /** Working folder; empty uses the default from settings. */
  cwd?: string
  /** Extra arguments for the AI, as typed (e.g. `-c`). */
  args?: string
  /** Open it in this project of the Projects page (instead of `cwd`), with one of its tasks as the first message. */
  project?: { id: string; task?: string; model?: string; effort?: string }
}

/** Something to do in a project, which an AI can be started with. */
export interface ProjectTask {
  id: string
  text: string
  done: boolean
  createdAt: number
  /** The last time an instance was opened with it, and which one. */
  started: { at: number; instance: string } | null
}

/** What a project was last opened with, offered again. */
export interface ProjectLaunch {
  instance: string
  /** '' as configured. */
  model: string
  effort: string
}

/** What became of a scheduled prompt. `missed`: the app was not running, or was offline, at its time. */
export interface ScheduleRun {
  at: number
  outcome: 'started' | 'failed' | 'missed'
  /** Why it failed. */
  error: string | null
}

/** A prompt that starts an AI in a project on its own, once. */
export interface ProjectSchedule {
  id: string
  text: string
  /** The task it was made from, which is marked as started. */
  task: string | null
  launch: ProjectLaunch
  /** The other arguments, e.g. the permission mode. */
  args: string
  when: ScheduleWhen
  /** When it starts, in ms. For the next session or week, as known when it was scheduled. */
  at: number
  createdAt: number
  /** Null while it waits. */
  run: ScheduleRun | null
}

export interface ScheduleRequest {
  text: string
  task?: string
  instance: string
  model: string
  effort: string
  args: string
  when: ScheduleWhen
  /** For `time`, in ms. */
  at?: number
}

/** A folder on the Projects page. */
export interface Project {
  id: string
  path: string
  name: string
  addedAt: number
  launch: ProjectLaunch | null
  tasks: ProjectTask[]
  schedules: ProjectSchedule[]
}

export interface GitInfo {
  /** The branch, or the start of the commit when none is checked out. */
  branch: string | null
  /** Where origin is, without any login in it, e.g. `github.com/me/app`. */
  remote: string | null
}

/** A project, and what its folder says now. */
export interface ProjectInfo extends Project {
  exists: boolean
  /** Null when it is not a Git repository. */
  git: GitInfo | null
}

export type ProjectChange =
  | { kind: 'add'; paths: string[] }
  | { kind: 'rename'; id: string; name: string }
  /** Takes it off the list. Its folder is never touched. */
  | { kind: 'remove'; id: string }
  | { kind: 'add-task'; id: string; text: string }
  | { kind: 'edit-task'; id: string; task: string; text: string }
  | { kind: 'done-task'; id: string; task: string; done: boolean }
  | { kind: 'remove-task'; id: string; task: string }
  | { kind: 'remove-schedule'; id: string; schedule: string }

/** A Git repository a scan found. */
export interface FoundProject {
  path: string
  name: string
  git: GitInfo
  /** The instances that trust it, or a folder it was found in. */
  instances: string[]
  /** It is on the list already. */
  added: boolean
}

export interface ProjectScan {
  projects: FoundProject[]
  /** There was too much to look at, so some may be missing. */
  partial: boolean
  /** Instances whose list of trusted folders could not be read. */
  unreadable: string[]
}

export interface ConfigFileContent {
  path: string
  exists: boolean
  text: string
  /** Identifies this content of the file (null: it does not exist), to notice a change on disk. */
  version: string | null
}

/** What saving a config file did. `current` is the file on disk now: the saved text, or a change made elsewhere. */
export interface ConfigSaveResult {
  /** False when the file changed on disk after it was read: nothing was written. */
  saved: boolean
  current: ConfigFileContent
}

/** A skill, agent or command of an instance (src/main/library.ts). */
export interface LibraryItem {
  kind: LibraryKind
  /** Its text, as a path in the config folder: `skills/review/SKILL.md`. */
  file: string
  /** What Claude Code and settings.json call it. */
  id: string
  /** The id, or the file name of an agent without one. */
  name: string
  description: string
  state: LibraryState
  /** Its file says that only the user can start it. */
  manual: boolean
  /** Claude Code skips it: an agent without a proper name or a description. */
  ignored: boolean
  /** It is a link to another place. */
  link: boolean
  /** About how many tokens it adds to every session. */
  tokens: number
}

export interface Library {
  items: LibraryItem[]
  /** The folders that are a link out of the config folder, and where to. Nothing is created or deleted in them. */
  links: Partial<Record<LibraryKind, string>>
}

export type EnvShell = 'powershell' | 'cmd' | 'sh'

/** A folder an instance was opened in from the app. */
export interface RecentFolder {
  path: string
  instance: string
  /** When, in ms. */
  at: number
}

export type CheckStatus = 'ok' | 'info' | 'warn' | 'fail'

/** One finding of `ai-instances doctor --json`. */
export interface DoctorCheck {
  status: CheckStatus
  /** The kind of check, e.g. `share` or `launcher`. */
  id: string
  title: string
  detail: string | null
  fix: string | null
  /** Arguments of the ai-instances command that fixes it, when there is one. */
  fixArgs: string[] | null
}

export interface DoctorReport {
  ok: boolean
  checks: DoctorCheck[]
  checkedAt: number
}

/**
 * How an item compares, from `ai-instances sync <from> <to> --json`:
 * different, missing (only in from), extra (only in to, never touched) or same.
 */
export type SyncState = 'different' | 'missing' | 'extra' | 'same'

export interface SyncPlan {
  from: string
  to: string
  /** Files and folder entries (skills/review), as slash-separated paths. */
  items: { path: string; state: SyncState }[]
}

/**
 * What to know about a trusted folder: `private` ones can hold logins or keys,
 * `broad` ones hold several projects, or the whole home folder.
 */
export type FolderRisk = 'private' | 'broad'

/** A folder an AI starts in without asking whether to trust it. */
export interface TrustedFolder {
  path: string
  exists: boolean
  risk: FolderRisk | null
}

/**
 * Something the app noticed in the background, for a system notification.
 * The UI words it, in its language.
 */
export type AppAlert =
  | { kind: 'usage'; name: string; limit: string; percent: number; resetsAt: string | null }
  | { kind: 'reset'; name: string; limit: string }
  | { kind: 'login'; name: string; state: 'expired' | 'rejected' }
  | { kind: 'session'; name: string; title: string | null; waitingFor: string | null }
  | { kind: 'schedule'; name: string; project: string; outcome: ScheduleRun['outcome']; error: string | null }

/** Texts of the tray menu, in the language of the app. */
export interface TrayLabels {
  show: string
  open: string
  quit: string
  tooltip: string
  /** Names of the plan limits, by the English one the main process uses. */
  limits: Record<string, string>
}

/** One conversation an AI kept, as reported by `ai-instances sessions --json`. */
export interface SessionInfo {
  instance: string
  /** The AI: claude, copilot or codex. */
  tool: ToolId
  /** The session id (a UUID); resuming continues it. */
  id: string
  title: string
  firstPrompt: string
  lastPrompt: string
  /** The folder the AI ran in. */
  cwd: string
  gitBranch: string | null
  /** ISO dates. */
  started: string | null
  updated: string
  sizeBytes: number
  /** The transcript file. */
  file: string
  /** True while a running AI has the session open. */
  live: boolean
  /** With a search: how often it matched, and the text around the first match. */
  matches?: number
  snippet?: string
}

export type SessionEntryKind =
  | 'prompt'
  | 'reply'
  | 'thinking'
  | 'tool-call'
  | 'tool-result'
  | 'command'
  | 'command-output'
  | 'notice'
  | 'summary'

export interface SessionEntry {
  kind: SessionEntryKind
  /** ISO date, or null when unknown. */
  time: string | null
  text: string
  /** The tool's name, for tool calls and results. */
  tool?: string
  isError?: boolean
  /** True when the text was cut short. */
  truncated?: boolean
}

export interface SessionTranscript {
  session: SessionInfo
  entries: SessionEntry[]
}

export interface SessionQuery {
  /** An instance or an original; empty for all of them. */
  instance?: string
  /** Only sessions whose prompts or replies contain this text. */
  search?: string
}

/** The API the preload script exposes to the UI as `window.api`. */
export interface Api {
  platform: string
  getSystemInfo(refresh?: boolean): Promise<SystemInfo>
  listInstances(): Promise<Instance[]>
  getRunning(): Promise<RunningMap>
  /** What the open sessions of Claude Code are doing, as last checked. */
  getActivity(): Promise<ActivityMap>
  onActivity(listener: (activity: ActivityMap) => void): () => void
  /** Local login check of each instance. No network, no tokens. */
  checkLogin(names: string[]): Promise<Record<string, LoginStatus>>
  /** Plan usage from Anthropic's server. Also confirms the login is still accepted. No tokens. */
  checkUsage(name: string): Promise<PlanUsage>
  /**
   * Starts the plan's 5-hour session with a tiny message, unless one is
   * running. `force` sends it also when that cannot be checked. Uses tokens.
   */
  startPlanSession(name: string, force: boolean): Promise<StartSessionResult>
  create(options: CreateOptions): Promise<CliRun>
  clone(source: string, name: string): Promise<CliRun>
  rename(oldName: string, newName: string): Promise<CliRun>
  remove(names: string[], purge: boolean): Promise<CliRun>
  restore(name: string): Promise<CliRun>
  prune(): Promise<CliRun>
  /** Makes an instance load its original's instructions, or stop loading them. */
  setShare(name: string, on: boolean): Promise<CliRun>
  envCommand(name: string, shell: EnvShell): Promise<string>
  /** Installs or updates the ai-instances command with the copy bundled with the app. */
  installCli(): Promise<CliRun>
  /** Runs a line typed in the terminal panel, e.g. `ls -a`. */
  exec(line: string): Promise<CliRun>
  start(name: string, options?: StartOptions): Promise<void>
  /** Runs an action of an instance's AI: in a terminal window or in the background. */
  runAction(name: string, action: ActionId): Promise<CliRun>
  readConfigFile(name: string, file: string): Promise<ConfigFileContent>
  /** Saves when the file on disk is still `base` (its version when read); otherwise writes nothing. */
  writeConfigFile(name: string, file: string, text: string, base: string | null): Promise<ConfigSaveResult>
  /** The skills, agents and commands of a Claude Code instance. Their text is read and saved as a config file. */
  getLibrary(name: string): Promise<Library>
  /** Creates one, and returns its file. */
  createLibraryItem(name: string, kind: LibraryKind, label: string, description: string): Promise<string>
  /** Turns one on or off in settings.json. Returns the library after it. */
  setLibraryState(name: string, file: string, state: LibraryState): Promise<Library>
  /** Moves one to the trash. Returns the library after it. */
  deleteLibraryItem(name: string, file: string): Promise<Library>
  openPath(path: string): Promise<void>
  openConfigFile(name: string, file: string): Promise<void>
  openExternal(url: string): Promise<void>
  pickFolder(defaultPath?: string): Promise<string | null>
  pickFile(labels: PickFileLabels): Promise<string | null>
  copyText(text: string): Promise<void>
  getSettings(): Promise<AppSettings>
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>
  /** Saves the app's settings to a file the user picks. Returns its path, or null when cancelled. */
  exportSettings(labels: SettingsFileLabels): Promise<string | null>
  /** Applies a settings file the user picks. Null when cancelled. */
  importSettings(labels: SettingsFileLabels): Promise<SettingsImport | null>
  getUpdate(): Promise<UpdateState>
  /** Looks for a new version now. */
  checkForUpdate(): Promise<UpdateState>
  downloadUpdate(): Promise<void>
  /** Quits the app, installs the downloaded version and starts it. */
  installUpdate(): Promise<void>
  onUpdate(listener: (state: UpdateState) => void): () => void
  setTitleBarColors(color: string, symbolColor: string): void
  onCliRun(listener: (run: CliRun) => void): () => void
  /** The automatic start found a 5-hour session running, or just started one. */
  onPlanSession(listener: (name: string, started: boolean) => void): () => void
  /** Conversations the AIs kept, newest first. */
  listSessions(query: SessionQuery): Promise<SessionInfo[]>
  readSession(name: string, id: string): Promise<SessionTranscript>
  /** Opens a terminal in the session's folder that continues it (fork: in a new session, Claude Code only). */
  resumeSession(name: string, id: string, cwd: string, fork: boolean): Promise<void>
  /** Deletes sessions for good. */
  deleteSessions(name: string, ids: string[]): Promise<CliRun>
  /** Asks the assistant. Uses tokens of the chosen instance's plan. One question at a time. */
  askAssistant(request: AssistantRequest): Promise<AssistantReply>
  stopAssistant(): Promise<void>
  /** The answer so far, while it is written. */
  onAssistantText(listener: (text: string) => void): () => void
  /** Folders instances were opened in from the app, newest first. */
  getRecentFolders(): Promise<RecentFolder[]>
  clearRecentFolders(): Promise<void>
  /** Runs `ai-instances doctor`. */
  runDoctor(): Promise<DoctorReport>
  /** Runs the fix of a doctor check: its `fixArgs`, which the app checks first. `run` opens a terminal. */
  fixDoctor(args: string[]): Promise<CliRun>
  /** Compares what sync can copy from one instance (or original) into another. */
  syncPlan(from: string, to: string): Promise<SyncPlan>
  /** Copies items of a sync plan into `to`. */
  syncCopy(from: string, to: string, items: string[]): Promise<CliRun>
  /** The folders an instance trusts, from the file where its AI keeps them. */
  getTrustedFolders(name: string): Promise<TrustedFolder[]>
  /** Makes the instance ask again in these folders. Returns the list after it. Refused while the instance runs. */
  untrustFolders(name: string, folders: string[]): Promise<TrustedFolder[]>
  getProjects(): Promise<ProjectInfo[]>
  /** Changes the list of projects or their tasks. Returns the list after it. */
  changeProjects(change: ProjectChange): Promise<ProjectInfo[]>
  /** Looks for Git repositories in a folder, or in the folders the instances trust. Changes nothing. */
  scanProjects(folder?: string): Promise<ProjectScan>
  /**
   * Schedules a prompt in a project. For the next session or week it reads the
   * plan usage first, and fails when that does not tell. Returns the list after it.
   */
  schedulePrompt(id: string, request: ScheduleRequest): Promise<ProjectInfo[]>
  /** Starts a scheduled prompt now. Returns the list after it. */
  runSchedule(id: string, schedule: string): Promise<ProjectInfo[]>
  /** The app changed the projects on its own: load them again. */
  onProjects(listener: () => void): () => void
  /** Something to notify the user about. */
  onAlert(listener: (alert: AppAlert) => void): () => void
  /** The tray, or a notification, asked to show this page. */
  onShowInstance(listener: (name: string) => void): () => void
  /** The tray could not just open this instance: it needs a question (the folder rules) or an error shown. */
  onOpenInstance(listener: (name: string) => void): () => void
  setTrayLabels(labels: TrayLabels): void
  /** Shows the window and, with a name, that instance's page. */
  showWindow(name?: string): void
}
