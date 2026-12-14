import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Cli } from './cli'

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), dir: '' }))
vi.mock('electron', () => ({ net: { fetch: mocks.fetch } }))
vi.mock('./paths', () => ({
  configDir: (name: string) => join(mocks.dir, name),
  instanceEnv: () => ({}),
  usedFiles: () => [],
  isMac: false,
  isWindows: false
}))

import { checkLogin, checkUsage } from './account'

mocks.dir = mkdtempSync(join(tmpdir(), 'ai-instances-account-'))
afterAll(() => rmSync(mocks.dir, { recursive: true, force: true }))
beforeEach(() => mocks.fetch.mockReset())

function login(name: string, expiresAt: number): void {
  mkdirSync(join(mocks.dir, name), { recursive: true })
  writeFileSync(join(mocks.dir, name, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'fake', expiresAt } }))
}
const later = Date.now() + 3600_000
const answer = (percent: number): Response => Response.json({ limits: [{ kind: 'session', percent }] })

describe('checkUsage', () => {
  it('asks the server again right after a network failure', async () => {
    login('claude-offline', later)
    mocks.fetch.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED')).mockResolvedValueOnce(answer(80))
    expect(await checkUsage('claude-offline')).toMatchObject({ retry: true, limits: [], measuredAt: null })
    expect(await checkUsage('claude-offline')).toMatchObject({ error: null, limits: [{ percent: 80 }], measuredAt: expect.any(Number) })
  })

  it('reuses a recent answer of the server', async () => {
    login('claude-online', later)
    mocks.fetch.mockResolvedValue(answer(10))
    await checkUsage('claude-online')
    await checkUsage('claude-online')
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })

  it('picks up a renewed access token', async () => {
    login('claude-expired', Date.now() - 1000)
    expect(await checkUsage('claude-expired')).toMatchObject({ retry: true, limits: [] })
    expect(mocks.fetch).not.toHaveBeenCalled()
    login('claude-expired', later)
    mocks.fetch.mockResolvedValueOnce(answer(5))
    expect(await checkUsage('claude-expired')).toMatchObject({ error: null, limits: [{ percent: 5 }] })
  })
})

describe('checkLogin', () => {
  it('reports a check that fails instead of throwing', async () => {
    const cli = { inspect: () => Promise.reject(new Error('broken')) } as unknown as Cli
    expect(await checkLogin(cli, 'copilot-work')).toMatchObject({ state: 'unknown', error: expect.stringContaining('broken') })
  })
})
