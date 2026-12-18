import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateState } from '../shared/types'
import { parseRelease, Updater, type Installer } from './updater'

const PAGE = 'https://github.com/ribeirohugo/ai-instances/releases/tag/v0.4.0'

function release(tag = 'v0.4.0', files = ['latest.yml', 'AI-Instances-Setup-0.4.0.exe']): unknown {
  return { tag_name: tag, html_url: PAGE, assets: files.map((name) => ({ name })) }
}

function setup(
  options: {
    answer?: () => Promise<Response>
    installer?: Partial<Installer> | null
    settings?: { checkUpdates: boolean; downloadUpdates: boolean }
  } = {}
) {
  const states: UpdateState[] = []
  const fetch = vi.fn(options.answer ?? (async () => Response.json(release())))
  const installer: Installer | null =
    options.installer === null
      ? null
      : { manifest: 'latest.yml', download: vi.fn(async () => '0.4.0'), install: vi.fn(), ...options.installer }
  const settings = options.settings ?? { checkUpdates: true, downloadUpdates: false }
  const updater = new Updater({ current: '0.3.0', installer, fetch, settings: () => settings, onState: (s) => states.push(s) })
  return { updater, states, fetch, installer, settings }
}

afterEach(() => void vi.useRealTimers())

describe('parseRelease', () => {
  it('reads the version, page and files', () => {
    expect(parseRelease(release())).toEqual({ version: '0.4.0', url: PAGE, files: ['latest.yml', 'AI-Instances-Setup-0.4.0.exe'] })
  })

  it('only links to the releases of this project', () => {
    expect(parseRelease({ tag_name: 'v1.0.0', html_url: 'https://example.com/x' })?.url).toBe(
      'https://github.com/ribeirohugo/ai-instances/releases'
    )
  })

  it('returns null for anything else', () => {
    for (const body of [null, [], 'x', {}, { tag_name: 1 }]) expect(parseRelease(body)).toBeNull()
  })
})

describe('checking', () => {
  it('reports a newer version', async () => {
    const { updater } = setup()
    expect(await updater.check()).toMatchObject({ phase: 'available', version: '0.4.0', url: PAGE, canInstall: true, checking: false })
    expect(updater.get().checkedAt).not.toBeNull()
  })

  it('reports nothing for the same or an older version, or without releases', async () => {
    for (const answer of [
      async () => Response.json(release('v0.3.0')),
      async () => Response.json(release('v0.2.0')),
      async () => new Response('', { status: 404 })
    ]) {
      const s = await setup({ answer }).updater.check()
      expect(s).toMatchObject({ phase: 'idle', version: null, error: null })
      expect(s.checkedAt).not.toBeNull()
    }
  })

  it('only offers to install when the app can, and the release is complete', async () => {
    expect((await setup({ installer: null }).updater.check()).canInstall).toBe(false)
    const incomplete = async () => Response.json(release('v0.4.0', ['checksums.txt']))
    expect(await setup({ answer: incomplete }).updater.check()).toMatchObject({ phase: 'available', canInstall: false })
  })

  it('says why a check failed, but only when the user asked for it', async () => {
    const answers = [
      async () => Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')),
      async () => new Response('', { status: 403 }),
      async () => new Response('', { status: 500 }),
      async () => new Response('<html>')
    ]
    for (const answer of answers) {
      const { updater } = setup({ answer })
      expect(await updater.check(true)).toMatchObject({ error: null, checking: false, checkedAt: null })
      expect((await updater.check()).error).toMatch(/GitHub/)
    }
  })

  it('keeps a version it found when a later check fails', async () => {
    let online = true
    const { updater } = setup({ answer: async () => (online ? Response.json(release()) : Promise.reject(new Error('offline'))) })
    await updater.check()
    online = false
    expect(await updater.check()).toMatchObject({ phase: 'available', version: '0.4.0' })
  })

  it('asks GitHub once when checked twice at the same time', async () => {
    const { updater, fetch } = setup()
    await Promise.all([updater.check(), updater.check(true)])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('checks on its own at start and every six hours, unless turned off', async () => {
    vi.useFakeTimers()
    const { updater, fetch, settings } = setup()
    updater.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(6 * 3600_000)
    expect(fetch).toHaveBeenCalledTimes(2)
    settings.checkUpdates = false
    await vi.advanceTimersByTimeAsync(24 * 3600_000)
    expect(fetch).toHaveBeenCalledTimes(2)
    updater.stop()
  })

  it('makes no request at start when turned off', () => {
    const { updater, fetch } = setup({ settings: { checkUpdates: false, downloadUpdates: true } })
    updater.start()
    updater.stop()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('downloading and installing', () => {
  it('downloads with progress, then installs when asked', async () => {
    const download: Installer['download'] = async (onProgress) => {
      onProgress(40)
      return '0.4.0'
    }
    const { updater, states, installer } = setup({ installer: { download } })
    await updater.check()
    await updater.download()
    expect(states.some((s) => s.phase === 'downloading' && s.percent === 40)).toBe(true)
    expect(updater.get()).toMatchObject({ phase: 'ready', version: '0.4.0' })
    expect(installer?.install).not.toHaveBeenCalled()
    updater.install()
    expect(installer?.install).toHaveBeenCalledTimes(1)
  })

  it('downloads on its own only when that is turned on, and never installs on its own', async () => {
    const off = setup()
    await off.updater.check()
    expect(off.installer?.download).not.toHaveBeenCalled()

    const on = setup({ settings: { checkUpdates: true, downloadUpdates: true } })
    await on.updater.check()
    await vi.waitFor(() => expect(on.updater.get().phase).toBe('ready'))
    expect(on.installer?.install).not.toHaveBeenCalled()
  })

  it('can be retried after a failed download', async () => {
    const download = vi.fn<Installer['download']>().mockRejectedValueOnce(new Error('HTTP 502\nheaders...')).mockResolvedValueOnce('0.4.0')
    const { updater } = setup({ installer: { download } })
    await updater.check()
    await updater.download()
    expect(updater.get()).toMatchObject({ phase: 'available', error: 'The download failed: HTTP 502' })
    await updater.download()
    expect(updater.get()).toMatchObject({ phase: 'ready', error: null })
  })

  it('does not look again while a version waits to be installed', async () => {
    const { updater, fetch } = setup()
    await updater.check()
    await updater.download()
    expect(await updater.check()).toMatchObject({ phase: 'ready', checking: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('goes back to ready when the installer does not start', async () => {
    const { updater } = setup()
    await updater.check()
    await updater.download()
    updater.installFailed(new Error('not installing yet'))
    expect(updater.get().error).toBeNull()
    updater.install()
    updater.installFailed(new Error('blocked'))
    expect(updater.get()).toMatchObject({ phase: 'ready', error: 'The new version could not be installed: blocked' })
  })

  it('does nothing without a version to download or install', async () => {
    const { updater, installer } = setup()
    await updater.download()
    updater.install()
    expect(installer?.download).not.toHaveBeenCalled()
    expect(installer?.install).not.toHaveBeenCalled()
  })

  it('never asks GitHub when the Microsoft Store updates the app', async () => {
    const fetch = vi.fn()
    const settings = (): { checkUpdates: boolean; downloadUpdates: boolean } => ({ checkUpdates: true, downloadUpdates: true })
    const updater = new Updater({ current: '0.3.0', installer: null, fetch, settings, onState: () => undefined, store: true })
    updater.start()
    expect(await updater.check()).toMatchObject({ phase: 'idle', checkedAt: null })
    updater.stop()
    expect(fetch).not.toHaveBeenCalled()
  })
})
