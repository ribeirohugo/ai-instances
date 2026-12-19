import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type AppSettings } from '../shared/types'
import { exportSettings, readSettingsFile, SettingsStore } from './settings'

const dir = mkdtempSync(join(tmpdir(), 'ai-instances-settings-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const CUSTOM: AppSettings = {
  language: 'pt-PT',
  theme: 'dark',
  terminal: 'console',
  defaultCwd: '/projects',
  cliPath: '/opt/ai-instances',
  showBackground: true,
  checkUsage: false,
  checkUpdates: false,
  downloadUpdates: true,
  sessionMessage: 'good morning',
  autoStartSession: true,
  instanceFolders: { 'claude-work': '/projects/work' },
  folderRules: [{ pattern: '~/work/*', instance: 'claude-work' }],
  closeToTray: true,
  notifications: false
}

function file(settings: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ app: 'ai-instances-desktop', format: 1, settings, ...extra })
}

describe('SettingsStore', () => {
  it('starts with the defaults and keeps what is changed', () => {
    const path = join(dir, 'new', 'settings.json')
    const store = new SettingsStore(path)
    expect(store.get()).toEqual(DEFAULT_SETTINGS)
    store.update({ theme: 'dark', checkUpdates: false })
    expect(new SettingsStore(path).get()).toEqual({ ...DEFAULT_SETTINGS, theme: 'dark', checkUpdates: false })
  })

  it('fills in settings an older version did not have', () => {
    const path = join(dir, 'old.json')
    writeFileSync(path, JSON.stringify({ theme: 'light', checkUsage: false }))
    expect(new SettingsStore(path).get()).toEqual({ ...DEFAULT_SETTINGS, theme: 'light', checkUsage: false })
  })

  it('never sends messages on its own unless told to', () => {
    expect(DEFAULT_SETTINGS.autoStartSession).toBe(false)
  })

  it('keeps the last message when the new one could not start a session', () => {
    const store = new SettingsStore(join(dir, 'message.json'))
    store.update({ sessionMessage: 'good morning' })
    for (const sessionMessage of ['', '  ', '/usage', 'x'.repeat(201)]) store.update({ sessionMessage })
    expect(store.get().sessionMessage).toBe('good morning')
  })

  it('ignores unknown settings, invalid values and files that are not settings', () => {
    const path = join(dir, 'bad.json')
    const store = new SettingsStore(path)
    store.update({ theme: 'pink', checkUsage: 'no', other: 1 } as unknown as Partial<AppSettings>)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(DEFAULT_SETTINGS)
    for (const text of ['null', '[]', '{', '"x"']) {
      writeFileSync(path, text)
      expect(new SettingsStore(path).get()).toEqual(DEFAULT_SETTINGS)
    }
  })
})

describe('exporting and importing settings', () => {
  it('brings every setting back, except the path of the CLI', () => {
    const text = exportSettings(CUSTOM, '0.3.0')
    expect(text).not.toContain('/opt/ai-instances')
    const { cliPath: _, ...rest } = CUSTOM
    expect(readSettingsFile(text, () => true)).toEqual({ patch: rest, skipped: [] })
  })

  it('never takes a program to run from a file', () => {
    const r = readSettingsFile(file({ theme: 'dark', cliPath: '/tmp/evil' }), () => true)
    expect(r.patch).toEqual({ theme: 'dark' })
    expect(r.skipped).toHaveLength(1)
    expect(r.skipped[0]).toContain('custom path')
  })

  it('leaves out a folder that is not on this computer', () => {
    const r = readSettingsFile(file({ defaultCwd: '/gone' }), () => false)
    expect(r.patch).toEqual({})
    expect(r.skipped[0]).toContain('/gone')
    // Empty means the home folder, which every computer has.
    expect(readSettingsFile(file({ defaultCwd: '' }), () => false)).toEqual({ patch: { defaultCwd: '' }, skipped: [] })
  })

  it('reports invalid values and ignores settings it does not know', () => {
    const r = readSettingsFile(file({ theme: 'pink', checkUsage: false, fromTheFuture: 1 }), () => true)
    expect(r).toEqual({ patch: { checkUsage: false }, skipped: ['theme (not a valid value)'] })
  })

  it('reads a file saved with a byte order mark', () => {
    expect(readSettingsFile('﻿' + file({ theme: 'dark' }), () => true).patch).toEqual({ theme: 'dark' })
  })

  it('refuses anything else', () => {
    for (const text of ['', 'hello', 'null', '[]', '{"theme":"dark"}', JSON.stringify({ app: 'other', format: 1, settings: {} })]) {
      expect(() => readSettingsFile(text, () => true)).toThrow('not a settings file')
    }
    expect(() => readSettingsFile(file({ theme: 'dark' }, { format: 2 }), () => true)).toThrow('newer version')
    expect(() => readSettingsFile(file({}), () => true)).toThrow('no settings')
  })
})
