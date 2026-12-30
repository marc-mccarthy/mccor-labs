import { describe, expect, it } from 'vitest'
import { ulid } from './ulid'

const zeros = (bytes: Uint8Array) => bytes.fill(0)

describe('ulid', () => {
  it('is 26 Crockford base32 characters', () => {
    expect(ulid(new Date('2026-10-09T00:00:00Z'))).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  })

  it('encodes time first so ids sort by time', () => {
    const a = ulid(new Date('2026-10-09T00:00:00Z'), zeros)
    const b = ulid(new Date('2026-10-09T00:00:01Z'), zeros)
    expect(a < b).toBe(true)
    expect(a.slice(10)).toBe('0'.repeat(16))
  })

  it('encodes epoch zero as ten zeros', () => {
    expect(ulid(new Date(0), zeros)).toBe('0'.repeat(26))
  })

  it('carries each base32 digit of the time into the next place', () => {
    expect(ulid(new Date(32), zeros)).toBe('0000000010' + '0'.repeat(16))
    expect(ulid(new Date(33), zeros)).toBe('0000000011' + '0'.repeat(16))
    expect(ulid(new Date(32 * 32 + 5), zeros)).toBe('0000000105' + '0'.repeat(16))
  })

  it('throws on a time before 1970', () => {
    expect(() => ulid(new Date(-1), zeros)).toThrow(
      'ulid needs a valid, non-negative time',
    )
  })

  it('throws on an invalid date', () => {
    expect(() => ulid(new Date('nope'))).toThrow('ulid needs a valid, non-negative time')
  })
})
