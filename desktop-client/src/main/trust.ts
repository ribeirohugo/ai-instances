// The folders each AI was told to trust: reading them from the file where the
// AI keeps them, and taking folders off that list. Nothing here adds one: that
// is for the AI to ask, in the folder.
//
// These files hold more than the list, the account included. Only the folders
// leave this module, and a change keeps everything else as it was.

import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { toolFor } from '../shared/names'
import { normalizeFolder } from '../shared/projects'
import type { ToolId } from '../shared/tools'
import type { FolderRisk, TrustedFolder } from '../shared/types'
import { saveConfig, versionOf } from './configFiles'
import { keepLastUsed } from './lastUsed'
import { configDir, home, isMac, usedFiles } from './paths'

/** Where the AI of an instance keeps the list. */
export function trustFile(name: string): string {
  switch (toolFor(name).id) {
    case 'claude':
      return usedFiles(name)[0]
    case 'copilot':
      return join(configDir(name), 'config.json')
    case 'codex':
      return join(configDir(name), 'config.toml')
  }
}

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Copilot starts its file with comment lines. */
function parseJson(text: string): { header: string; json: Json } {
  const header = /^(?:[^\S\n]*(?:\/\/[^\n]*)?\n)*/.exec(text)![0]
  const json: unknown = JSON.parse(text.slice(header.length))
  if (!isObject(json)) throw new Error('not an object')
  return { header, json }
}

const writeJson = (text: string, header: string, json: Json): string => header + JSON.stringify(json, null, 2) + (text.endsWith('\n') ? '\n' : '')

/** The names Copilot has used for its list. */
const COPILOT_KEYS = ['trustedFolders', 'trusted_folders'] as const

// ---- Codex -----------------------------------------------------------------------
// config.toml is the user's own file, so it is changed line by line and never
// written again from its values: comments and layout stay.

const PROJECT_TABLE = /^\s*\[\s*projects\s*\.\s*("(?:[^"\\]|\\.)*"|'[^']*')\s*\]\s*(?:#.*)?$/
const TRUSTED = /^\s*trust_level\s*=\s*(?:"trusted"|'trusted')\s*(?:#.*)?$/

function tomlKey(literal: string): string | null {
  if (literal.startsWith("'")) return literal.slice(1, -1)
  try {
    // The escapes of a path, \\ and \uXXXX, are the same in JSON.
    return JSON.parse(literal) as string
  } catch {
    return null
  }
}

/** The trusted projects: the lines of their table, from its header up to the next one, and the line that trusts. */
function codexProjects(lines: string[]): { path: string; start: number; end: number; trust: number }[] {
  const out: { path: string; start: number; end: number; trust: number }[] = []
  let current: { path: string; start: number; trust: number } | null = null
  const close = (end: number): void => {
    if (current && current.trust >= 0) out.push({ ...current, end })
    current = null
  }
  // Inside a text of several lines, nothing is a table or a value.
  let quote: string | null = null
  lines.forEach((line, i) => {
    const outside = quote === null
    for (const [q] of line.matchAll(/"""|'''/g)) quote = quote === null ? q : quote === q ? null : quote
    if (!outside) return
    if (/^\s*\[/.test(line) && !/=/.test(line.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, ''))) {
      close(i)
      const m = PROJECT_TABLE.exec(line)
      const path = m ? tomlKey(m[1]) : null
      if (path) current = { path, start: i, trust: -1 }
    } else if (current && TRUSTED.test(line)) current.trust = i
  })
  close(lines.length)
  return out
}

// ---- every AI ----------------------------------------------------------------------

/** The trusted folders in the text of an AI's file, as it wrote them. Throws when it cannot be read. */
export function readTrusted(tool: ToolId, text: string): string[] {
  if (tool === 'codex') return codexProjects(text.split('\n').map((l) => l.replace(/\r$/, ''))).map((p) => p.path)
  if (!text.trim()) return []
  const { json } = parseJson(text)
  if (tool === 'claude') {
    return Object.entries(isObject(json.projects) ? json.projects : {})
      .filter(([, p]) => isObject(p) && p.hasTrustDialogAccepted === true)
      .map(([path]) => path)
  }
  return COPILOT_KEYS.flatMap((k) => (Array.isArray(json[k]) ? json[k] : [])).filter((p): p is string => typeof p === 'string' && p !== '')
}

/** The same text without the trust of the folders `drop` accepts. */
export function withoutTrusted(tool: ToolId, text: string, drop: (path: string) => boolean): string {
  if (tool === 'codex') {
    const lines = text.split('\n')
    const gone = new Set<number>()
    for (const p of codexProjects(lines.map((l) => l.replace(/\r$/, '')))) {
      if (!drop(p.path)) continue
      gone.add(p.trust)
      // With nothing else in it, the table goes too.
      const rest = Array.from({ length: p.end - p.start - 1 }, (_, i) => p.start + 1 + i).filter((i) => i !== p.trust)
      if (rest.every((i) => !lines[i].trim())) [p.start, ...rest].forEach((i) => gone.add(i))
    }
    return lines.filter((_l, i) => !gone.has(i)).join('\n')
  }
  const { header, json } = parseJson(text)
  if (tool === 'claude') {
    // The rest of a project's entry (its tools, MCP servers, history) stays.
    for (const [path, p] of Object.entries(isObject(json.projects) ? json.projects : {})) {
      if (isObject(p) && p.hasTrustDialogAccepted === true && drop(path)) p.hasTrustDialogAccepted = false
    }
  } else {
    for (const k of COPILOT_KEYS) {
      const list = json[k]
      if (Array.isArray(list)) json[k] = list.filter((p) => typeof p !== 'string' || !drop(p))
    }
  }
  return writeJson(text, header, json)
}

// ---- what is known about a folder ------------------------------------------------------

const KEYS = /\/(?:\.ssh|\.aws|\.azure|\.gnupg|\.kube|\.docker|\.mozilla)(?:\/|$)/i
const BROWSERS = /\/(?:appdata\/(?:roaming|local)|\.config|library\/application support)\/(?:mozilla|firefox|google\/chrome|google-chrome|microsoft\/edge|microsoft-edge|bravesoftware|chromium|opera software)(?:\/|$)/i

/** What a path alone says: it holds logins or keys, or it is the home folder or above it. */
export function pathRisk(path: string, homeDir: string, platform: string): FolderRisk | null {
  const p = normalizeFolder(path, homeDir, platform)
  if (KEYS.test(p) || BROWSERS.test(p)) return 'private'
  const h = normalizeFolder(homeDir, homeDir, platform)
  return h === p || h.startsWith(p.endsWith('/') ? p : p + '/') || /^(?:[a-z]:)?\/$/i.test(p) ? 'broad' : null
}

const MAX_ENTRIES = 500

/** A folder that is no project itself, with several in it. */
async function holdsProjects(path: string): Promise<boolean> {
  const isRepo = (dir: string): Promise<boolean> => stat(join(dir, '.git')).then(() => true, () => false)
  if (await isRepo(path)) return false
  const dirs = (await readdir(path, { withFileTypes: true })).filter((e) => e.isDirectory()).slice(0, MAX_ENTRIES)
  const repos = await Promise.all(dirs.map((d) => isRepo(join(path, d.name))))
  return repos.filter(Boolean).length > 1
}

/** A network folder that does not answer must not hold the page. */
export function within<T>(ms: number, work: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    const done = (v: T): void => {
      clearTimeout(timer)
      resolve(v)
    }
    work.then(done, () => done(fallback))
  })
}

async function describe(path: string): Promise<TrustedFolder> {
  const exists = await within(
    3000,
    stat(path).then(
      (s) => s.isDirectory(),
      (err: NodeJS.ErrnoException) => err.code !== 'ENOENT' && err.code !== 'ENOTDIR'
    ),
    true
  )
  let risk = pathRisk(path, home, process.platform)
  // Not on macOS, where reading some folders makes the system ask for permission.
  if (!risk && exists && !isMac && (await within(3000, holdsProjects(path), false))) risk = 'broad'
  return { path, exists, risk }
}

const keyOf = (path: string): string => normalizeFolder(path, home, process.platform)

/** As the system writes it: Claude Code saves C:/code, and c:/code from some editors. */
function shown(path: string): string {
  return process.platform === 'win32' ? path.replace(/\//g, '\\').replace(/^[a-z]:/, (d) => d.toUpperCase()) : path
}

async function load(name: string): Promise<{ text: string | null; paths: string[] }> {
  const text = await readFile(trustFile(name), 'utf8').catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null
    throw new Error('The list of trusted folders could not be read')
  })
  try {
    return { text, paths: text === null ? [] : readTrusted(toolFor(name).id, text) }
  } catch {
    // The reason could quote the file, which holds more than folders.
    throw new Error('The list of trusted folders could not be read')
  }
}

/** The folders an instance trusts, without looking at them. */
export async function trustedPaths(name: string): Promise<string[]> {
  return (await load(name)).paths.map(shown)
}

/** The folders an instance trusts, each one once. */
export async function trustedFolders(name: string): Promise<TrustedFolder[]> {
  const { paths } = await load(name)
  const unique = new Map(paths.map((p) => [keyOf(p), shown(p)]))
  const list = await Promise.all([...unique.values()].map(describe))
  return list.sort((a, b) => a.path.localeCompare(b.path))
}

/**
 * Makes an instance ask again in these folders. Never over a change made
 * meanwhile: it starts again from the new file instead.
 */
export async function untrustFolders(name: string, folders: unknown): Promise<TrustedFolder[]> {
  const list = Array.isArray(folders) ? folders.filter((f): f is string => typeof f === 'string') : []
  const keys = new Set(list.map(keyOf))
  await keepLastUsed(name, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { text, paths } = await load(name)
      if (text === null || !paths.some((p) => keys.has(keyOf(p)))) return
      const next = withoutTrusted(toolFor(name).id, text, (p) => keys.has(keyOf(p)))
      if ((await saveConfig(trustFile(name), next, versionOf(text))).saved) return
    }
    throw new Error('The list of trusted folders keeps changing. Try again in a moment')
  })
  return trustedFolders(name)
}
