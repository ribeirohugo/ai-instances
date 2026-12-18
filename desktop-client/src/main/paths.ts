// Locations used by the ai-instances CLI, mirrored here so the app can
// find launchers and config folders without asking the CLI every time.

import { statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { isOriginal, toolFor } from '../shared/names'
import { TOOLS, type Tool } from '../shared/tools'

export const isWindows = process.platform === 'win32'
export const isMac = process.platform === 'darwin'
/** Runs from a Microsoft Store (MSIX) package; see msix/README.md for what differs. */
export const isStoreApp = process.windowsStore === true

export const home = homedir()
export const binDir = process.env.AI_INSTANCE_BIN || join(home, '.local', 'bin')

/** Where the CLI keeps instance config folders, one per instance. */
export const instancesDir = process.env.AI_INSTANCES_DIR || join(home, '.ai-instances')

/** Config folder of an instance, or of an AI's original (childEnv() drops the variables that move it). */
export function configDir(name: string): string {
  return isOriginal(name) ? join(home, toolFor(name).mainDir) : join(instancesDir, name)
}

/**
 * The files whose modified time says when an instance was last used, as the
 * CLI reads them (core/internal/adapter/filesystem/state.go).
 */
export function usedFiles(name: string): string[] {
  const dir = configDir(name)
  switch (toolFor(name).id) {
    case 'claude':
      // The original keeps its state next to its config folder, not in it.
      return [isOriginal(name) ? join(home, '.claude.json') : join(dir, '.claude.json')]
    case 'copilot':
      return [join(dir, 'session-store.db'), join(dir, 'session-state')]
    case 'codex':
      return [join(dir, 'history.jsonl'), join(dir, 'sessions')]
  }
}

/** Environment for running an AI as the given instance. An original runs with its variable unset. */
export function instanceEnv(name: string): NodeJS.ProcessEnv {
  return isOriginal(name) ? childEnv() : { ...childEnv(), [toolFor(name).configEnv]: configDir(name) }
}

/** An AI's command, as found on PATH, or null. */
export function toolPath(tool: Tool): string | null {
  const exts = isWindows ? ['.exe', '.cmd', '.bat'] : ['']
  for (const dir of (childEnv().PATH ?? childEnv().Path ?? '').split(delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const p = join(dir, tool.id + ext)
      try {
        if (statSync(p).isFile()) return p
      } catch {
        // Not in this folder.
      }
    }
  }
  return null
}

/** What a terminal should run: the instance's launcher, or the AI itself for an original. */
export function launcherPath(name: string): string {
  if (isOriginal(name)) {
    const tool = toolFor(name)
    const p = toolPath(tool)
    if (!p) throw new Error(`${tool.label} (${tool.id}) was not found on PATH`)
    return p
  }
  return join(binDir, isWindows ? `${name}.cmd` : name)
}

/**
 * Environment for the CLI and for terminals the app opens. Drops the variables
 * that point an AI at one instance (the app may itself have been started
 * from inside an instance) and makes sure the launcher folder is on PATH: apps
 * started from a desktop shortcut do not always get the shell's PATH.
 */
export function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }
  const drop = [...TOOLS.map((t) => t.configEnv), 'AI_INSTANCE', 'CLAUDE_INSTANCE', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT']
  for (const key of drop) {
    delete env[key]
  }
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
  const parts = (env[pathKey] ?? '').split(delimiter).filter(Boolean)
  const extra = [binDir]
  if (!isWindows) extra.push('/usr/local/bin', '/opt/homebrew/bin', join(home, '.npm-global', 'bin'))
  const norm = (p: string): string => (isWindows ? p.toLowerCase().replace(/\\+$/, '') : p.replace(/\/+$/, ''))
  for (const dir of extra.reverse()) {
    if (!parts.some((p) => norm(p) === norm(dir))) parts.unshift(dir)
  }
  env[pathKey] = parts.join(delimiter)
  return env
}
