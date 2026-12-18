// Finds new versions of the app on GitHub, and downloads and installs them.
// The ai-instances program ships with the app, so a new version brings a new
// CLI too.

import { NO_UPDATE, type UpdateState } from '../shared/types'
import { isNewer } from '../shared/version'

const RELEASES_URL = 'https://github.com/ribeirohugo/ai-instances/releases'
const LATEST_URL = 'https://api.github.com/repos/ribeirohugo/ai-instances/releases/latest'

/** A check the app makes on its own runs this often. */
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000

export interface Release {
  version: string
  url: string
  /** Names of the release's files. */
  files: string[]
}

/** Downloads and installs a version in place (see installer.ts). */
export interface Installer {
  /**
   * The release file it reads to know what to download. The release workflow
   * uploads it last, so without it the release is not complete yet.
   */
  manifest: string
  /** Downloads the latest version and returns which one it is. */
  download(onProgress: (percent: number) => void): Promise<string>
  /** Quits the app, installs the downloaded version and starts it. */
  install(): void
}

export interface UpdaterOptions {
  current: string
  /** Null when the app cannot replace itself (portable, macOS, development). */
  installer: Installer | null
  fetch: (url: string, init: RequestInit) => Promise<Response>
  /** Read on every check, so changing a setting takes effect at once. */
  settings: () => { checkUpdates: boolean; downloadUpdates: boolean }
  onState: (state: UpdateState) => void
  /** The Microsoft Store updates this copy, so it never looks for new versions itself. */
  store?: boolean
}

/** Reads GitHub's answer about a release; null when it is not that. */
export function parseRelease(body: unknown): Release | null {
  const j = body as { tag_name?: unknown; html_url?: unknown; assets?: unknown } | null
  if (typeof j?.tag_name !== 'string') return null
  const assets = Array.isArray(j.assets) ? (j.assets as { name?: unknown }[]) : []
  return {
    version: j.tag_name.replace(/^v/, ''),
    url: typeof j.html_url === 'string' && j.html_url.startsWith(`${RELEASES_URL}/`) ? j.html_url : RELEASES_URL,
    files: assets.map((a) => a?.name).filter((n): n is string => typeof n === 'string')
  }
}

export class Updater {
  private state: UpdateState = { ...NO_UPDATE }
  private pending: Promise<UpdateState> | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(private readonly options: UpdaterOptions) {}

  get(): UpdateState {
    return { ...this.state }
  }

  /** Checks now and every few hours, while the setting is on. */
  start(): void {
    this.stop()
    if (this.options.store) return
    const tick = (): void => {
      if (this.options.settings().checkUpdates) void this.check(true)
    }
    tick()
    this.timer = setInterval(tick, CHECK_INTERVAL_MS)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /**
   * Looks for a newer version. A background check does not report that it
   * failed: being offline is not something to bother the user with.
   */
  check(background = false): Promise<UpdateState> {
    if (this.options.store) return Promise.resolve(this.get())
    this.pending ??= this.runCheck(background).finally(() => (this.pending = null))
    return this.pending
  }

  async download(): Promise<void> {
    const { installer } = this.options
    if (!installer || !this.state.canInstall || this.state.phase !== 'available') return
    this.set({ phase: 'downloading', percent: 0, error: null })
    try {
      const version = await installer.download((percent) => {
        if (this.state.phase === 'downloading') this.set({ percent })
      })
      this.set({ phase: 'ready', version, percent: 100 })
    } catch (err) {
      this.set({ phase: 'available', percent: 0, error: `The download failed: ${firstLine(err)}` })
    }
  }

  install(): void {
    if (!this.options.installer || this.state.phase !== 'ready') return
    this.set({ phase: 'installing', error: null })
    try {
      this.options.installer.install()
    } catch (err) {
      this.installFailed(err)
    }
  }

  /** The installer could not be started, so the app is still running. */
  installFailed(err: unknown): void {
    if (this.state.phase !== 'installing') return
    this.set({ phase: 'ready', error: `The new version could not be installed: ${firstLine(err)}` })
  }

  private async runCheck(background: boolean): Promise<UpdateState> {
    // A version already downloaded, or on its way, is not looked for again.
    if (this.state.phase !== 'idle' && this.state.phase !== 'available') return this.get()
    this.set(background ? { checking: true } : { checking: true, error: null })
    const { current, installer } = this.options
    try {
      const release = await this.fetchLatest()
      // A download may have started while GitHub answered: leave it alone.
      if (this.state.phase === 'idle' || this.state.phase === 'available') {
        this.set(
          release && isNewer(release.version, current)
            ? {
                phase: 'available',
                version: release.version,
                url: release.url,
                canInstall: installer !== null && release.files.includes(installer.manifest),
                error: null
              }
            : { phase: 'idle', version: null, url: null, canInstall: false, error: null }
        )
      }
      this.set({ checking: false, checkedAt: Date.now() })
    } catch (err) {
      this.set(background ? { checking: false } : { checking: false, error: firstLine(err) })
    }
    if (this.state.canInstall && this.options.settings().downloadUpdates) void this.download()
    return this.get()
  }

  /** The latest release, or null when there is none. Pre-releases do not count. */
  private async fetchLatest(): Promise<Release | null> {
    let res: Response
    try {
      res = await this.options.fetch(LATEST_URL, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ai-instances-desktop' },
        signal: AbortSignal.timeout(15_000)
      })
    } catch (err) {
      const e = err as Error
      throw new Error(e.name === 'TimeoutError' ? 'GitHub did not answer in time' : `Could not reach GitHub: ${e.message}`)
    }
    if (res.status === 404) return null
    if (res.status === 403 || res.status === 429) throw new Error('GitHub is limiting requests from this network. Try again later')
    if (!res.ok) throw new Error(`GitHub answered with an error (HTTP ${res.status})`)
    const release = parseRelease(await res.json().catch(() => null))
    if (!release) throw new Error("GitHub's answer could not be read")
    return release
  }

  private set(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch }
    this.options.onState(this.get())
  }
}

/** electron-updater puts whole HTTP answers and stacks in its messages. */
function firstLine(err: unknown): string {
  const line = String((err as Error)?.message ?? err).split(/\r?\n/)[0].trim()
  return line.length > 200 ? `${line.slice(0, 200)}…` : line
}
