import { describe, expect, it } from 'vitest'
import { isNewer } from './version'

describe('isNewer', () => {
  it('compares numbers, not text', () => {
    expect(isNewer('v0.10.0', '0.9.0')).toBe(true)
    expect(isNewer('0.9.0', '0.10.0')).toBe(false)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('0.3.1', '0.3.0')).toBe(true)
  })

  it('does not offer the same version', () => {
    expect(isNewer('v0.3.0', '0.3.0')).toBe(false)
  })

  it('puts a release after its pre-releases', () => {
    expect(isNewer('0.4.0', '0.4.0-rc.1')).toBe(true)
    expect(isNewer('0.4.0-rc.1', '0.4.0')).toBe(false)
    expect(isNewer('0.4.0-rc.1', '0.3.0')).toBe(true)
  })

  it('never takes something else for a newer version', () => {
    expect(isNewer('nightly', '0.3.0')).toBe(false)
    expect(isNewer('', '0.3.0')).toBe(false)
  })
})
