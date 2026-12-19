// App preferences, stored as JSON in Electron's userData folder, and the
// files they are exported to and imported from.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { LANGUAGE_IDS } from '../shared/languages'
import { isTarget } from '../shared/names'
import { isSessionMessage } from '../shared/planSession'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'

const isString = (v: unknown): boolean => typeof v === 'string'
const isBoolean = (v: unknown): boolean => typeof v === 'boolean'
const isOneOf =
  (...values: string[]) =>
  (v: unknown): boolean =>
    typeof v === 'string' && values.includes(v)

const MAX_RULES = 200
const MAX_PATH = 1000
const isPath = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_PATH

/** Instance name -> folder. Names of instances that no longer exist are fine: they are just not used. */
function isInstanceFolders(v: unknown): boolean {
  return isObject(v) && Object.keys(v).length <= MAX_RULES && Object.entries(v).every(([k, f]) => isTarget(k) && isPath(f))
}

function isFolderRules(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length <= MAX_RULES &&
    v.every((r) => isObject(r) && Object.keys(r).length === 2 && typeof r.pattern === 'string' && r.pattern.length <= MAX_PATH && typeof r.instance === 'string' && isTarget(r.instance))
  )
}

/** Every setting, and which values it takes. */
const VALID: Record<keyof AppSettings, (v: unknown) => boolean> = {
  language: isOneOf('system', ...LANGUAGE_IDS),
  theme: isOneOf('system', 'light', 'dark'),
  terminal: isOneOf('auto', 'wt', 'console'),
  defaultCwd: isString,
  cliPath: isString,
  showBackground: isBoolean,
  checkUsage: isBoolean,
  checkUpdates: isBoolean,
  downloadUpdates: isBoolean,
  sessionMessage: isSessionMessage,
  autoStartSession: isBoolean,
  instanceFolders: isInstanceFolders,
  folderRules: isFolderRules,
  closeToTray: isBoolean,
  notifications: isBoolean
}
const KEYS = Object.keys(VALID) as (keyof AppSettings)[]

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** The settings of `input` with a valid value. */
export function pickValid(input: Record<string, unknown>): Partial<AppSettings> {
  return Object.fromEntries(KEYS.filter((k) => Object.hasOwn(input, k) && VALID[k](input[k])).map((k) => [k, input[k]]))
}

export class SettingsStore {
  private value: AppSettings

  constructor(private readonly file: string) {
    let stored: unknown = null
    try {
      stored = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      // First run, or an unreadable file: use the defaults.
    }
    this.value = { ...DEFAULT_SETTINGS, ...(isObject(stored) ? pickValid(stored) : {}) }
  }

  get(): AppSettings {
    return { ...this.value }
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.value = { ...this.value, ...pickValid(patch as Record<string, unknown>) }
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.value, null, 2) + '\n', 'utf8')
    return this.get()
  }
}

// ---- export and import -----------------------------------------------------------

const FILE_APP = 'ai-instances-desktop'
/** Raised when older versions could no longer read the file correctly. */
const FILE_FORMAT = 1

/**
 * Never exported or imported: it is a program the app runs, so a settings file
 * from someone else could make the app run anything. It is also specific to
 * this computer.
 */
const LOCAL_ONLY: (keyof AppSettings)[] = ['cliPath']

/** The text of a settings file. */
export function exportSettings(settings: AppSettings, appVersion: string): string {
  const shared = Object.fromEntries(Object.entries(settings).filter(([k]) => !LOCAL_ONLY.includes(k as keyof AppSettings)))
  return JSON.stringify({ app: FILE_APP, format: FILE_FORMAT, appVersion, settings: shared }, null, 2) + '\n'
}

/**
 * Reads a settings file. Settings missing from it are missing from the patch
 * too, so they stay as they are. Throws when it is not a settings file.
 */
export function readSettingsFile(text: string, isDir: (path: string) => boolean): { patch: Partial<AppSettings>; skipped: string[] } {
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    file = null
  }
  if (!isObject(file) || file.app !== FILE_APP || !isObject(file.settings)) {
    throw new Error('This is not a settings file exported by AI Instances')
  }
  if (typeof file.format !== 'number' || file.format > FILE_FORMAT) {
    throw new Error('This settings file was made by a newer version of AI Instances. Update the app first')
  }

  const input = file.settings
  const patch = pickValid(input)
  const skipped = KEYS.filter((k) => Object.hasOwn(input, k) && !Object.hasOwn(patch, k)).map((k) => `${k} (not a valid value)`)
  if (patch.cliPath) skipped.push('the custom path of ai-instances (set it yourself)')
  for (const k of LOCAL_ONLY) delete patch[k]
  if (patch.defaultCwd && !isDir(patch.defaultCwd)) {
    skipped.push(`the start folder (${patch.defaultCwd} does not exist on this computer)`)
    delete patch.defaultCwd
  }
  if (patch.instanceFolders) {
    const missing = Object.entries(patch.instanceFolders).filter(([, f]) => !isDir(f))
    for (const [name, f] of missing) skipped.push(`the start folder of ${name} (${f} does not exist on this computer)`)
    patch.instanceFolders = Object.fromEntries(Object.entries(patch.instanceFolders).filter(([, f]) => isDir(f)))
  }
  if (Object.keys(patch).length === 0 && skipped.length === 0) throw new Error('This settings file has no settings')
  return { patch, skipped }
}
