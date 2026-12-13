// Comparing versions of the app, as GitHub release tags name them.

/** Splits `v1.2.0-rc.1` into its numbers and whether it is a pre-release; null when it is not a version. */
function parse(version: string): { numbers: number[]; prerelease: boolean } | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(version.trim())
  return m ? { numbers: [Number(m[1]), Number(m[2]), Number(m[3])], prerelease: m[4] !== undefined } : null
}

/**
 * True when `candidate` is a newer version than `current`. A release is newer
 * than its own pre-releases; two pre-releases of one version are not compared.
 * Anything that is not a version is never newer.
 */
export function isNewer(candidate: string, current: string): boolean {
  const a = parse(candidate)
  const b = parse(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) {
    if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] > b.numbers[i]
  }
  return b.prerelease && !a.prerelease
}
