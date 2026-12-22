import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage } from './i18n'
import { paceText, paceWarning } from './pace'
import type { KnownUsage } from './usage'

/** Local times of June 2026: the 15th is a Monday. */
const at = (day: number, hour: number): number => new Date(2026, 5, day, hour).getTime()

afterEach(() => setLanguage('en'))

describe('paceText', () => {
  it('says it as the Claude app does', () => {
    expect(paceText(at(22, 23), at(25, 9), at(19, 12))).toBe('Heads up. At this pace you’ll run out Monday night, before Thursday’s reset.')
    expect(paceText(at(15, 18), at(16, 9), at(15, 12))).toBe('Heads up. At this pace you’ll run out this evening, before tomorrow’s reset.')
    expect(paceText(at(15, 15), at(15, 20), at(15, 12))).toBe('Heads up. At this pace you’ll run out this afternoon, before today’s reset.')
  })

  it('gives the date of a reset a week ahead', () => {
    setLanguage('de')
    expect(paceText(at(16, 9), at(22, 1), at(15, 13))).toBe('Hinweis: Bei diesem Tempo erreichst du dein Limit morgen früh, bevor es am 22. Juni zurückgesetzt wird.')
  })

  const when = (runsOut: number, now = at(15, 12)): string => /run out (.+), before/.exec(paceText(runsOut, at(20, 12), now))![1]

  it('names the part of the day', () => {
    expect([5, 11, 12, 16, 17, 21, 22].map((h) => when(at(17, h)))).toEqual([
      'Wednesday morning',
      'Wednesday morning',
      'Wednesday afternoon',
      'Wednesday afternoon',
      'Wednesday evening',
      'Wednesday evening',
      'Wednesday night'
    ])
    expect(when(at(16, 6))).toBe('tomorrow morning')
  })

  it('counts the hours before 5 as the night of the day before', () => {
    expect(when(at(16, 4))).toBe('tonight')
    expect(when(at(17, 4))).toBe('tomorrow night')
    expect(when(at(18, 0))).toBe('Wednesday night')
    expect(when(at(15, 4), at(15, 2))).toBe('tonight')
  })

  it('has the words of the Claude app in its languages', () => {
    setLanguage('pt-BR')
    expect(paceText(at(22, 23), at(25, 9), at(19, 12))).toBe(
      'Atenção. Nesse ritmo, você vai esgotar seu limite na noite de segunda-feira, antes da redefinição de quinta-feira.'
    )
  })
})

describe('paceWarning', () => {
  const limit = { kind: 'weekly_all', label: 'Weekly · all models', percent: 50, resetsAt: new Date(at(20, 12)).toISOString(), severity: null }
  const usage = { measuredAt: at(15, 12), checkedAt: at(15, 12) } as KnownUsage

  it('is there only when the limit runs out before it resets', () => {
    expect(paceWarning(limit, usage, at(15, 12))).toBe('Heads up. At this pace you’ll run out Wednesday afternoon, before Saturday’s reset.')
    expect(paceWarning({ ...limit, percent: 20 }, usage, at(15, 12))).toBeNull()
  })
})
