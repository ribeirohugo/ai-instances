import { describe, expect, it } from 'vitest'
import { packageVersion, readConfig } from './config.mjs'

const ENV = {
  MSIX_IDENTITY_NAME: '12345Example.AIInstances',
  MSIX_PUBLISHER: 'CN=01234567-89AB-CDEF-0123-456789ABCDEF',
  MSIX_PUBLISHER_DISPLAY_NAME: 'Example',
  MSIX_DISPLAY_NAME: 'AI Instances'
}

describe('packageVersion', () => {
  it('never starts with 0, and ends with the 0 the Store keeps for itself', () => {
    expect(packageVersion('0.9.0')).toBe('1.9.0.0')
    expect(packageVersion('0.10.3')).toBe('1.10.3.0')
  })

  it('keeps growing when the app gets to 1.0.0', () => {
    expect(packageVersion('1.0.0')).toBe('2.0.0.0')
  })

  it('takes MSIX_VERSION as it is', () => {
    expect(packageVersion('0.9.0', '3.1.4')).toBe('3.1.4.0')
  })

  it('refuses versions the Store would reject', () => {
    expect(() => packageVersion('0.9.0', '0.9.0')).toThrow(/start with 0/)
    expect(() => packageVersion('0.9.0-beta.1')).toThrow(/major.minor.patch/)
    expect(() => packageVersion('0.70000.0')).toThrow(/65535/)
  })
})

describe('readConfig', () => {
  it('reads the identity, with x64 as the default', () => {
    expect(readConfig(ENV, '0.9.0')).toEqual({
      identityName: ENV.MSIX_IDENTITY_NAME,
      publisher: ENV.MSIX_PUBLISHER,
      publisherDisplayName: 'Example',
      displayName: 'AI Instances',
      archs: ['x64'],
      version: '1.9.0.0'
    })
  })

  it('takes several architectures', () => {
    expect(readConfig({ ...ENV, MSIX_ARCH: 'x64, arm64,x64' }, '0.9.0').archs).toEqual(['x64', 'arm64'])
    expect(() => readConfig({ ...ENV, MSIX_ARCH: 'x86' }, '0.9.0')).toThrow(/not x86/)
  })

  it('tells everything that is missing at once', () => {
    expect(() => readConfig({}, '0.9.0')).toThrow(/MSIX_IDENTITY_NAME[^]*MSIX_PUBLISHER[^]*MSIX_PUBLISHER_DISPLAY_NAME[^]*MSIX_DISPLAY_NAME/)
  })

  it('needs nothing for a test copy, and does not use the identity of the Store', () => {
    expect(readConfig({}, '0.9.0', true).identityName).toBe('AIInstances.Test')
    expect(readConfig(ENV, '0.9.0', true).identityName).toBe('AIInstances.Test')
  })
})
