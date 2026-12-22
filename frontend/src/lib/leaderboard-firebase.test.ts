// Unit tests for the pure helpers in leaderboard-firebase.ts. The Firebase SDK
// is only imported inside init(), so importing this module in a test does not
// pull in the SDK or touch the network.

import { describe, expect, it } from 'vitest'
import { getLeagueState, isValidCode, makeInviteCode, saveLeagueState, clearLeagueState, LEAGUE_KEY } from './leaderboard-firebase.ts'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // Crockford base32, no lookalikes

describe('makeInviteCode', () => {
  it('defaults to a 10-char code', () => {
    expect(makeInviteCode()).toHaveLength(10)
  })

  it('honours a custom length', () => {
    expect(makeInviteCode(6)).toHaveLength(6)
    expect(makeInviteCode(16)).toHaveLength(16)
  })

  it('only uses the Crockford base32 alphabet', () => {
    const code = makeInviteCode(32)
    for (const ch of code) expect(ALPHABET).toContain(ch)
  })

  it('avoids the lookalike characters 0/O, 1/I/L, U', () => {
    // The alphabet simply does not contain them; assert over many draws.
    const many = makeInviteCode(200)
    expect(many).not.toMatch(/[OILU]/)
  })

  it('is non-deterministic between calls', () => {
    const a = makeInviteCode()
    const b = makeInviteCode()
    expect(a).not.toBe(b)
  })
})

describe('isValidCode', () => {
  it('accepts every code makeInviteCode produces', () => {
    for (let i = 0; i < 20; i++) expect(isValidCode(makeInviteCode())).toBe(true)
  })

  it('trims and upper-cases before checking', () => {
    expect(isValidCode(' abc123 ')).toBe(true)
  })

  it('rejects the lookalikes and non-alphabet characters', () => {
    expect(isValidCode('ABC1O2')).toBe(false) // O
    expect(isValidCode('ABC1I2')).toBe(false) // I
    expect(isValidCode('ABC1L2')).toBe(false) // L
    expect(isValidCode('ABCU12')).toBe(false) // U
    expect(isValidCode('ABC 12')).toBe(false) // space
    expect(isValidCode('ABC-12')).toBe(false) // dash
  })

  it('rejects empty, whitespace and over-long input', () => {
    expect(isValidCode('')).toBe(false)
    expect(isValidCode('   ')).toBe(false)
    expect(isValidCode('A'.repeat(33))).toBe(false) // one past the ceiling
    expect(isValidCode('A'.repeat(32))).toBe(true) // the ceiling itself
  })
})

describe('league membership', () => {
  // localStorage may not exist at all (node without webstorage, private mode).
  // The helpers must not throw either way; the round-trip only asserts where
  // a store actually works.
  const storageWorks = (() => {
    try {
      localStorage.setItem('opengym-leaderboard-test', '1')
      const ok = localStorage.getItem('opengym-leaderboard-test') === '1'
      localStorage.removeItem('opengym-leaderboard-test')
      return ok
    } catch {
      return false
    }
  })()

  it('reads as not-joined when nothing is stored or the value is corrupt', () => {
    clearLeagueState() // whatever this environment had before
    expect(getLeagueState()).toBe(null)
    if (storageWorks) {
      localStorage.setItem(LEAGUE_KEY, 'not json at all')
      expect(getLeagueState()).toBe(null)
      localStorage.setItem(LEAGUE_KEY, JSON.stringify({ inviteCode: 'I-O-INVALID', displayName: 'x', joinedAt: 1 }))
      expect(getLeagueState()).toBe(null) // lookalikes are not a valid code
      localStorage.setItem(LEAGUE_KEY, JSON.stringify([1, 2, 3]))
      expect(getLeagueState()).toBe(null) // an array is not a league
      clearLeagueState()
    }
  })

  it('round-trips a join, upper-casing and trimming the code', () => {
    if (!storageWorks) return
    clearLeagueState()
    saveLeagueState({ inviteCode: ' abcdefghjk ', displayName: '  Evan  ', joinedAt: 1700000000000 })
    const state = getLeagueState()
    expect(state).toEqual({ inviteCode: 'ABCDEFGHIJK', displayName: 'Evan', joinedAt: 1700000000000 })
    clearLeagueState()
    expect(getLeagueState()).toBe(null)
  })
})