// Runs an AI in the background for a check, and collects what it prints.

import { spawn } from 'node:child_process'
import { isWindows } from './paths'

export interface AiResult {
  /** null when the AI could not be started at all. */
  code: number | null
  stdout: string
  stderr: string
}

function spawnAi(viaCmd: boolean, command: string, args: string[], env: NodeJS.ProcessEnv): Promise<AiResult> {
  const [program, argv] = viaCmd ? ['cmd.exe', ['/d', '/c', command, ...args]] : [command, args]
  return new Promise((resolve) => {
    let out = ''
    let err = ''
    let done = false
    const finish = (code: number | null): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ code, stdout: out, stderr: err })
    }
    const child = spawn(program, argv, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const timer = setTimeout(() => child.kill(), 20_000)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (c: string) => (out += c))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (c: string) => (err += c))
    child.on('error', () => finish(null))
    child.on('close', (code) => finish(code ?? -1))
  })
}

/** AIs that, on Windows, are only reachable through cmd (e.g. an npm .cmd shim). */
const useCmd = new Set<string>()

/** Runs an AI. `isAnswer` tells its output from cmd's "not recognized". */
export async function runAi(command: string, args: string[], env: NodeJS.ProcessEnv, isAnswer: (r: AiResult) => boolean): Promise<AiResult> {
  if (!useCmd.has(command)) {
    const r = await spawnAi(false, command, args, env)
    if (r.code !== null || !isWindows) return r
  }
  const r = await spawnAi(true, command, args, env)
  if (!isAnswer(r)) return { ...r, code: null }
  useCmd.add(command)
  return r
}
