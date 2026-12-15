// Instance name rules, kept in step with core/internal/domain/name.go.
//
// A name is also the command that starts the instance: the AI's command, a
// dash and a label (copilot-work). The AI's command on its own (copilot) is
// the original, which is listed but never created, renamed or removed.

import { getTool, isToolId, TOOLS, type Tool, type ToolId } from './tools'

export const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Labels that would clash with other commands, e.g. claude-code. */
export const RESERVED_LABELS = ['instance', 'instances', 'code']

/** The AI a name belongs to, or null. */
export function toolOf(name: string): Tool | null {
  const id = name.split('-')[0]
  return isToolId(id) ? getTool(id) : null
}

/** The AI of a name that is known to be valid. */
export function toolFor(name: string): Tool {
  return toolOf(name) ?? TOOLS[0]
}

/** The part after the AI: work, in copilot-work. */
export function labelOf(name: string): string {
  return name.slice(name.indexOf('-') + 1)
}

/** An AI's original, e.g. `claude`. */
export function isOriginal(name: string): boolean {
  return isToolId(name)
}

/** A name a managed instance can have (so never an original). */
export function isValidName(name: string): boolean {
  if (!NAME_PATTERN.test(name) || isOriginal(name) || !toolOf(name)) return false
  const label = labelOf(name)
  return NAME_PATTERN.test(label) && !RESERVED_LABELS.includes(label)
}

/** A managed instance or an original: anything that can be started, inspected or checked. */
export function isTarget(name: string): boolean {
  return isOriginal(name) || isValidName(name)
}

/** Returns a message explaining why a label is not allowed for an AI, or null if it is fine. */
export function labelProblem(tool: ToolId, label: string, existing: string[] = []): string | null {
  if (!label) return 'Enter a name'
  if (!NAME_PATTERN.test(label)) return 'Use lowercase letters, digits and dashes, starting with a letter or digit'
  const name = `${tool}-${label}`
  if (RESERVED_LABELS.includes(label)) return `'${name}' is reserved, pick another name`
  if (existing.includes(name)) return `An instance or config folder named '${name}' already exists`
  return null
}

/** A full session id (a UUID), as in core/internal/domain/session.go. */
export const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function isSessionId(id: string): boolean {
  return SESSION_ID_PATTERN.test(id)
}
