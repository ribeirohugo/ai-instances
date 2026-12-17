// Login status and plan usage of an instance. Neither check sends a prompt to
// a model, so neither uses tokens (starting a session does: planSession.ts).
//
// Login, without a network call:
//   Claude Code  `claude auth status --json` with the instance's config
//   Copilot      the active user in its config folder, read by the CLI
//                (Copilot has no command that prints it)
//   Codex        `codex login status` with the instance's config
//
// Usage is for Claude Code only.
// Usage: the endpoint Claude Code's /usage reads (GET /api/oauth/usage), with
// the instance's OAuth access token. It is not a documented API, so any
// failure is reported as "usage unavailable", never as an error of the app.
// The token is only ever sent to api.anthropic.com and is never logged. The app
// never refreshes tokens itself: Claude Code rotates them, and refreshing from
// here could log a running session out.

import { spawn } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { net } from 'electron'
import type { LoginState, LoginStatus, PlanUsage, UsageLimit } from '../shared/types'
import { toolFor } from '../shared/names'
import type { Cli } from './cli'
import { CODEX_STATUS, parseCodexStatus } from './codexStatus'
import { keepLastUsed } from './lastUsed'
import { configDir, instanceEnv, isMac, isWindows, usedFiles } from './paths'

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
/** Checks closer together than this return the server's last answer. */
const USAGE_MIN_INTERVAL_MS = 15_000

// ---- running an AI -------------------------------------------------------------

interface AiResult {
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
async function runAi(command: string, args: string[], env: NodeJS.ProcessEnv, isAnswer: (r: AiResult) => boolean): Promise<AiResult> {
  if (!useCmd.has(command)) {
    const r = await spawnAi(false, command, args, env)
    if (r.code !== null || !isWindows) return r
  }
  const r = await spawnAi(true, command, args, env)
  if (!isAnswer(r)) return { ...r, code: null }
  useCmd.add(command)
  return r
}

// ---- login -----------------------------------------------------------------------

function str(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null
}

function loginStatus(state: LoginState, fields: Partial<LoginStatus> = {}): LoginStatus {
  return {
    state,
    method: null,
    user: null,
    org: null,
    plan: null,
    expiresAt: null,
    error: null,
    checkedAt: Date.now(),
    ...fields
  }
}

function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false
  )
}

/** Login state of one instance. Never throws: one that cannot be checked must not hide the others. */
export async function checkLogin(cli: Cli, name: string): Promise<LoginStatus> {
  try {
    return await checkTool(cli, name)
  } catch (err) {
    return loginStatus('unknown', { error: `The login could not be checked: ${(err as Error).message}` })
  }
}

function checkTool(cli: Cli, name: string): Promise<LoginStatus> {
  switch (toolFor(name).id) {
    case 'claude':
      return checkClaude(name)
    case 'copilot':
      return checkCopilot(cli, name)
    case 'codex':
      return checkCodex(name)
  }
}

async function checkClaude(name: string): Promise<LoginStatus> {
  // Never started: it cannot be logged in, and running claude here would
  // create the file and make the instance look used.
  if (!(await exists(usedFiles(name)[0]))) return loginStatus('logged-out')

  const r = await keepLastUsed(name, () =>
    runAi('claude', ['auth', 'status', '--json'], instanceEnv(name), (a) => /^\s*\{/.test(a.stdout))
  )
  if (r.code === null) return loginStatus('unknown', { error: 'Claude Code (claude) was not found on PATH' })
  let j: Record<string, unknown>
  try {
    const text = r.stdout.slice(r.stdout.indexOf('{'), r.stdout.lastIndexOf('}') + 1)
    j = JSON.parse(text) as Record<string, unknown>
  } catch {
    return loginStatus('unknown', { error: 'Could not read the output of claude auth status' })
  }
  const expiresAt = str(j.loginExpiresAt)
  const expired = expiresAt !== null && Date.parse(expiresAt) < Date.now()
  const state: LoginState = expired ? 'expired' : j.loggedIn === true ? 'logged-in' : 'logged-out'
  return loginStatus(state, {
    method: str(j.authMethod) === 'none' ? null : str(j.authMethod),
    user: str(j.email),
    org: str(j.orgName),
    plan: str(j.subscriptionType) ?? str(j.planTier),
    expiresAt
  })
}

async function checkCopilot(cli: Cli, name: string): Promise<LoginStatus> {
  const i = await cli.inspect(name)
  if (!i) return loginStatus('unknown', { error: 'ai-instances could not read this instance' })
  return i.loggedIn ? loginStatus('logged-in', { method: 'GitHub', user: i.account, org: i.org }) : loginStatus('logged-out')
}

async function checkCodex(name: string): Promise<LoginStatus> {
  // Without a config folder it was never started, and Codex would create one.
  if (!(await exists(configDir(name)))) return loginStatus('logged-out')
  const r = await keepLastUsed(name, () =>
    runAi('codex', ['login', 'status'], instanceEnv(name), (a) => CODEX_STATUS.test(a.stdout + a.stderr))
  )
  if (r.code === null) return loginStatus('unknown', { error: 'OpenAI Codex CLI (codex) was not found on PATH' })
  const { state, ...fields } = parseCodexStatus(r.code, r.stdout + r.stderr)
  return loginStatus(state, fields)
}

// ---- usage -----------------------------------------------------------------------

interface Token {
  accessToken: string
  expiresAt: number | null
}

async function readToken(dir: string): Promise<Token | null> {
  try {
    const j = JSON.parse(await readFile(join(dir, '.credentials.json'), 'utf8')) as Record<string, unknown>
    const oauth = j.claudeAiOauth as Record<string, unknown> | undefined
    const accessToken = oauth && typeof oauth.accessToken === 'string' ? oauth.accessToken : ''
    if (!accessToken) return null
    return { accessToken, expiresAt: typeof oauth?.expiresAt === 'number' ? oauth.expiresAt : null }
  } catch {
    return null
  }
}

const LABELS: Record<string, string> = {
  session: 'Current session',
  five_hour: 'Current session',
  weekly_all: 'Weekly · all models',
  seven_day: 'Weekly · all models',
  weekly_opus: 'Weekly · Opus',
  seven_day_opus: 'Weekly · Opus',
  weekly_sonnet: 'Weekly · Sonnet',
  seven_day_sonnet: 'Weekly · Sonnet'
}

function labelFor(kind: string): string {
  if (LABELS[kind]) return LABELS[kind]
  const words = kind.replace(/^weekly_/, '').replace(/_/g, ' ')
  return kind.startsWith('weekly_') ? `Weekly · ${words}` : words.charAt(0).toUpperCase() + words.slice(1)
}

function num(v: unknown): number | null {
  return typeof v === 'number' && isFinite(v) ? v : null
}

/** Reads the endpoint's answer; tolerant of fields coming and going. */
function parseUsage(j: Record<string, unknown>): Pick<PlanUsage, 'limits' | 'extraUsage'> {
  const limits: UsageLimit[] = []
  if (Array.isArray(j.limits)) {
    for (const item of j.limits as Record<string, unknown>[]) {
      const kind = str(item?.kind)
      const percent = num(item?.percent_precise) ?? num(item?.percent)
      if (!kind || percent === null) continue
      limits.push({ kind, label: labelFor(kind), percent, resetsAt: str(item.resets_at), severity: str(item.severity) })
    }
  }
  if (limits.length === 0) {
    // Older shape: one object per window.
    for (const key of ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet']) {
      const w = j[key] as Record<string, unknown> | null | undefined
      const percent = num(w?.utilization_precise) ?? num(w?.utilization)
      if (!w || percent === null) continue
      limits.push({ kind: key, label: labelFor(key), percent, resetsAt: str(w.resets_at), severity: null })
    }
  }
  const extra = j.extra_usage as Record<string, unknown> | null | undefined
  return {
    limits,
    extraUsage: extra && typeof extra.is_enabled === 'boolean' ? { enabled: extra.is_enabled, percent: num(extra.utilization) } : null
  }
}

function usageResult(fields: Partial<PlanUsage>): PlanUsage {
  return { limits: [], extraUsage: null, error: null, rejected: false, retry: false, checkedAt: Date.now(), measuredAt: null, ...fields }
}

async function request(token: string): Promise<{ status: number; body: unknown }> {
  const res = await net.fetch(USAGE_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      'anthropic-beta': 'oauth-2025-04-20',
      Accept: 'application/json',
      'User-Agent': 'ai-instances-desktop'
    },
    signal: AbortSignal.timeout(15_000)
  })
  const body = res.ok ? await res.json().catch(() => null) : null
  return { status: res.status, body }
}

async function fetchUsage(name: string): Promise<PlanUsage> {
  const tool = toolFor(name)
  if (!tool.usage) return usageResult({ error: tool.usageHelp })
  if (isMac) {
    return usageResult({ error: 'Not available on macOS yet: Claude Code keeps the login in the Keychain there.' })
  }
  const dir = configDir(name)
  let token = await readToken(dir)
  if (!token) return usageResult({ retry: true, error: 'No Claude subscription login in this instance.' })
  if (token.expiresAt !== null && token.expiresAt < Date.now() + 60_000) {
    return usageResult({ retry: true, expired: true, error: 'The access token expired. Claude Code renews it the next time this instance runs.' })
  }
  try {
    let r = await request(token.accessToken)
    if (r.status === 401) {
      // A running session may have just renewed the token: retry once with the new one.
      const again = await readToken(dir)
      if (again && again.accessToken !== token.accessToken) {
        token = again
        r = await request(token.accessToken)
      }
    }
    if (r.status === 401) return usageResult({ rejected: true, error: 'The server rejected this login. Log in again.' })
    if (r.status === 403) return usageResult({ error: 'This login is not allowed to read plan usage.' })
    if (r.status === 429) return usageResult({ error: 'Too many requests. Try again in a minute.' })
    if (r.status < 200 || r.status >= 300 || !r.body || typeof r.body !== 'object') {
      return usageResult({ retry: true, error: `Usage is unavailable right now (HTTP ${r.status}).` })
    }
    return usageResult({ ...parseUsage(r.body as Record<string, unknown>), measuredAt: Date.now() })
  } catch (err) {
    const e = err as Error
    return usageResult({ retry: true, error: e.name === 'TimeoutError' ? 'The usage request timed out.' : `Could not reach Anthropic: ${e.message}` })
  }
}

/** The answer while plan usage checks are turned off in Settings. */
export function usageOff(): PlanUsage {
  return usageResult({ error: 'Plan usage checks are turned off in Settings.' })
}

const usageCache = new Map<string, PlanUsage>()
const usageInFlight = new Map<string, Promise<PlanUsage>>()

/** Makes the next check ask the server, for when the last answer is known to be old. */
export function forgetUsage(name: string): void {
  usageCache.delete(name)
}

/**
 * Plan usage of one instance. Answers from a short cache when asked again
 * quickly, except after a passing failure: once the network is back, the next
 * check has to go through.
 */
export function checkUsage(name: string): Promise<PlanUsage> {
  const cached = usageCache.get(name)
  if (cached && Date.now() - cached.checkedAt < USAGE_MIN_INTERVAL_MS) return Promise.resolve(cached)
  const pending = usageInFlight.get(name)
  if (pending) return pending
  const p = fetchUsage(name)
    .then((u) => {
      if (u.retry) usageCache.delete(name)
      else usageCache.set(name, u)
      return u
    })
    .finally(() => usageInFlight.delete(name))
  usageInFlight.set(name, p)
  return p
}
