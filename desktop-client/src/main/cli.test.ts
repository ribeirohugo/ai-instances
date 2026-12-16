import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { CliRun } from '../shared/types'
import { NAME_PATTERN, RESERVED_LABELS, SESSION_ID_PATTERN } from '../shared/names'
import { TOOLS } from '../shared/tools'
import { chooseCli, errorMessage, parseSelfStatus, parseSessions, parseTranscript, splitArgs, type SelfStatus } from './cli'

// The Go source of the name rules and the AIs, in the repository's core folder.
const domain = join(__dirname, '..', '..', '..', 'core', 'internal', 'domain')

function run(partial: Partial<CliRun>): CliRun {
  return {
    id: 1,
    args: [],
    quiet: false,
    startedAt: 0,
    finishedAt: 1,
    exitCode: 1,
    stdout: '',
    stderr: '',
    ...partial
  }
}

describe('splitArgs', () => {
  it('splits on whitespace', () => {
    expect(splitArgs('create  work --copy-config')).toEqual(['create', 'work', '--copy-config'])
  })

  it('keeps quoted parts together', () => {
    expect(splitArgs(`run work "-p" 'hello world' "a b"`)).toEqual(['run', 'work', '-p', 'hello world', 'a b'])
  })

  it('returns nothing for a blank line', () => {
    expect(splitArgs('   ')).toEqual([])
  })
})

describe('errorMessage', () => {
  it('returns the first stderr line without the tool prefix', () => {
    expect(errorMessage(run({ stderr: "ai-instances: no instance named 'x'\nmore" }))).toBe(
      "no instance named 'x'"
    )
  })

  it('falls back to stdout, then to the exit code', () => {
    expect(errorMessage(run({ stdout: 'something broke' }))).toBe('something broke')
    expect(errorMessage(run({ exitCode: 3 }))).toBe('ai-instances exited with code 3')
  })
})

describe('parseSelfStatus', () => {
  it('reads the output of self status --json', () => {
    const s = parseSelfStatus(
      JSON.stringify({
        version: '0.2.0',
        installed: { path: '/b/ai-instances', version: '0.1.0' },
        self: false,
        outdated: true,
        binDir: '/b',
        binDirOnPath: false
      })
    )
    expect(s).toEqual({
      version: '0.2.0',
      installed: { path: '/b/ai-instances', version: '0.1.0' },
      self: false,
      outdated: true,
      binDir: '/b',
      binDirOnPath: false
    })
  })

  it('returns null for anything else', () => {
    expect(parseSelfStatus('')).toBeNull()
    expect(parseSelfStatus('ai-instances 0.1.0')).toBeNull()
    expect(parseSelfStatus('{"name":"work"}')).toBeNull()
  })
})

describe('chooseCli', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-choose-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const bundled = join(dir, 'bundled')
  const status = (patch: Partial<SelfStatus>): SelfStatus => ({
    version: '0.2.0',
    installed: null,
    self: false,
    outdated: false,
    binDir: dir,
    binDirOnPath: true,
    ...patch
  })
  const installed = { path: join(dir, 'installed'), version: '0.2.0' }

  it('uses the bundled copy and offers to install when nothing is installed', () => {
    const c = chooseCli({ customPath: '', bundled, status: status({}), installed: null })
    expect(c.location?.source).toBe('bundled')
    expect(c.location?.path).toBe(bundled)
    expect(c.installAction).toBe('install')
    expect(c.version).toBe('0.2.0')
  })

  it('uses the installed command when it is the same version or newer', () => {
    const c = chooseCli({ customPath: '', bundled, status: status({ installed }), installed: null })
    expect(c.location?.source).toBe('installed')
    expect(c.location?.path).toBe(installed.path)
    expect(c.installAction).toBeNull()
  })

  it('uses the bundled copy and offers to update when the installed one is older', () => {
    const old = { ...installed, version: '0.1.0' }
    const c = chooseCli({ customPath: '', bundled, status: status({ installed: old, outdated: true }), installed: null })
    expect(c.location?.source).toBe('bundled')
    expect(c.installAction).toBe('update')
  })

  it('prefers a custom path, and reports it missing when the file is not there', () => {
    const custom = join(dir, 'custom')
    writeFileSync(custom, '')
    expect(chooseCli({ customPath: custom, bundled, status: status({}), installed: null }).location?.source).toBe('custom')
    expect(chooseCli({ customPath: join(dir, 'nope'), bundled, status: status({}), installed: null }).location).toBeNull()
  })

  it('falls back to the installed command when the app has no bundled copy', () => {
    const c = chooseCli({ customPath: '', bundled: null, status: null, installed: installed.path })
    expect(c.location?.source).toBe('installed')
    expect(c.installAction).toBeNull()
    expect(chooseCli({ customPath: '', bundled: null, status: null, installed: null }).location).toBeNull()
  })
})

// src/shared says it is kept in step with the CLI: check it.
describe('shared rules match the CLI', () => {
  const nameGo = readFileSync(join(domain, 'name.go'), 'utf8')
  const toolGo = readFileSync(join(domain, 'tool.go'), 'utf8')

  it('use the same name pattern and reserved labels', () => {
    expect(nameGo).toContain('`' + NAME_PATTERN.source + '`')
    const block = /var reserved = map\[string\]bool\{([^}]*)\}/.exec(nameGo)?.[1] ?? ''
    expect([...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort()).toEqual([...RESERVED_LABELS].sort())
  })

  it('know the same AIs', () => {
    const list = toolGo.slice(toolGo.indexOf('var Tools = '), toolGo.indexOf('// ToolByID'))
    const field = (name: string): string[] => [...list.matchAll(new RegExp(`\\b${name}:\\s+"([^"]*)"`, 'g'))].map((m) => m[1])
    expect(field('ID')).toEqual(TOOLS.map((t) => t.id))
    expect(field('Label')).toEqual(TOOLS.map((t) => t.label))
    expect(field('ConfigEnv')).toEqual(TOOLS.map((t) => t.configEnv))
    expect(field('MainDir')).toEqual(TOOLS.map((t) => t.mainDir))
    expect(field('LoginNote')).toEqual(TOOLS.map((t) => t.loginNote).filter(Boolean))
    expect(field('Share')).toEqual(TOOLS.map((t) => t.share).filter(Boolean))
  })
})

const ID = '6f2184d9-5015-40b7-8070-1e0a183c98f4'

describe('parseSessions', () => {
  it('reads the output of sessions --json', () => {
    const list = parseSessions(
      JSON.stringify([
        {
          instance: 'claude-work',
          tool: 'claude',
          id: ID,
          title: 'Fix the build',
          firstPrompt: 'The build fails',
          lastPrompt: 'Thanks',
          cwd: '/home/me/app',
          gitBranch: 'main',
          started: '2026-12-15T10:00:00.000Z',
          updated: '2026-12-15T11:00:00.000+01:00',
          sizeBytes: 1234,
          file: '/x.jsonl',
          live: true,
          matches: 2,
          snippet: 'build'
        },
        { instance: 'copilot', id: ID, title: 't', cwd: '/', updated: '2026-12-15T10:00:00Z', gitBranch: null, started: null },
        { instance: 'claude-work', id: '../etc', title: 'bad id' },
        { instance: 'work', id: ID },
        null
      ])
    )
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ instance: 'claude-work', tool: 'claude', id: ID, updated: '2026-12-15T10:00:00.000Z', live: true, matches: 2 })
    // The AI comes from the name, not from what the output says.
    expect(list[1]).toMatchObject({ instance: 'copilot', tool: 'copilot', gitBranch: null, started: null, live: false })
    expect(list[1].matches).toBeUndefined()
  })

  it('throws on output that is not a list', () => {
    expect(() => parseSessions('nope')).toThrow()
    expect(() => parseSessions('{}')).toThrow()
  })
})

describe('parseTranscript', () => {
  it('reads the output of sessions show --json, skipping unknown entries', () => {
    const t = parseTranscript(
      JSON.stringify({
        session: { instance: 'codex-work', id: ID, title: 't', cwd: '/', updated: '2026-12-15T10:00:00Z' },
        entries: [
          { kind: 'prompt', time: '2026-12-15T10:00:00Z', text: 'hi' },
          { kind: 'tool-result', time: null, text: 'out', tool: 'shell', isError: true, truncated: true },
          { kind: 'something-new', text: 'skip me' }
        ]
      })
    )
    expect(t?.session.tool).toBe('codex')
    expect(t?.entries).toEqual([
      { kind: 'prompt', time: '2026-12-15T10:00:00.000Z', text: 'hi' },
      { kind: 'tool-result', time: null, text: 'out', tool: 'shell', isError: true, truncated: true }
    ])
    expect(parseTranscript('{"session":{},"entries":[]}')).toBeNull()
    expect(parseTranscript('nope')).toBeNull()
  })
})

describe('sessions match the CLI', () => {
  it('use the same id pattern', () => {
    const m = /sessionID\s*=\s*regexp\.MustCompile\(`([^`]+)`\)/.exec(readFileSync(join(domain, 'session.go'), 'utf8'))
    expect(m?.[1]).toBe(SESSION_ID_PATTERN.source)
  })

  it('know which AIs can fork a session', () => {
    const go = readFileSync(join(domain, 'tool.go'), 'utf8')
    const list = go.slice(go.indexOf('var Tools = '), go.indexOf('// ToolByID'))
    const blocks = list.split(/\n\t\{\n/).slice(1)
    expect(blocks.map((b) => /\bFork:/.test(b))).toEqual(TOOLS.map((t) => t.fork))
  })
})
