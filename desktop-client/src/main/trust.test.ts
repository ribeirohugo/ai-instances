import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const root = mkdtempSync(join(tmpdir(), 'ai-instances-trust-'))
vi.stubEnv('AI_INSTANCES_DIR', join(root, 'instances'))
// paths.ts reads the variable when it loads.
const { pathRisk, readTrusted, trustedFolders, trustFile, untrustFolders, withoutTrusted } = await import('./trust')
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

const CLAUDE = JSON.stringify(
  {
    numStartups: 3,
    oauthAccount: { emailAddress: 'me@example.com' },
    projects: {
      'C:/code/a': { allowedTools: ['Bash'], hasTrustDialogAccepted: true },
      'C:/code/b': { hasTrustDialogAccepted: false },
      'C:/code/c': { hasTrustDialogAccepted: true }
    }
  },
  null,
  2
)

describe('Claude Code', () => {
  it('lists only the projects that were accepted', () => {
    expect(readTrusted('claude', CLAUDE)).toEqual(['C:/code/a', 'C:/code/c'])
    expect(readTrusted('claude', '{}')).toEqual([])
    expect(readTrusted('claude', '')).toEqual([])
  })

  it('changes nothing but the trust', () => {
    const next = withoutTrusted('claude', CLAUDE, (p) => p === 'C:/code/a')
    // Only the first `true` in the file, the one of C:/code/a, is different.
    expect(next).toBe(CLAUDE.replace('true', 'false'))
  })

  it('refuses a file it cannot read', () => {
    expect(() => readTrusted('claude', '{"projects":')).toThrow()
    expect(() => readTrusted('claude', '[]')).toThrow()
  })
})

describe('Copilot', () => {
  const text = '// User settings belong in settings.json.\n// This file is managed automatically.\n{\n  "trustedFolders": [\n    "/code/a",\n    "/code/b"\n  ],\n  "lastLoggedInUser": {\n    "login": "me"\n  }\n}\n'

  it('reads past the comments, and keeps them', () => {
    expect(readTrusted('copilot', text)).toEqual(['/code/a', '/code/b'])
    expect(withoutTrusted('copilot', text, (p) => p === '/code/a')).toBe(text.replace('    "/code/a",\n', ''))
  })

  it('knows the older name', () => {
    expect(readTrusted('copilot', '{"trusted_folders":["/x"]}')).toEqual(['/x'])
  })
})

describe('Codex', () => {
  const text = [
    'model = "x" # mine',
    'notes = """',
    '[projects."/not/this"]',
    'trust_level = "trusted"',
    '"""',
    '',
    '[projects."C:\\\\code\\\\a"]',
    'trust_level = "trusted"',
    '',
    "[projects.'C:\\code\\b']",
    'trust_level = "trusted"',
    'other = 1',
    '',
    '[projects."/code/c"]',
    'trust_level = "untrusted"',
    '',
    '[mcp_servers.x]',
    'command = "y"',
    ''
  ]

  it('lists the trusted projects', () => {
    expect(readTrusted('codex', text.join('\n'))).toEqual(['C:\\code\\a', 'C:\\code\\b'])
    expect(readTrusted('codex', text.join('\r\n'))).toEqual(['C:\\code\\a', 'C:\\code\\b'])
  })

  it.each(['\n', '\r\n'])('removes a table with nothing else in it, or only its trust (%j)', (eol) => {
    const next = withoutTrusted('codex', text.join(eol), () => true)
    expect(next).toBe([...text.slice(0, 6), text[9], ...text.slice(11)].join(eol))
  })
})

describe('pathRisk', () => {
  it('knows folders with logins or keys', () => {
    const at = (p: string): string | null => pathRisk(p, 'C:\\Users\\me', 'win32')
    expect(at('C:/Users/me/AppData/Roaming/Mozilla/Firefox/Profiles/x.default')).toBe('private')
    expect(at('C:\\Users\\me\\.ssh')).toBe('private')
    expect(at('C:\\Users\\me\\code\\firefox')).toBeNull()
  })

  it('knows the home folder, and what is above it', () => {
    for (const p of ['C:\\', 'c:/users', 'C:\\Users\\me']) expect(pathRisk(p, 'C:\\Users\\me', 'win32')).toBe('broad')
    expect(pathRisk('/', '/home/me', 'linux')).toBe('broad')
    expect(pathRisk('/home/me/code', '/home/me', 'linux')).toBeNull()
  })
})

describe('the folders of an instance', () => {
  const name = 'claude-work'
  const many = join(root, 'many')
  const app = join(many, 'app')
  const gone = join(root, 'gone')
  const used = new Date('2026-01-02T03:04:05Z')

  beforeAll(() => {
    for (const p of ['app', 'site']) mkdirSync(join(many, p, '.git'), { recursive: true })
    mkdirSync(join(trustFile(name), '..'), { recursive: true })
    const trusted = { hasTrustDialogAccepted: true }
    writeFileSync(trustFile(name), JSON.stringify({ userID: 'x', projects: { [many]: trusted, [app]: trusted, [gone]: trusted } }, null, 2))
    utimesSync(trustFile(name), used, used)
  })

  it('says which are gone, and which hold several projects', async () => {
    const list = await trustedFolders(name)
    expect(list).toHaveLength(3)
    expect(list.find((f) => f.path.endsWith('gone'))).toMatchObject({ exists: false, risk: null })
    expect(list.find((f) => f.path.endsWith('many'))).toMatchObject({ exists: true, risk: 'broad' })
    expect(list.find((f) => f.path.endsWith('app'))).toMatchObject({ exists: true, risk: null })
  })

  it('is empty without a file', async () => {
    expect(await trustedFolders('copilot-none')).toEqual([])
    expect(await untrustFolders('copilot-none', [gone])).toEqual([])
  })

  it('stops trusting only what is asked, and does not make the instance look used', async () => {
    const list = await untrustFolders(name, [gone, '/never/trusted', 7])
    expect(list.map((f) => f.path.split(/[\\/]/).pop())).toEqual(['many', 'app'])
    expect(JSON.parse(readFileSync(trustFile(name), 'utf8'))).toMatchObject({ userID: 'x', projects: { [gone]: { hasTrustDialogAccepted: false } } })
    expect(statSync(trustFile(name)).mtime.getTime()).toBe(used.getTime())
  })

  it.runIf(process.platform === 'win32')('takes C:/ and c:/ for one folder', async () => {
    const [upper, lower] = ['C:/x-y-z', 'c:/x-y-z']
    writeFileSync(trustFile(name), JSON.stringify({ projects: { [upper]: { hasTrustDialogAccepted: true }, [lower]: { hasTrustDialogAccepted: true } } }))
    expect((await trustedFolders(name)).map((f) => f.path)).toEqual(['C:\\x-y-z'])
    expect(await untrustFolders(name, ['C:\\x-y-z'])).toEqual([])
  })

  it('does not quote a file it cannot read', async () => {
    writeFileSync(trustFile(name), '{"secret": oops')
    await expect(trustedFolders(name)).rejects.toThrow('The list of trusted folders could not be read')
  })
})
