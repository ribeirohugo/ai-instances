import { describe, expect, it } from 'vitest'
import { stillCovering } from './trust'

describe('stillCovering', () => {
  const all = ['C:\\code', 'C:\\code\\app', 'C:\\codex', 'C:\\other']

  it('finds the trusted folder above a removed one', () => {
    expect(stillCovering('claude-work', ['c:/code/app'], all, 'win32')).toEqual(['C:\\code'])
    expect(stillCovering('copilot', ['C:\\code\\app'], all, 'win32')).toEqual(['C:\\code'])
  })

  it('is empty when that one is removed too, or only has a similar name', () => {
    expect(stillCovering('claude', ['C:\\code', 'C:\\code\\app'], all, 'win32')).toEqual([])
    expect(stillCovering('claude', ['C:\\codex'], all, 'win32')).toEqual([])
  })

  it('counts a drive, and nothing for Codex', () => {
    expect(stillCovering('claude', ['C:\\code'], ['C:\\', 'C:\\code'], 'win32')).toEqual(['C:\\'])
    expect(stillCovering('codex', ['C:\\code\\app'], all, 'win32')).toEqual([])
  })
})
