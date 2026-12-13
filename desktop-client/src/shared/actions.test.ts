import { describe, expect, it } from 'vitest'
import { ACTION_GROUPS, ACTIONS, actionAvailable, actionCommand, getAction } from './actions'
import { TOOL_IDS } from './tools'

describe.each(TOOL_IDS)('actions of %s', (tool) => {
  const actions = ACTIONS[tool]

  it('have one entry per id, in a known group', () => {
    expect(new Set(actions.map((a) => a.id)).size).toBe(actions.length)
    for (const a of actions) expect(ACTION_GROUPS).toContain(a.group)
  })

  it('only use plain words as arguments', () => {
    // Background actions may go through cmd.exe on Windows: nothing it could interpret.
    for (const a of actions) {
      expect(a.args.length).toBeGreaterThan(0)
      for (const arg of a.args) expect(arg).toMatch(/^-{0,2}[a-z][a-z-]*$/)
    }
  })

  it('log in from a terminal, and ask before logging out', () => {
    expect(getAction(tool, 'login')?.terminal).toBe(true)
    for (const a of actions.filter((x) => x.id === 'logout')) expect(a.confirm).toBeTruthy()
  })
})

describe('getAction', () => {
  it("only finds actions of the instance's AI", () => {
    expect(getAction('claude-work', 'logout')?.args).toEqual(['auth', 'logout'])
    expect(getAction('codex-work', 'logout')?.args).toEqual(['logout'])
    expect(getAction('copilot-work', 'logout')).toBeUndefined() // Only /logout in a session.
    expect(getAction('copilot-work', 'auto-mode-reset')).toBeUndefined()
  })

  it('returns undefined for anything not in the list', () => {
    expect(getAction('claude-work', 'rm -rf')).toBeUndefined()
    expect(getAction('claude-work', undefined)).toBeUndefined()
    expect(getAction('claude-work', { id: 'logout' })).toBeUndefined()
    expect(getAction('work', 'login')).toBeUndefined()
  })

  it('resets auto mode without a prompt nobody could answer', () => {
    expect(getAction('claude', 'auto-mode-reset')?.confirm).toBeTruthy()
    expect(getAction('claude', 'auto-mode-reset')?.args).toContain('--yes')
  })
})

describe('actionAvailable', () => {
  const logout = getAction('claude', 'logout')!
  it('offers log out only to an instance with a login', () => {
    expect(actionAvailable(logout, 'logged-in')).toBe(true)
    expect(actionAvailable(logout, 'expired')).toBe(true)
    expect(actionAvailable(logout, 'logged-out')).toBe(false)
  })

  it('offers everything while the login is not known yet', () => {
    expect(actionAvailable(logout, undefined)).toBe(true)
    expect(actionAvailable(getAction('claude', 'doctor')!, 'logged-out')).toBe(true)
  })
})

describe('actionCommand', () => {
  it('joins the command and the arguments', () => {
    expect(actionCommand('claude-work', getAction('claude', 'logout')!)).toBe('claude-work auth logout')
    expect(actionCommand('claude', getAction('claude', 'doctor')!)).toBe('claude doctor')
  })
})
