// Reads and checks the settings of the Store package (see .env.example).

/** Identity of the package `--test` makes: it can never be mistaken for the Store's. */
const TEST = {
  identityName: 'AIInstances.Test',
  publisher: 'CN=AI Instances Test',
  publisherDisplayName: 'AI Instances Test',
  displayName: 'AI Instances (Test)'
}

const ARCHS = ['x64', 'arm64']

/**
 * The package's version. The Store wants four numbers, the first not 0 and the
 * last 0 (it is the Store's own). The app is still at 0.x, so the first one is
 * always one higher than the app's: versions then keep growing after 1.0.0 too.
 */
export function packageVersion(appVersion, override = '') {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(override || appVersion)
  if (!m) throw new Error(`${override ? 'MSIX_VERSION' : 'the version in package.json'} must be major.minor.patch: ${override || appVersion}`)
  const [major, minor, patch] = m.slice(1).map(Number)
  const parts = [override ? major : major + 1, minor, patch]
  if (parts[0] === 0) throw new Error('MSIX_VERSION cannot start with 0: the Store rejects it')
  if (parts.some((n) => n > 65535)) throw new Error(`Version numbers cannot be over 65535: ${parts.join('.')}`)
  return [...parts, 0].join('.')
}

/** The settings in `env`, checked. Throws with everything that is wrong, not just the first thing. */
export function readConfig(env, appVersion, test = false) {
  const value = (key) => (env[key] ?? '').trim()
  const errors = []

  const identity = test
    ? TEST
    : {
        identityName: value('MSIX_IDENTITY_NAME'),
        publisher: value('MSIX_PUBLISHER'),
        publisherDisplayName: value('MSIX_PUBLISHER_DISPLAY_NAME'),
        displayName: value('MSIX_DISPLAY_NAME')
      }
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identity.identityName)) {
    errors.push('MSIX_IDENTITY_NAME must be the Package/Identity/Name of Partner Center (3 to 50 letters, numbers, dots and dashes)')
  }
  if (!/^CN=.+/.test(identity.publisher)) errors.push('MSIX_PUBLISHER must be the Package/Identity/Publisher of Partner Center (CN=...)')
  if (!identity.publisherDisplayName) errors.push('MSIX_PUBLISHER_DISPLAY_NAME is missing')
  if (!identity.displayName) errors.push('MSIX_DISPLAY_NAME is missing')

  const archs = [...new Set((value('MSIX_ARCH') || 'x64').split(',').map((a) => a.trim()))]
  const unknown = archs.filter((a) => !ARCHS.includes(a))
  if (unknown.length > 0) errors.push(`MSIX_ARCH can have ${ARCHS.join(' and ')}, not ${unknown.join(', ')}`)

  let version = ''
  try {
    version = packageVersion(appVersion, value('MSIX_VERSION'))
  } catch (err) {
    errors.push(err.message)
  }
  if (errors.length > 0) throw new Error(errors.join('\n'))
  return { ...identity, archs, version }
}
