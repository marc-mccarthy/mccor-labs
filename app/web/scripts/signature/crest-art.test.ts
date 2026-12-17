import { describe, expect, it } from 'vitest'
import { crestCenters, crestSpan, dropSpecks, hexToRgb, stripLoop } from './crest-art'

function image(width: number, height: number, opaque: [number, number][]): Uint8Array {
  const rgba = new Uint8Array(width * height * 4)
  for (const [x, y] of opaque) rgba.set([200, 100, 50, 255], (y * width + x) * 4)
  return rgba
}

const alphaAt = (rgba: Uint8Array, width: number, x: number, y: number) =>
  rgba[(y * width + x) * 4 + 3]

describe('dropSpecks', () => {
  const block = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => [x, y] as [number, number]))

  it('clears detached islands at or under the size limit', () => {
    const out = dropSpecks(image(8, 8, [...block, [6, 6]]), 8, 8, 2)
    expect(alphaAt(out, 8, 6, 6)).toBe(0)
  })

  it('keeps islands above the limit, such as letter counters', () => {
    const out = dropSpecks(image(8, 8, [...block, [6, 6]]), 8, 8, 2)
    expect(alphaAt(out, 8, 1, 1)).toBe(255)
  })

  it('treats diagonal neighbours as connected', () => {
    const out = dropSpecks(
      image(4, 4, [
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
      4,
      4,
      2,
    )
    expect(alphaAt(out, 4, 1, 1)).toBe(255)
  })

  it('does not change the input buffer', () => {
    const input = image(4, 4, [[3, 3]])
    dropSpecks(input, 4, 4, 2)
    expect(alphaAt(input, 4, 3, 3)).toBe(255)
  })
})

describe('crest shine path', () => {
  const size = { width: 312, height: 300 }

  it('spans the crest width plus its slanted height', () => {
    expect(crestSpan(size)).toBe(432)
  })

  it('sweeps 23 evenly spaced frames from before the crest to past it', () => {
    const centers = crestCenters(size)
    expect(centers).toHaveLength(23)
    expect(centers[0]).toBeLessThan(0)
    expect(centers.at(-1)).toBeGreaterThan(crestSpan(size))
    const steps = centers.slice(1).map((c, i) => c - (centers[i] ?? 0))
    for (const step of steps) expect(step).toBeCloseTo(steps[0] ?? 0, 9)
  })
})

describe('stripLoop', () => {
  const loop = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from('NETSCAPE2.0', 'ascii'),
    Buffer.from([0x03, 0x01, 0x00, 0x00, 0x00]),
  ])

  it('removes the loop block so the GIF plays once', () => {
    const gif = Buffer.concat([Buffer.from('GIF89a'), loop, Buffer.from(';')])
    expect(stripLoop(gif)).toEqual(Buffer.from('GIF89a;'))
  })

  it('returns a GIF without a loop block unchanged', () => {
    const gif = Buffer.from('GIF89a;')
    expect(stripLoop(gif)).toBe(gif)
  })
})

describe('hexToRgb', () => {
  it('reads a #rrggbb token', () => {
    expect(hexToRgb('#991B1b')).toEqual([153, 27, 27])
  })

  it('throws on anything that is not #rrggbb instead of drawing black', () => {
    expect(() => hexToRgb('#abc')).toThrow('#rrggbb')
    expect(() => hexToRgb('red')).toThrow('#rrggbb')
  })
})
