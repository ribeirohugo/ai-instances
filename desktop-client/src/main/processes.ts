// Finds which instances are running right now.
//
// Launchers set AI_INSTANCE=<name> before starting the AI. Where another
// process's environment can be read (Linux /proc, macOS `ps -E`), that settles
// it. On Windows it cannot be read easily, so the app looks at the processes
// that started the AI instead: `copilot-work.cmd`, the Git Bash launcher, or
// `ai-instances run <name>`.
//
// A process of an AI that belongs to no instance is its original (plain
// `claude`, `copilot`...), unless the app itself started it (its checks).

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { toolOf } from '../shared/names'
import { getTool, TOOL_IDS, type ToolId } from '../shared/tools'
import type { RunningMap } from '../shared/types'
import { childEnv, configDir, isWindows } from './paths'

interface Proc {
  pid: number
  ppid: number
  name: string
  cmd: string
}

function capture(program: string, args: string[], timeoutMs = 20000): Promise<string> {
  return new Promise((resolve) => {
    let out = ''
    const child = spawn(program, args, { env: childEnv(), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (c: string) => (out += c))
    child.on('error', () => {
      clearTimeout(timer)
      resolve('')
    })
    child.on('close', () => {
      clearTimeout(timer)
      resolve(out)
    })
  })
}

/**
 * One PowerShell process kept open for the periodic process scan: starting
 * PowerShell costs a second or two, the scan itself a few hundred ms.
 * Commands go in on stdin (`-Command -`), one line each; a marker line ends
 * each answer.
 */
class PowerShellWorker {
  private child: ChildProcessWithoutNullStreams | null = null
  private buffer = ''
  private pending: { resolve: (out: string) => void; timer: NodeJS.Timeout } | null = null
  private chain: Promise<unknown> = Promise.resolve()
  private static readonly END = '__ai_instances_end__'

  run(line: string): Promise<string> {
    const result = this.chain.then(() => this.send(line))
    this.chain = result.catch(() => undefined)
    return result
  }

  stop(): void {
    this.child?.kill()
    this.child = null
  }

  private start(): ChildProcessWithoutNullStreams {
    const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', '-'], {
      env: childEnv(),
      windowsHide: true
    })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      const at = this.buffer.indexOf(PowerShellWorker.END)
      if (at >= 0 && this.pending) {
        const out = this.buffer.slice(0, at)
        this.buffer = ''
        const { resolve, timer } = this.pending
        this.pending = null
        clearTimeout(timer)
        resolve(out)
      }
    })
    child.stderr.resume()
    child.on('exit', () => {
      if (this.child === child) this.child = null
      this.finish('')
    })
    child.on('error', () => this.finish(''))
    child.stdin.write("$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false\n")
    return child
  }

  private finish(out: string): void {
    if (!this.pending) return
    clearTimeout(this.pending.timer)
    this.pending.resolve(out)
    this.pending = null
  }

  private send(line: string): Promise<string> {
    if (!this.child) this.child = this.start()
    const child = this.child
    this.buffer = ''
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.stop()
        this.finish('')
      }, 30000)
      this.pending = { resolve, timer }
      child.stdin.write(`${line}; '${PowerShellWorker.END}'\n`)
    })
  }
}

const worker = isWindows ? new PowerShellWorker() : null

export function stopProcessWorker(): void {
  worker?.stop()
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() ?? p
}

/** npm packages of the AIs, in the command line of the node that runs them. */
const NPM_PACKAGES: [ToolId, RegExp][] = [
  ['claude', /claude-code/i],
  ['copilot', /@github[\\/]copilot/i],
  ['codex', /@openai[\\/]codex/i]
]

/** The AI a process is, if any. */
export function toolOfProcess(p: Proc): ToolId | null {
  const name = baseName(p.name).toLowerCase().replace(/\.exe$/, '')
  const argv0 = p.cmd.trim().split(/\s+/)[0] ?? ''
  for (const id of TOOL_IDS) if (name === id || baseName(argv0) === id) return id
  // Native installs of Claude Code on Linux and macOS run
  // ~/.local/share/claude/versions/<version> through the ~/.local/bin/claude
  // symlink: the process name is then the version.
  if (/[\\/]claude[\\/]versions[\\/]/.test(argv0)) return 'claude'
  if (name === 'node') return NPM_PACKAGES.find(([, re]) => re.test(p.cmd))?.[0] ?? null
  return null
}

interface Root extends Proc {
  tool: ToolId
}

/** The running AIs, without the child processes they spawn of themselves. */
function aiRoots(procs: Proc[]): { roots: Root[]; byPid: Map<number, Proc> } {
  const byPid = new Map(procs.map((p) => [p.pid, p]))
  const roots: Root[] = []
  for (const p of procs) {
    const tool = toolOfProcess(p)
    if (!tool) continue
    const parent = byPid.get(p.ppid)
    if (!parent || toolOfProcess(parent) !== tool) roots.push({ ...p, tool })
  }
  return { roots, byPid }
}

function add(map: RunningMap, name: string, pid: number): void {
  ;(map[name] ??= []).push(pid)
}

/** True when this app (e.g. a login check) started the process. */
function startedByApp(p: Proc, byPid: Map<number, Proc>): boolean {
  let ppid = p.ppid
  const seen = new Set<number>()
  for (let depth = 0; depth < 8 && !seen.has(ppid); depth++) {
    if (ppid === process.pid) return true
    seen.add(ppid)
    const parent = byPid.get(ppid)
    if (!parent) return false
    ppid = parent.ppid
  }
  return false
}

const RUN_RE = /ai-instances(?:\.exe)?["']?\s+(?:run|start)\s+["']?([a-z0-9][a-z0-9-]*)/i
const LAUNCHER_RE = new RegExp(`(?:^|[\\\\/"'\\s])((?:${TOOL_IDS.join('|')})-[a-z0-9][a-z0-9-]*?)(\\.cmd)?(?=["'\\s]|$)`, 'gi')

/**
 * Which instance of an AI a command line starts: its name, null for none, or
 * undefined when it is a launcher ai-instances does not manage (the
 * claude-instances tool makes such ones): not an instance, nor the original.
 */
export function nameFromCommandLine(cmd: string, tool: ToolId, known: Set<string>): string | null | undefined {
  const ours = (n: string): boolean => known.has(n) && toolOf(n)?.id === tool
  const run = RUN_RE.exec(cmd)?.[1].toLowerCase()
  if (run && ours(run)) return run
  let foreign = false
  for (const m of cmd.matchAll(LAUNCHER_RE)) {
    const n = m[1].toLowerCase()
    if (ours(n)) return n
    if (m[2] && toolOf(n)?.id === tool) foreign = true
  }
  return foreign ? undefined : null
}

async function windowsRunning(known: Set<string>): Promise<RunningMap> {
  const out = await worker!.run(
    'Get-CimInstance Win32_Process | ForEach-Object { ' +
      "($_.ProcessId, $_.ParentProcessId, $_.Name, ($_.CommandLine -replace '[\\t\\r\\n]', ' ')) -join [char]9 }"
  )
  const procs: Proc[] = []
  for (const line of out.split(/\r?\n/)) {
    const [pid, ppid, name, cmd] = line.split('\t')
    if (!pid || !name) continue
    procs.push({ pid: Number(pid), ppid: Number(ppid), name, cmd: cmd ?? '' })
  }
  const { roots, byPid } = aiRoots(procs)
  const result: RunningMap = {}
  for (const p of roots) {
    if (startedByApp(p, byPid)) continue
    let cur = byPid.get(p.ppid)
    const seen = new Set<number>()
    let owner: string | undefined = p.tool
    for (let depth = 0; cur && depth < 8 && !seen.has(cur.pid); depth++) {
      seen.add(cur.pid)
      const n = nameFromCommandLine(cur.cmd, p.tool, known)
      if (n !== null) {
        owner = n
        break
      }
      cur = byPid.get(cur.ppid)
    }
    if (owner) add(result, owner, p.pid)
  }
  return result
}

/**
 * Which instance an AI's environment says it is. AI_INSTANCE only counts for
 * the AI it names: a copilot started from inside claude-work inherits it.
 */
export function ownerFromEnv(env: string, tool: ToolId, known: Set<string>): string | null {
  const name = /(?:^|[\s\0])AI_INSTANCE=([a-z0-9][a-z0-9-]*)/.exec(env)?.[1]
  if (name && toolOf(name)?.id === tool) return known.has(name) ? name : null
  // No instance: the original, unless its variable points somewhere else.
  const dir = new RegExp(`(?:^|[\\s\\0])${getTool(tool).configEnv}=([^\\0]*?)(?=\\0|\\s[A-Z_]+=|$)`).exec(env)?.[1]
  return !dir || dir.replace(/\/+$/, '') === configDir(tool) ? tool : null
}

async function unixRunning(known: Set<string>): Promise<RunningMap> {
  const out = await capture('ps', ['-axww', '-o', 'pid=,ppid=,comm=,args='])
  const procs: Proc[] = []
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/.exec(line)
    if (m) procs.push({ pid: Number(m[1]), ppid: Number(m[2]), name: m[3], cmd: m[4] })
  }
  const { roots: all, byPid } = aiRoots(procs)
  const roots = all.filter((p) => !startedByApp(p, byPid))
  const result: RunningMap = {}
  if (roots.length === 0) return result
  if (process.platform === 'linux') {
    for (const p of roots) {
      const env = await readFile(`/proc/${p.pid}/environ`, 'utf8').catch(() => '')
      const n = ownerFromEnv(env, p.tool, known)
      if (n) add(result, n, p.pid)
    }
    return result
  }
  // macOS: -E appends the environment to the command (own processes only).
  const envOut = await capture('ps', ['-Eww', '-o', 'pid=,command=', '-p', roots.map((p) => p.pid).join(',')])
  for (const line of envOut.split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (!m) continue
    const p = roots.find((r) => r.pid === Number(m[1]))
    const n = p ? ownerFromEnv(m[2], p.tool, known) : null
    if (n) add(result, n, Number(m[1]))
  }
  return result
}

export function getRunning(knownNames: string[]): Promise<RunningMap> {
  const known = new Set(knownNames)
  return isWindows ? windowsRunning(known) : unixRunning(known)
}
