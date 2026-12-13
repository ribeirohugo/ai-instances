// Runs an action of an instance's AI (see src/shared/actions.ts):
// interactive ones in a terminal window, the others in the background with
// the instance's config, recorded in the terminal panel.

import { actionCommand, getAction } from '../shared/actions'
import { toolFor } from '../shared/names'
import type { CliRun } from '../shared/types'
import type { Cli } from './cli'
import { keepLastUsed } from './lastUsed'
import { instanceEnv, toolPath } from './paths'

/** `mcp list` checks every server and `doctor` goes online: allow them time. */
const ACTION_TIMEOUT_MS = 2 * 60 * 1000

/**
 * How to start an AI with these arguments, given where it was found: an npm
 * .cmd shim on Windows has to go through cmd.exe. The arguments are fixed
 * words from the action list, so cmd.exe sees nothing to interpret.
 */
export function invocation(
  command: string,
  path: string | null,
  args: readonly string[]
): { program: string; args: string[] } | null {
  if (!path) return null
  if (/\.(cmd|bat)$/i.test(path)) return { program: 'cmd.exe', args: ['/d', '/c', command, ...args] }
  return { program: path, args: [...args] }
}

export async function runAction(
  cli: Cli,
  name: string,
  id: unknown,
  openInTerminal: (name: string, args: string) => Promise<void>
): Promise<CliRun> {
  const action = getAction(name, id)
  if (!action) throw new Error(`Unknown action: ${String(id)}`)
  const display = actionCommand(name, action)

  if (action.terminal) {
    try {
      await openInTerminal(name, action.args.join(' '))
      return cli.note([], `Opened ${display} in a new terminal window.\n`, '', 0, display)
    } catch (err) {
      return cli.note([], '', `${(err as Error).message}\n`, 1, display)
    }
  }

  const tool = toolFor(name)
  const how = invocation(tool.id, toolPath(tool), action.args)
  if (!how) return cli.note([], '', `${tool.label} (${tool.id}) was not found on PATH\n`, 127, display)
  return keepLastUsed(name, () => cli.external(display, how.program, how.args, instanceEnv(name), ACTION_TIMEOUT_MS))
}
