// What the assistant is told about the app, and how its proposals are shown.
// No UI and no API calls here, to test it.

import { actionCommand, getAction } from '../../shared/actions'
import type { AssistantSetting, Proposal } from '../../shared/assistant'
import { isOriginal } from '../../shared/names'
import { getTool, TOOLS } from '../../shared/tools'
import type { AppSettings, Instance, LoginStatus, RunningMap, SystemInfo, UpdateState } from '../../shared/types'
import { commandLine, tildePath } from './format'
import { hasReset, isOutdated, type KnownUsage } from './usage'

export interface AppSnapshot {
  /** Where the user is, e.g. `settings/privacy`. */
  page: string
  system: SystemInfo | null
  settings: AppSettings
  active: Instance[]
  removed: Instance[]
  running: RunningMap
  login: Record<string, LoginStatus>
  usage: Record<string, KnownUsage>
  update: UpdateState
}

/**
 * The state sent with each question. Only what helps to answer it: no emails,
 * organizations, config file contents or sessions, and the home folder as `~`
 * because its path has the user's name.
 */
export function describeApp(s: AppSnapshot, now = new Date()): Record<string, unknown> {
  const { cliPath, ...settings } = s.settings
  const { system } = s
  return {
    time: now.toISOString(),
    page: s.page,
    app: system && {
      version: system.appVersion,
      platform: system.platform,
      newVersion: s.update.version,
      windowsTerminalInstalled: system.hasWindowsTerminal
    },
    command: system && {
      found: system.cli.found,
      version: system.cli.version,
      using: system.cli.source,
      installed: system.cli.installed !== null,
      needs: system.cli.installAction,
      launchersFolderOnPath: system.cli.binDirOnPath,
      customPathSet: cliPath !== ''
    },
    aiVersions: system && Object.fromEntries(TOOLS.map((t) => [t.id, system.tools[t.id] ?? 'not installed'])),
    settings: { ...settings, defaultCwd: tildePath(settings.defaultCwd, system?.home) },
    instances: s.active.map((i) => {
      const login = s.login[i.name]
      const usage = s.usage[i.name]
      return {
        name: i.name,
        ai: getTool(i.tool).label,
        original: i.main,
        login: login?.state ?? (i.loggedIn ? 'logged-in' : 'logged-out'),
        plan: login?.plan ?? null,
        runningProcesses: s.running[i.name]?.length ?? 0,
        lastUsed: i.lastUsed,
        sizeBytes: i.sizeBytes,
        ...(i.shares !== null && { loadsOriginalInstructions: i.shares }),
        ...(usage &&
          usage.limits.length > 0 && {
            planUsage: usage.limits.map((l) => ({
              limit: l.label,
              usedPercent: hasReset(l, now.getTime()) ? null : l.percent,
              resetsAt: l.resetsAt
            })),
            planUsageOutdated: isOutdated(usage, now.getTime())
          })
      }
    }),
    removedInstances: s.removed.map((i) => i.name)
  }
}

/** Claude Code instances that can answer: those with a login, as far as it is known. */
export function assistantInstances(active: Instance[], login: Record<string, LoginStatus>): string[] {
  return active
    .filter((i) => {
      if (i.tool !== 'claude') return false
      const state = login[i.name]?.state
      return state === undefined || state === 'unknown' ? i.loggedIn : state === 'logged-in'
    })
    .map((i) => i.name)
}

// ---- proposals -------------------------------------------------------------------

const SETTING_LABELS: Record<AssistantSetting, string> = {
  theme: 'Theme',
  terminal: 'Terminal',
  defaultCwd: 'Start folder',
  showBackground: 'Show background commands',
  checkUsage: 'Check plan usage',
  checkUpdates: 'Check for updates automatically',
  downloadUpdates: 'Download updates automatically',
  sessionMessage: 'Session message',
  autoStartSession: 'Start sessions automatically (uses a little of the plan)'
}

const VALUE_LABELS: Partial<Record<AssistantSetting, Record<string, string>>> = {
  theme: { system: 'System', light: 'Light', dark: 'Dark' },
  terminal: { auto: 'Automatic', wt: 'Windows Terminal', console: 'Command Prompt' },
  defaultCwd: { '': 'Home folder' }
}

function settingValue(key: AssistantSetting, value: unknown): string {
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  return VALUE_LABELS[key]?.[String(value)] ?? String(value)
}

/** `command-line` as the tab is called: Command line. File names stay as they are. */
function tabLabel(tab: string): string {
  return tab.includes('.') ? tab : tab.charAt(0).toUpperCase() + tab.slice(1).replace(/-/g, ' ')
}

export interface ProposalView {
  title: string
  /** What changes, a line each. */
  details: string[]
  /** The command it runs, when there is one. */
  command?: string
  button: string
}

/** A proposal in the app's words, not the assistant's: this is what the user agrees to. */
export function describeProposal(p: Proposal, settings: AppSettings): ProposalView {
  switch (p.kind) {
    case 'settings':
      return {
        title: 'Change settings',
        details: (Object.keys(p.set) as AssistantSetting[]).map(
          (k) => `${SETTING_LABELS[k]}: ${settingValue(k, settings[k])} → ${settingValue(k, p.set[k])}`
        ),
        button: 'Apply'
      }
    case 'open': {
      const pages = { instances: 'Instances', removed: 'Removed', sessions: 'Sessions', settings: 'Settings' }
      const page = p.page === 'instance' ? p.name : pages[p.page]
      const tab = 'tab' in p && p.tab ? ` → ${tabLabel(p.tab)}` : ''
      return { title: `Go to ${page}${tab}`, details: [], button: 'Open' }
    }
    case 'create': {
      const copy = !p.from ? [] : isOriginal(p.from) ? ['--copy-config'] : ['--from', p.from]
      return {
        title: `Create ${p.name}`,
        details: [p.from ? `With a copy of the setup of ${p.from}, without its login` : 'With an empty config'],
        command: commandLine(['create', p.name, ...copy]),
        button: 'Create'
      }
    }
    case 'rename':
      return { title: `Rename ${p.name} to ${p.to}`, details: [], command: commandLine(['rename', p.name, p.to]), button: 'Rename' }
    case 'share':
      return {
        title: p.on ? `Load your CLAUDE.md in ${p.name}` : `Stop loading your CLAUDE.md in ${p.name}`,
        details: [],
        command: commandLine([p.on ? 'share' : 'unshare', p.name]),
        button: 'Apply'
      }
    case 'start':
      return { title: `Open ${p.name} in a terminal`, details: [], command: p.name, button: 'Open' }
    case 'remove':
      return { title: `Remove ${p.names.join(', ')}`, details: ['Asks you first, and what to delete'], button: 'Review…' }
    case 'action': {
      const action = getAction(p.name, p.action)
      return {
        title: `${action?.label ?? p.action}: ${p.name}`,
        details: action ? [action.description] : [],
        command: action && actionCommand(p.name, action),
        button: action?.confirm ? 'Review…' : 'Run'
      }
    }
  }
}
