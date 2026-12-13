import { describe, expect, it } from 'vitest'
import { configDir } from './paths'
import { nameFromCommandLine, ownerFromEnv, toolOfProcess } from './processes'

const proc = (name: string, cmd = name): { pid: number; ppid: number; name: string; cmd: string } => ({ pid: 1, ppid: 0, name, cmd })

describe('toolOfProcess', () => {
  it('knows native programs', () => {
    expect(toolOfProcess(proc('claude.exe'))).toBe('claude')
    expect(toolOfProcess(proc('copilot.exe'))).toBe('copilot')
    expect(toolOfProcess(proc('codex'))).toBe('codex')
    expect(toolOfProcess(proc('2.1.0', '/home/me/.local/share/claude/versions/2.1.0'))).toBe('claude')
  })

  it('knows npm installs, and nothing else that runs on node', () => {
    expect(toolOfProcess(proc('node', 'node /usr/lib/node_modules/@github/copilot/npm-loader.js'))).toBe('copilot')
    expect(toolOfProcess(proc('node.exe', 'node C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js'))).toBe('codex')
    expect(toolOfProcess(proc('node', 'node server.js'))).toBeNull()
  })
})

describe('nameFromCommandLine', () => {
  const known = new Set(['claude-work', 'copilot-work'])

  it('finds the launcher or the run command', () => {
    expect(nameFromCommandLine('cmd.exe /c "C:\\Users\\me\\.local\\bin\\copilot-work.cmd"', 'copilot', known)).toBe('copilot-work')
    expect(nameFromCommandLine('ai-instances.exe run claude-work -c', 'claude', known)).toBe('claude-work')
  })

  it('ignores launchers of another AI', () => {
    // copilot started from inside a claude-work session is the original.
    expect(nameFromCommandLine('cmd.exe /c claude-work.cmd', 'copilot', known)).toBeNull()
  })

  it('does not take a launcher of another tool for the original', () => {
    expect(nameFromCommandLine('cmd.exe /c claude-other.cmd', 'claude', known)).toBeUndefined()
    expect(nameFromCommandLine('bash -c "cd C:\\code\\claude-instances"', 'claude', known)).toBeNull()
  })
})

describe('ownerFromEnv', () => {
  const known = new Set(['claude-work', 'copilot-work'])

  it('uses AI_INSTANCE for the AI it names only', () => {
    const env = 'PATH=/bin\0AI_INSTANCE=claude-work\0CLAUDE_CONFIG_DIR=/x/claude-work\0'
    expect(ownerFromEnv(env, 'claude', known)).toBe('claude-work')
    expect(ownerFromEnv(env, 'copilot', known)).toBe('copilot')
  })

  it('is the original without a config variable, and nobody with a foreign one', () => {
    expect(ownerFromEnv('PATH=/bin\0', 'codex', known)).toBe('codex')
    expect(ownerFromEnv(`COPILOT_HOME=${configDir('copilot')}\0`, 'copilot', known)).toBe('copilot')
    expect(ownerFromEnv('COPILOT_HOME=/elsewhere\0', 'copilot', known)).toBeNull()
  })
})
