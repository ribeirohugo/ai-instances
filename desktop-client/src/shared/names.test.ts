import { describe, expect, it } from 'vitest'
import { isTarget, isValidName, labelOf, labelProblem, toolOf } from './names'

describe('isValidName', () => {
  it.each(['claude-work', 'copilot-personal', 'codex-client-a', 'claude-a', 'copilot-1', 'codex-x--y'])('accepts %s', (name) => {
    expect(isValidName(name)).toBe(true)
  })

  it.each([
    '', 'work', 'main', 'gemini-work', 'claude', 'copilot', 'codex', 'claude-', 'claude--x', 'Claude-work', 'claude-Work', '-work',
    'claude-a b', 'claude-a_b', 'claude-a.b', '../evil', 'copilot-../evil', 'copilot-a/b', 'claude-$(id)', 'codex-a;rm', 'claude-café',
    'claude-code', 'claude-instance', 'claude-instances'
  ])('rejects %j', (name) => {
    expect(isValidName(name)).toBe(false)
  })
})

describe('isTarget', () => {
  it('accepts originals and valid names only', () => {
    expect(isTarget('copilot')).toBe(true)
    expect(isTarget('copilot-work')).toBe(true)
    expect(isTarget('claude-code')).toBe(false)
    expect(isTarget('../claude')).toBe(false)
  })
})

describe('toolOf and labelOf', () => {
  it('split a name', () => {
    expect(toolOf('copilot-client-a')?.id).toBe('copilot')
    expect(toolOf('codex')?.id).toBe('codex')
    expect(toolOf('gemini-work')).toBeNull()
    expect(labelOf('copilot-client-a')).toBe('client-a')
  })
})

describe('labelProblem', () => {
  it('explains each kind of bad label', () => {
    expect(labelProblem('claude', '')).toBe('Enter a name')
    expect(labelProblem('claude', 'Work')).toMatch(/lowercase letters/)
    expect(labelProblem('claude', 'code')).toMatch(/reserved/)
    expect(labelProblem('claude', 'work', ['claude-work'])).toMatch(/already exists/)
  })

  it('allows the same label for another AI', () => {
    expect(labelProblem('copilot', 'work', ['claude-work'])).toBeNull()
  })
})
