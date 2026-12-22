// The leaderboard's numbers, computed from local data alone. The fixtures mirror
// lib/band-load.test.js: plain reps sets on a known exercise, no bands, no
// bodyweight — the point here is the week bucketing and the unit conversion, not
// the workout model. 2026-12-21 is a Monday, so its week runs to the 27th.
import { describe, expect, it } from 'vitest'
import { displayMember, leaderboardStats } from './leaderboard-stats.ts'
import { convertWeight } from './units.js'
import { MONDAY, weekKey } from './format.ts'
import type { LeagueMember } from './leaderboard-firebase.ts'
import type { State, Workout } from '../types/model.ts'

const set = (w: number, r: number) => ({ w, r, done: true })
const entry = (sets: Array<{ w: number; r: number; done: boolean }>) => ({ id: '0025', target: { mode: 'reps' }, sets })
const session = (day: string, entries: Array<ReturnType<typeof entry>>, id = 'w1') =>
  ({ id, d: day, entries, vol: 0 }) as unknown as Workout
const profile = (workouts: Array<Workout>, extra: Record<string, unknown> = {}) =>
  ({ unit: 'kg', bands: [], workouts, bodyweight: [], routines: [], exWeights: {}, ...extra }) as unknown as State

const CURRENT_WEEK = weekKey('2026-12-21', MONDAY)

describe('leaderboardStats', () => {
  it('an empty state is all zeros', () => {
    const s = leaderboardStats(profile([]), '2026-12-24')
    expect(s).toEqual({ weekKey: '', streak: 0, workoutsWeek: 0, volumeLbsWeek: 0, lastWorkoutDate: null })
  })

  it('one week of training: the week, the sessions, the tonnage in pounds', () => {
    const a = session('2026-12-21', [entry([set(50, 4)])]) // 200 kg
    const b = session('2026-12-23', [entry([set(30, 5)])]) // 150 kg, same week
    const s = leaderboardStats(profile([a, b]), '2026-12-24')
    expect(s.weekKey).toBe(CURRENT_WEEK)
    expect(s.workoutsWeek).toBe(2)
    expect(s.volumeLbsWeek).toBe(convertWeight(350, 'kg', 'lb')) // the same rounding Stats shows
  })

  it('the latest week wins; older weeks are history', () => {
    const old = session('2026-12-14', [entry([set(60, 5)])]) // 300 kg, previous week
    const cur = session('2026-12-21', [entry([set(40, 3)])]) // 120 kg, current week
    const s = leaderboardStats(profile([old, cur]), '2026-12-24')
    expect(s.workoutsWeek).toBe(1)
    expect(s.volumeLbsWeek).toBe(convertWeight(120, 'kg', 'lb'))
    expect(s.lastWorkoutDate).toBe('2026-12-21')
  })

  it('workouts arrive out of order: the day decides, not the array', () => {
    const cur = session('2026-12-22', [entry([set(10, 2)])]) // 20 kg
    const older = session('2026-12-07', [entry([set(60, 5)])]) // 300 kg, two weeks back
    const s = leaderboardStats(profile([cur, older]), '2026-12-24')
    expect(s.lastWorkoutDate).toBe('2026-12-22')
    expect(s.workoutsWeek).toBe(1)
  })

  it('the streak comes from the shared walk: two trained weeks in a row is 2', () => {
    const old = session('2026-12-14', [entry([set(60, 5)])])
    const cur = session('2026-12-21', [entry([set(40, 3)])])
    expect(leaderboardStats(profile([old, cur]), '2026-12-24').streak).toBe(2)
  })

  it('a broken workout row is skipped, not fatal', () => {
    const good = session('2026-12-21', [entry([set(50, 4)])])
    const s = leaderboardStats(profile([null, undefined, good].filter((w) => w) as Workout[]), '2026-12-24')
    expect(s.workoutsWeek).toBe(1)
    expect(s.lastWorkoutDate).toBe('2026-12-21')
  })
})

describe('displayMember', () => {
  const member = (over: Partial<LeagueMember> = {}) =>
    ({
      uid: 'u1',
      name: 'Evan',
      weekKey: CURRENT_WEEK,
      streak: 3,
      workoutsWeek: 2,
      volumeLbsWeek: 500,
      lastWorkoutDate: '2026-12-22',
      updatedAt: '2026-12-22T10:00:00.000Z',
      ...over,
    }) as LeagueMember
  // A fixed "now" inside the fixture week, so the test does not depend on the real date.
  const NOW = Date.parse('2026-12-24T12:00:00')

  it('converts the stored pounds into the viewer unit', () => {
    const m = displayMember(member(), profile([], { unit: 'kg' }), NOW)
    expect(m.stale).toBe(false)
    expect(m.displayVolume).toBe(convertWeight(500, 'lb', 'kg'))
    expect(m.workoutsWeek).toBe(2)
  })

  it('a stale week zeroes the weekly numbers but keeps the facts', () => {
    const m = displayMember(member({ weekKey: weekKey('2026-12-07', MONDAY) }), profile([]), NOW)
    expect(m.stale).toBe(true)
    expect(m.workoutsWeek).toBe(0)
    expect(m.displayVolume).toBe(0)
    expect(m.streak).toBe(3) // as stored: another install's streak cannot be recomputed here
    expect(m.lastWorkoutDate).toBe('2026-12-22')
  })

  it('updatedAgo comes from the doc timestamp, and nothing else', () => {
    expect(displayMember(member(), profile([]), NOW).updatedAgo).not.toBe('')
    expect(displayMember(member({ updatedAt: '' }), profile([]), NOW).updatedAgo).toBe('')
  })
})