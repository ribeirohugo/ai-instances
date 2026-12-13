import { describe, expect, it } from 'vitest'
import { parseCodexStatus } from './codexStatus'

describe('parseCodexStatus', () => {
  it('reads the kind of login', () => {
    expect(parseCodexStatus(0, 'Logged in using ChatGPT\n')).toEqual({ state: 'logged-in', method: 'ChatGPT' })
    expect(parseCodexStatus(1, 'Not logged in\n')).toEqual({ state: 'logged-out' })
    expect(parseCodexStatus(1, 'Error checking login status: x').state).toBe('unknown')
  })

  it('never returns the part of the API key Codex prints', () => {
    const s = parseCodexStatus(0, 'API key configured - sk-proj-***ABCDE\n')
    expect(s).toEqual({ state: 'logged-in', method: 'API key' })
  })
})
