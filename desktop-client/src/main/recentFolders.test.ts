import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RecentFolders } from './recentFolders'

let dir: string
let file: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'recent-'))
  file = join(dir, 'sub', 'recent.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('RecentFolders', () => {
  it('keeps them newest first, once each, across starts', () => {
    const r = new RecentFolders(file)
    r.add('/a', 'claude-work', 1)
    r.add('/b', 'claude-work', 2)
    r.add('/a', 'claude-work', 3)
    r.add('/a', 'codex-work', 4)
    const want = [
      { path: '/a', instance: 'codex-work', at: 4 },
      { path: '/a', instance: 'claude-work', at: 3 },
      { path: '/b', instance: 'claude-work', at: 2 }
    ]
    expect(r.get()).toEqual(want)
    expect(new RecentFolders(file).get()).toEqual(want)
  })

  it('has a limit', () => {
    const r = new RecentFolders(file)
    for (let i = 0; i < 60; i++) r.add(`/p${i}`, 'claude-work', i)
    expect(r.get()).toHaveLength(40)
    expect(r.get()[0].path).toBe('/p59')
  })

  it('follows a renamed instance, and can be cleared', () => {
    const r = new RecentFolders(file)
    r.add('/a', 'claude-work', 1)
    r.rename('claude-work', 'claude-job')
    expect(new RecentFolders(file).get()).toEqual([{ path: '/a', instance: 'claude-job', at: 1 }])
    r.clear()
    expect(new RecentFolders(file).get()).toEqual([])
  })

  it('ignores a broken file and entries that are not valid', () => {
    const broken = join(dir, 'broken.json')
    writeFileSync(broken, '{')
    expect(new RecentFolders(broken).get()).toEqual([])
    writeFileSync(broken, JSON.stringify([{ path: '/a', instance: '../x', at: 1 }, { path: '/b', instance: 'claude', at: 2 }, null]))
    expect(new RecentFolders(broken).get()).toEqual([{ path: '/b', instance: 'claude', at: 2 }])
  })
})
