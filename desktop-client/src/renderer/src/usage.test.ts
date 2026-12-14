import { describe, expect, it } from 'vitest'
import type { PlanUsage } from '../../shared/types'
import { hasReset, isOutdated, mergeUsage, needsUsage, parseSavedUsage, USAGE_RETRY_MS, USAGE_TTL_MS } from './usage'

const now = Date.parse('2026-06-15T12:00:00Z')
const limit = { kind: 'session', label: 'Current session', percent: 40, resetsAt: '2026-06-15T14:00:00Z', severity: null }

function usage(fields: Partial<PlanUsage> = {}): PlanUsage {
  return { limits: [limit], extraUsage: null, error: null, rejected: false, retry: false, checkedAt: now, measuredAt: now, ...fields }
}
const offline = usage({ limits: [], error: 'Could not reach Anthropic', retry: true, checkedAt: now + 1000, measuredAt: null })

describe('mergeUsage', () => {
  const known = mergeUsage(undefined, usage(), 'a')

  it('keeps the last numbers, and when they were read, after a failed check', () => {
    expect(mergeUsage(known, offline, 'a')).toEqual({ ...offline, owner: 'a', limits: [limit], measuredAt: now })
  })

  it('replaces them after a good check', () => {
    const next = usage({ limits: [{ ...limit, percent: 90 }], checkedAt: now + 1000, measuredAt: now + 1000 })
    expect(mergeUsage(known, next, 'a')).toEqual({ ...next, owner: 'a' })
  })

  it('never shows the numbers of another account or of a rejected login', () => {
    expect(mergeUsage(known, offline, 'b').limits).toEqual([])
    expect(mergeUsage(known, { ...offline, rejected: true }, 'a').limits).toEqual([])
  })
})

describe('needsUsage', () => {
  it('fetches missing and old usage', () => {
    expect(needsUsage(undefined, now)).toBe(true)
    expect(needsUsage(usage(), now + USAGE_TTL_MS)).toBe(false)
    expect(needsUsage(usage(), now + USAGE_TTL_MS + 1)).toBe(true)
  })

  it('tries again soon after a passing failure only', () => {
    const at = offline.checkedAt + USAGE_RETRY_MS
    expect(needsUsage(offline, at - 1)).toBe(false)
    expect(needsUsage(offline, at)).toBe(true)
    expect(needsUsage({ ...offline, retry: false }, at)).toBe(false)
  })

  it('fetches once after a limit is reset', () => {
    const reset = Date.parse(limit.resetsAt)
    expect(needsUsage(usage({ checkedAt: reset - 1000, measuredAt: reset - 1000 }), reset + 1000)).toBe(true)
    // The server still reports the old reset time: do not ask again and again.
    expect(needsUsage(usage({ checkedAt: reset + 1000, measuredAt: reset + 1000 }), reset + 2000)).toBe(false)
  })
})

describe('isOutdated and hasReset', () => {
  it('tells current numbers from old ones', () => {
    expect(isOutdated(usage(), now + USAGE_TTL_MS)).toBe(false)
    expect(isOutdated(usage(), now + 3 * USAGE_TTL_MS)).toBe(true)
    expect(isOutdated(usage({ error: 'x' }), now)).toBe(true)
  })

  it('tells when a limit was reset', () => {
    expect(hasReset(limit, now)).toBe(false)
    expect(hasReset(limit, Date.parse(limit.resetsAt))).toBe(true)
    expect(hasReset({ ...limit, resetsAt: null }, now)).toBe(false)
  })
})

describe('parseSavedUsage', () => {
  it('reads what was saved and ignores anything else', () => {
    const known = mergeUsage(undefined, usage(), 'a')
    expect(parseSavedUsage(JSON.stringify({ 'claude-work': known, bad: null, old: { limits: [] } }))).toEqual({ 'claude-work': known })
    expect(parseSavedUsage(null)).toEqual({})
    expect(parseSavedUsage('{')).toEqual({})
    expect(parseSavedUsage('null')).toEqual({})
  })
})
