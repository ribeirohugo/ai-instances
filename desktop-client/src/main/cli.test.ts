import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { CliRun } from '../shared/types'
import { NAME_PATTERN, RESERVED_LABELS } from '../shared/names'
import { TOOLS } from '../shared/tools'
import { chooseCli, errorMessage, parseSelfStatus, splitArgs, type SelfStatus } from './cli'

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
  })
})
