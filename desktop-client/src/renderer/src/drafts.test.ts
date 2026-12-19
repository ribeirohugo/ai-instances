import { describe, expect, it } from 'vitest'
import { forgetDrafts, getDraft, keepDraft, renameDrafts } from './drafts'

const file = { path: '/x/settings.json', exists: true, text: '{}', version: 'v1' }

describe('drafts', () => {
  it('keeps an edit until it is saved or reverted', () => {
    keepDraft('claude-a', 'settings.json', file, '{"a":1}')
    expect(getDraft('claude-a', 'settings.json')).toEqual({ loaded: file, text: '{"a":1}' })
    expect(getDraft('claude-a', 'CLAUDE.md')).toBeUndefined()
    keepDraft('claude-a', 'settings.json', file, '{}')
    expect(getDraft('claude-a', 'settings.json')).toBeUndefined()
  })

  it('follows a rename, and only of that instance', () => {
    keepDraft('claude-a', 'settings.json', file, '1')
    keepDraft('claude-a-b', 'settings.json', file, '2')
    renameDrafts('claude-a', 'claude-c')
    expect(getDraft('claude-a', 'settings.json')).toBeUndefined()
    expect(getDraft('claude-c', 'settings.json')?.text).toBe('1')
    expect(getDraft('claude-a-b', 'settings.json')?.text).toBe('2')
    forgetDrafts('claude-c')
    expect(getDraft('claude-c', 'settings.json')).toBeUndefined()
    expect(getDraft('claude-a-b', 'settings.json')?.text).toBe('2')
  })
})
