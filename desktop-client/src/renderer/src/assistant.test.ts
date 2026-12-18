import { describe, expect, it } from 'vitest'
import { splitReply, type Proposal } from '../../shared/assistant'
import { DEFAULT_SETTINGS, NO_UPDATE, type Instance, type LoginStatus, type SystemInfo } from '../../shared/types'
import { assistantInstances, describeApp, describeProposal, type AppSnapshot } from './assistant'
import { parseMarkdown } from './markdown'

const instance = (name: string, fields: Partial<Instance> = {}): Instance => ({
  name,
  tool: 'claude',
  command: name,
  config: `/home/jane/.ai-instances/${name}`,
  launchers: [`/home/jane/.local/bin/${name}`],
  loggedIn: true,
  account: 'jane@example.com',
  org: 'Secret Org',
  lastUsed: null,
  sizeBytes: 10,
  removed: false,
  main: false,
  shares: true,
  ...fields
})
const login = (state: LoginStatus['state']): LoginStatus => ({
  state,
  method: 'claude.ai',
  user: 'jane@example.com',
  org: 'Secret Org',
  plan: 'pro',
  expiresAt: null,
  error: null,
  checkedAt: 0
})
const system: SystemInfo = {
  platform: 'linux',
  appVersion: '1.0.0',
  storeApp: false,
  electronVersion: '45.0.0',
  home: '/home/jane',
  binDir: '/home/jane/.local/bin',
  cli: {
    found: true,
    source: 'custom',
    path: '/home/jane/bin/ai-instances',
    version: '1.0.0',
    error: null,
    installed: { path: '/home/jane/.local/bin/ai-instances', version: '1.0.0' },
    installAction: null,
    binDirOnPath: false
  },
  tools: { claude: '2.1.0', copilot: null, codex: null },
  hasWindowsTerminal: false
}
const snapshot: AppSnapshot = {
  page: 'settings/privacy',
  system,
  settings: { ...DEFAULT_SETTINGS, cliPath: '/home/jane/bin/ai-instances', defaultCwd: '/home/jane/projects' },
  active: [instance('claude-work')],
  removed: [instance('claude-old', { removed: true })],
  running: { 'claude-work': [1, 2] },
  login: { 'claude-work': login('logged-in') },
  usage: {
    'claude-work': {
      limits: [{ kind: 'session', label: 'Session', percent: 40, resetsAt: '2026-01-01T05:00:00Z', severity: null }],
      extraUsage: null,
      error: null,
      rejected: false,
      retry: false,
      checkedAt: Date.parse('2026-01-01T00:00:00Z'),
      measuredAt: Date.parse('2026-01-01T00:00:00Z'),
      owner: '["jane@example.com","Secret Org"]'
    }
  },
  update: NO_UPDATE
}

describe('describeApp', () => {
  it('tells what helps to answer', () => {
    expect(describeApp(snapshot, new Date('2026-01-01T00:01:00Z'))).toMatchObject({
      page: 'settings/privacy',
      command: { launchersFolderOnPath: false, customPathSet: true },
      aiVersions: { claude: '2.1.0', copilot: 'not installed' },
      settings: { theme: 'system', defaultCwd: '~/projects' },
      instances: [{ name: 'claude-work', login: 'logged-in', plan: 'pro', runningProcesses: 2, planUsage: [{ usedPercent: 40 }], planUsageOutdated: false }],
      removedInstances: ['claude-old']
    })
  })

  it('never tells who the user is', () => {
    expect(JSON.stringify(describeApp(snapshot))).not.toMatch(/jane|example\.com|Secret Org/)
  })
})

describe('assistantInstances', () => {
  it('lists the Claude Code ones with a login', () => {
    const active = [
      instance('claude', { main: true }),
      instance('claude-a'),
      instance('claude-b', { loggedIn: false }),
      instance('claude-c'),
      instance('copilot', { tool: 'copilot' })
    ]
    expect(assistantInstances(active, { 'claude-a': login('expired'), 'claude-c': login('logged-in') })).toEqual(['claude', 'claude-c'])
  })
})

describe('describeProposal', () => {
  const show = (p: Proposal): ReturnType<typeof describeProposal> => describeProposal(p, DEFAULT_SETTINGS)

  it('says what changes, from what', () => {
    expect(show({ kind: 'settings', set: { theme: 'dark', checkUsage: false } }).details).toEqual(['Theme: System → Dark', 'Check plan usage: On → Off'])
  })

  it('names tabs as the app does', () => {
    expect(show({ kind: 'open', page: 'settings', tab: 'command-line' }).title).toBe('Go to Settings → Command line')
    expect(show({ kind: 'open', page: 'instance', name: 'claude-a', tab: 'settings.json' }).title).toBe('Go to claude-a → settings.json')
  })

  it('shows the command it runs', () => {
    expect(show({ kind: 'create', name: 'claude-b', from: 'claude' }).command).toBe('ai-instances create claude-b --copy-config')
    expect(show({ kind: 'create', name: 'claude-b', from: 'claude-a' }).command).toBe('ai-instances create claude-b --from claude-a')
    expect(show({ kind: 'action', name: 'claude-a', action: 'logout' })).toMatchObject({ command: 'claude-a auth logout', button: 'Review…' })
  })
})

describe('splitReply', () => {
  const block = '```ai-instances\n{"kind":"start"}\n```'

  it('takes the proposals out of the text', () => {
    expect(splitReply(`One.\n\n${block}\n\nTwo.`)).toEqual({ text: 'One.\n\nTwo.', blocks: ['{"kind":"start"}'] })
    expect(splitReply('Run:\n```\nls\n```').text).toBe('Run:\n```\nls\n```')
  })

  it('never shows one while it is written', () => {
    for (let i = 1; i < block.length; i++) {
      // One backtick may still be `code`.
      expect(splitReply(`One.\n${block.slice(0, i)}`).text, block.slice(0, i)).toBe(i === 1 ? 'One.\n`' : 'One.')
    }
  })
})

describe('parseMarkdown', () => {
  it('reads what the assistant writes', () => {
    expect(parseMarkdown('# Title\nSee **Settings → Privacy** or `ls`.\n\n- one\n- two\n\n1. first\n```sh\nls -a\n```')).toEqual([
      { type: 'heading', content: [{ type: 'text', text: 'Title' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'See ' },
          { type: 'bold', text: 'Settings → Privacy' },
          { type: 'text', text: ' or ' },
          { type: 'code', text: 'ls' },
          { type: 'text', text: '.' }
        ]
      },
      { type: 'list', ordered: false, items: [[{ type: 'text', text: 'one' }], [{ type: 'text', text: 'two' }]] },
      { type: 'list', ordered: true, items: [[{ type: 'text', text: 'first' }]] },
      { type: 'code', text: 'ls -a' }
    ])
  })

  it('keeps HTML as text and drops the address of links', () => {
    expect(parseMarkdown('<img src=x> [here](https://example.com)')).toEqual([{ type: 'paragraph', content: [{ type: 'text', text: '<img src=x> here' }] }])
  })
})
