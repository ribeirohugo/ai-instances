import { describe, expect, it } from 'vitest'
import { normalizeFolder, otherInstanceFor, renameInSettings, ruleFor, startFolder } from './projects'

const HOME = '/home/me'

describe('normalizeFolder', () => {
  it('expands ~ and tidies separators', () => {
    expect(normalizeFolder('~/work/', HOME, 'linux')).toBe('/home/me/work')
    expect(normalizeFolder('~', HOME, 'linux')).toBe('/home/me')
    expect(normalizeFolder('/a//b', HOME, 'linux')).toBe('/a/b')
  })

  it('ignores case where the system does', () => {
    expect(normalizeFolder('C:\\Users\\Me\\Work\\', 'C:\\Users\\Me', 'win32')).toBe('c:/users/me/work')
    expect(normalizeFolder('C:\\', 'C:\\Users\\Me', 'win32')).toBe('c:/')
    expect(normalizeFolder('/Work', HOME, 'linux')).toBe('/Work')
  })

  it('keeps network paths', () => {
    expect(normalizeFolder('\\\\server\\share\\repo', 'C:\\Users\\Me', 'win32')).toBe('//server/share/repo')
  })
})

describe('ruleFor', () => {
  const rules = [
    { pattern: '~/work/*', instance: 'claude-work' },
    { pattern: '~/work/oss', instance: 'claude-personal' },
    { pattern: '~/work', instance: 'copilot-work' },
    { pattern: '~/clients/**/infra', instance: 'claude-ops' },
    { pattern: '', instance: 'claude-empty' }
  ]

  it('matches a folder, its subfolders and patterns', () => {
    expect(ruleFor('~/work/api', 'claude-x', rules, HOME, 'linux')?.instance).toBe('claude-work')
    expect(ruleFor('/home/me/work/api/src', 'claude-x', rules, HOME, 'linux')?.instance).toBe('claude-work')
    expect(ruleFor('/home/me/clients/a/b/infra/tf', 'claude-x', rules, HOME, 'linux')?.instance).toBe('claude-ops')
    expect(ruleFor('/home/me/other', 'claude-x', rules, HOME, 'linux')).toBeNull()
    // * is one folder name: ~/work itself is not under ~/work/*.
    expect(ruleFor('/home/me/work', 'claude-x', rules, HOME, 'linux')).toBeNull()
  })

  it('prefers the most precise rule', () => {
    expect(ruleFor('/home/me/work/oss/lib', 'claude-x', rules, HOME, 'linux')?.instance).toBe('claude-personal')
  })

  it('only looks at rules for the same AI', () => {
    expect(ruleFor('/home/me/work', 'copilot-x', rules, HOME, 'linux')?.instance).toBe('copilot-work')
    expect(ruleFor('/home/me/work/api', 'copilot-x', rules, HOME, 'linux')?.instance).toBe('copilot-work')
    expect(ruleFor('/home/me/work/api', 'codex-x', rules, HOME, 'linux')).toBeNull()
  })

  it('does not take a folder for one that starts with the same letters', () => {
    expect(ruleFor('/home/me/work-old', 'copilot-x', rules, HOME, 'linux')).toBeNull()
  })

  it('ignores case on Windows', () => {
    const win = [{ pattern: 'C:\\Code\\Work\\*', instance: 'claude-work' }]
    expect(ruleFor('c:\\code\\work\\API', 'claude', win, 'C:\\Users\\Me', 'win32')?.instance).toBe('claude-work')
  })
})

describe('otherInstanceFor', () => {
  const rules = [{ pattern: '~/work/*', instance: 'claude-work' }]
  it('names the linked instance only when it is another one', () => {
    expect(otherInstanceFor('~/work/api', 'claude-personal', rules, HOME, 'linux')).toBe('claude-work')
    expect(otherInstanceFor('~/work/api', 'claude', rules, HOME, 'linux')).toBe('claude-work')
    expect(otherInstanceFor('~/work/api', 'claude-work', rules, HOME, 'linux')).toBeNull()
    expect(otherInstanceFor('~/play', 'claude-personal', rules, HOME, 'linux')).toBeNull()
  })
})

describe('startFolder', () => {
  it('uses the instance folder, then the default, then home', () => {
    const settings = { instanceFolders: { 'claude-work': '/w' }, defaultCwd: '/d' }
    expect(startFolder('claude-work', settings, HOME)).toBe('/w')
    expect(startFolder('claude-x', settings, HOME)).toBe('/d')
    expect(startFolder('claude-x', { instanceFolders: {}, defaultCwd: '' }, HOME)).toBe(HOME)
  })
})

describe('renameInSettings', () => {
  it('moves the folder and the rules to the new name', () => {
    const r = renameInSettings(
      { instanceFolders: { 'claude-a': '/a', 'claude-b': '/b' }, folderRules: [{ pattern: '/x', instance: 'claude-a' }, { pattern: '/y', instance: 'claude-b' }] },
      'claude-a',
      'claude-c'
    )
    expect(r.instanceFolders).toEqual({ 'claude-c': '/a', 'claude-b': '/b' })
    expect(r.folderRules).toEqual([{ pattern: '/x', instance: 'claude-c' }, { pattern: '/y', instance: 'claude-b' }])
  })
})
