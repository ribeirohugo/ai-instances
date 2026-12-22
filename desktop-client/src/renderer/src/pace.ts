// The warning under a weekly limit that will run out before it resets, e.g.
// "Heads up. At this pace you’ll run out Monday night, before Thursday’s reset."
// Word for word as in the Claude app, whose own translations are in the
// languages it has (de, es, fr, it, ja, pt-BR). When to show it: usage.ts.

import type { UsageLimit } from '../../shared/types'
import { dateLocale, msg, t } from './i18n'
import { runsOutAt, type KnownUsage } from './usage'

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night'

const TODAY: Record<DayPart, string> = {
  morning: msg('this morning'),
  afternoon: msg('this afternoon'),
  evening: msg('this evening'),
  night: msg('tonight')
}

const TOMORROW: Record<DayPart, string> = {
  morning: msg('tomorrow morning'),
  afternoon: msg('tomorrow afternoon'),
  evening: msg('tomorrow evening'),
  night: msg('tomorrow night')
}

/** By Date.getDay(). Whole texts, because languages join the two in different ways. */
const WEEKDAYS: Record<DayPart, string>[] = [
  { morning: msg('Sunday morning'), afternoon: msg('Sunday afternoon'), evening: msg('Sunday evening'), night: msg('Sunday night') },
  { morning: msg('Monday morning'), afternoon: msg('Monday afternoon'), evening: msg('Monday evening'), night: msg('Monday night') },
  { morning: msg('Tuesday morning'), afternoon: msg('Tuesday afternoon'), evening: msg('Tuesday evening'), night: msg('Tuesday night') },
  { morning: msg('Wednesday morning'), afternoon: msg('Wednesday afternoon'), evening: msg('Wednesday evening'), night: msg('Wednesday night') },
  { morning: msg('Thursday morning'), afternoon: msg('Thursday afternoon'), evening: msg('Thursday evening'), night: msg('Thursday night') },
  { morning: msg('Friday morning'), afternoon: msg('Friday afternoon'), evening: msg('Friday evening'), night: msg('Friday night') },
  { morning: msg('Saturday morning'), afternoon: msg('Saturday afternoon'), evening: msg('Saturday evening'), night: msg('Saturday night') }
]

const BEFORE_WEEKDAY = [
  msg('Heads up. At this pace you’ll run out {runOut}, before Sunday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Monday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Tuesday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Wednesday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Thursday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Friday’s reset.'),
  msg('Heads up. At this pace you’ll run out {runOut}, before Saturday’s reset.')
]

/** Calendar days from one date to another, whatever the clock does in between. */
function daysBetween(from: Date, to: Date): number {
  const day = (d: Date): number => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((day(to) - day(from)) / 86_400_000)
}

/** "tonight", "tomorrow morning" or "Monday night". The hours before 5 are the night of the day before. */
function runOutText(at: Date, now: Date): string {
  const hour = at.getHours()
  const part: DayPart = hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
  const day = hour < 5 ? new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1) : at
  const days = daysBetween(now, day)
  if (days <= 0) return t(TODAY[part])
  return t(days === 1 ? TOMORROW[part] : WEEKDAYS[day.getDay()][part])
}

export function paceText(runsOut: number, resets: number, nowMs = Date.now()): string {
  const now = new Date(nowMs)
  const reset = new Date(resets)
  const runOut = runOutText(new Date(runsOut), now)
  const days = daysBetween(now, reset)
  if (days <= 0) return t('Heads up. At this pace you’ll run out {runOut}, before today’s reset.', { runOut })
  if (days === 1) return t('Heads up. At this pace you’ll run out {runOut}, before tomorrow’s reset.', { runOut })
  if (days < 7) return t(BEFORE_WEEKDAY[reset.getDay()], { runOut })
  // A week ahead, the name of the day would be that of today.
  return t('Heads up. At this pace you’ll run out {runOut}, before the {date} reset.', { runOut, date: reset.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' }) })
}

/** The warning to show for a limit, or null. */
export function paceWarning(limit: UsageLimit, usage: KnownUsage, now = Date.now()): string | null {
  const at = runsOutAt(limit, usage.measuredAt ?? usage.checkedAt, now)
  return at !== null && limit.resetsAt ? paceText(at, Date.parse(limit.resetsAt), now) : null
}
