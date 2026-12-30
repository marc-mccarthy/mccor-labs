import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('keeps a display size alongside a text color', () => {
    expect(cn('text-display-sm', 'text-text')).toBe('text-display-sm text-text')
  })

  it.each(['display-sm', 'display-md', 'display-lg', 'hero', 'hero-lg'])(
    'treats text-%s as a size, so a text color does not replace it',
    (size) => {
      expect(cn(`text-${size}`, 'text-text')).toBe(`text-${size} text-text`)
      expect(cn(`text-${size}`, 'text-sm')).toBe('text-sm')
    },
  )

  it('lets a later size replace a display size', () => {
    expect(cn('text-display-sm', 'text-sm')).toBe('text-sm')
  })
})
