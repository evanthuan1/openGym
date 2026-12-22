// The numbers the friends leaderboard uploads and shows, computed from local data
// alone. Two rules govern this file:
//
// 1. The uploaded tonnage is the same number Stats shows for the same profile:
//    sessionVolume, which honours the profile's warm-up, bodyweight and band
//    settings. It is stored in pounds (the canonical unit, PLAN.md §5) and
//    converted per viewer at display time.
// 2. Pure functions: no store, no DOM, no Firebase. Everything arrives as an
//    argument, so the arithmetic is testable and the upload path stays lazy
//    (leaderboard-firebase.ts dynamic-imports the SDK; this module has none).

import { convertWeight } from './units.js'
import { fmtAgo, isoOf, MONDAY, todayISO, weekKey } from './format.ts'
import { sessionVolume, workoutDay } from './history/volume.ts'
import { streakWeeks } from './streak.ts'
import type { LeagueMember } from './leaderboard-firebase.ts'
import type { State } from '../types/model.ts'

/** What one install computes from its own data and uploads to its league. */
export type LeaderboardStats = {
  /** ISO week (Monday-start) of the latest workout; '' when never trained. */
  weekKey: string
  /** streakWeeks — the same walk Home, Stats and the server share. */
  streak: number
  /** Sessions in weekKey's week. */
  workoutsWeek: number
  /** That week's tonnage in pounds: warm-ups out, profile settings honoured. */
  volumeLbsWeek: number
  /** ISO date of the most recent workout, or null. */
  lastWorkoutDate: string | null
}

/**
 * This install's leaderboard numbers, from local data alone.
 *
 * The week is the ISO week of the most recent workout (Monday-start, per PLAN.md),
 * so a session backfilled after the fact uploads under its own day, not the day
 * it was logged. Tonnage is sessionVolume — the number Stats shows for this
 * profile — summed per week and converted to pounds once. The viewer's unit never
 * enters here: the store is always pounds.
 */
export function leaderboardStats(S: State | null | undefined, today = todayISO()): LeaderboardStats {
  const st = (S ?? {}) as State
  const workouts = Array.isArray(st.workouts) ? st.workouts : []
  const unit = st.unit === 'lb' ? 'lb' : 'kg' // same convention as bandCountOf
  const perWeek = new Map<string, { count: number; raw: number }>()
  let latestDay: string | null = null
  for (const w of workouts) {
    const day = workoutDay(w)
    if (!day) continue
    const week = weekKey(day, MONDAY)
    const slot = perWeek.get(week) ?? { count: 0, raw: 0 }
    slot.count += 1
    slot.raw += sessionVolume(w, st)
    perWeek.set(week, slot)
    if (latestDay === null || day > latestDay) latestDay = day // ISO dates sort lexicographically
  }
  const latestWeek = latestDay === null ? '' : weekKey(latestDay, MONDAY)
  const slot = latestDay === null ? undefined : perWeek.get(latestWeek)
  return {
    weekKey: latestWeek,
    streak: streakWeeks(st, today),
    workoutsWeek: slot?.count ?? 0,
    volumeLbsWeek: slot ? convertWeight(slot.raw, unit, 'lb') : 0,
    lastWorkoutDate: latestDay,
  }
}

/** A member doc, ready for the Friends screen, already in the viewer's unit. */
export type MemberView = {
  name: string
  /** As stored: another install's streak cannot be recomputed locally. */
  streak: number
  /** Sessions in the member's week; 0 when that week is stale. */
  workoutsWeek: number
  /** Tonnage in pounds (canonical, the sort key); 0 when stale. */
  volumeLbsWeek: number
  /** volumeLbsWeek converted to the viewer's unit; 0 when stale. */
  displayVolume: number
  /** The member's latest workout date, as stored (a fact, never zeroed). */
  lastWorkoutDate: string | null
  /** "3 days ago", from the doc's updatedAt; '' when missing. */
  updatedAgo: string
  /** True when the member's week is not the current one. The UI dims the row. */
  stale: boolean
}

/**
 * A member doc for display. A stale week (weekKey before the current one) zeroes
 * the weekly numbers — the member simply has not trained this week, and showing
 * last week's totals as "this week" would be a lie — but the streak and the last
 * workout date stay as stored, and the tonnage is converted to the viewer's unit
 * with the same rounding every other screen uses.
 */
export function displayMember(member: LeagueMember, S: State | null | undefined, now = Date.now()): MemberView {
  const currentWeek = weekKey(isoOf(new Date(now)), MONDAY)
  const stale = member.weekKey !== currentWeek
  const unit = S?.unit === 'lb' ? 'lb' : 'kg'
  const lbs = stale ? 0 : member.volumeLbsWeek
  const ts = Date.parse(member.updatedAt ?? '')
  return {
    name: member.name,
    streak: member.streak,
    workoutsWeek: stale ? 0 : member.workoutsWeek,
    volumeLbsWeek: lbs,
    displayVolume: stale ? 0 : convertWeight(lbs, 'lb', unit),
    lastWorkoutDate: member.lastWorkoutDate,
    updatedAgo: Number.isFinite(ts) && ts > 0 ? fmtAgo(ts, now) : '',
    stale,
  }
}