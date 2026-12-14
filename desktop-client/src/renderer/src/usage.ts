// Rules for the plan usage the app keeps: when it has to be fetched again, and
// what to show while it cannot be. No UI and no API calls here, to test it.

import type { LoginStatus, PlanUsage, UsageLimit } from '../../shared/types'

/**
 * Plan usage kept by the app. After a failed check, `limits` still holds the
 * numbers of the last good one (read at `measuredAt`) and `error` says why they
 * are not newer.
 */
export interface KnownUsage extends PlanUsage {
  /** The account the numbers belong to: they are never shown for another one. */
  owner: string
}

/** Usage is fetched again when older than this. */
export const USAGE_TTL_MS = 5 * 60 * 1000
/** Same, after a check that failed for a reason that may be gone soon. */
export const USAGE_RETRY_MS = 30 * 1000

/** Identifies the account of a login. The same user can be in more than one organization. */
export function usageOwner(status: LoginStatus): string {
  return JSON.stringify([status.user, status.org])
}

/** The result of a check, with the numbers of the last good one when it got none. */
export function mergeUsage(prev: KnownUsage | undefined, next: PlanUsage, owner: string): KnownUsage {
  if (next.error === null || next.rejected || !prev || prev.owner !== owner) return { ...next, owner }
  return { ...next, owner, limits: prev.limits, extraUsage: prev.extraUsage, measuredAt: prev.measuredAt }
}

/** The limit was reset after it was read, so its percentage means nothing now. */
export function hasReset(limit: UsageLimit, now = Date.now()): boolean {
  return limit.resetsAt !== null && Date.parse(limit.resetsAt) <= now
}

/** Usage has to be fetched again without the user asking for it. */
export function needsUsage(u: PlanUsage | undefined, now = Date.now()): boolean {
  if (!u) return true
  const age = now - u.checkedAt
  if (age > USAGE_TTL_MS) return true
  if (u.error !== null) return u.retry && age >= USAGE_RETRY_MS
  // A limit was reset since: the new numbers are very different.
  return u.limits.some((l) => hasReset(l, now) && !hasReset(l, u.measuredAt ?? u.checkedAt))
}

/** The numbers are not current: the last check failed, or it was long ago. */
export function isOutdated(u: PlanUsage, now = Date.now()): boolean {
  return u.error !== null || now - (u.measuredAt ?? u.checkedAt) > 2 * USAGE_TTL_MS
}

// ---- kept between starts ---------------------------------------------------------

const STORAGE_KEY = 'planUsage'

/** Reads the last numbers of the previous start. Entries in another format are left out. */
export function parseSavedUsage(text: string | null): Record<string, KnownUsage> {
  try {
    const saved = JSON.parse(text ?? '{}') as Record<string, KnownUsage | null>
    return Object.fromEntries(
      Object.entries(saved).filter(
        (e): e is [string, KnownUsage] =>
          !!e[1] &&
          Array.isArray(e[1].limits) &&
          typeof e[1].owner === 'string' &&
          typeof e[1].checkedAt === 'number' &&
          typeof e[1].measuredAt === 'number'
      )
    )
  } catch {
    return {}
  }
}

export function loadUsage(): Record<string, KnownUsage> {
  return parseSavedUsage(localStorage.getItem(STORAGE_KEY))
}

export function saveUsage(usage: Record<string, KnownUsage>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(usage))
}
