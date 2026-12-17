import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface Size {
  width: number
  height: number
}

const NEIGHBOURS = [-1, 0, 1].flatMap((dy) =>
  [-1, 0, 1].flatMap((dx) => (dx === 0 && dy === 0 ? [] : [[dx, dy] as const])),
)

const SHINE = {
  slant: 0.4,
  holdCs: 160,
  frames: 23,
  frameCs: 5,
  restCs: 100,
  colors: 256,
  paletteStep: 3,
  floor: '20%,100%',
  margin: 66,
  core: { sigma: 7, gain: 0.85 },
  halo: { sigma: 22, gain: 0.38 },
  trail: { sigma: 3, gain: 0.45, offset: 28 },
  alphaCut: '50%',
  maxBytes: 400_000,
}

export function dropSpecks(
  rgba: Uint8Array,
  width: number,
  height: number,
  maxArea: number,
): Uint8Array {
  const out = Uint8Array.from(rgba)
  const seen = new Uint8Array(width * height)
  const opaque = (i: number): boolean => (out[i * 4 + 3] ?? 0) > 0
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !opaque(start)) continue
    const island = [start]
    seen[start] = 1
    for (const i of island) {
      const x = i % width
      const y = Math.floor(i / width)
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const j = ny * width + nx
        if (seen[j] || !opaque(j)) continue
        seen[j] = 1
        island.push(j)
      }
    }
    if (island.length <= maxArea) for (const i of island) out[i * 4 + 3] = 0
  }
  return out
}

export function hexToRgb(hex: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(hex))
    throw new Error(`expected a #rrggbb colour, got: ${hex}`)
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ]
}

export function crestSpan(size: Size): number {
  return size.width + SHINE.slant * size.height
}

export function crestCenters(size: Size): number[] {
  const { frames, margin } = SHINE
  const total = crestSpan(size) + 2 * margin
  return Array.from({ length: frames }, (_, i) => -margin + (total * (i + 0.5)) / frames)
}

const LOOP_BLOCK = Buffer.concat([
  Buffer.from([0x21, 0xff, 0x0b]),
  Buffer.from('NETSCAPE2.0', 'ascii'),
  Buffer.from([0x03, 0x01]),
])
const LOOP_BLOCK_LENGTH = LOOP_BLOCK.length + 3

export function stripLoop(gif: Buffer): Buffer {
  const at = gif.indexOf(LOOP_BLOCK)
  if (at < 0) return gif
  return Buffer.concat([gif.subarray(0, at), gif.subarray(at + LOOP_BLOCK_LENGTH)])
}

function magick(args: string[]): void {
  try {
    execFileSync('magick', args, { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? String(error)
    throw new Error(`magick ${args.slice(0, 6).join(' ')} failed: ${stderr}`)
  }
}

export function requireMagick(): void {
  try {
    execFileSync('magick', ['-version'], { stdio: 'ignore' })
  } catch {
    throw new Error('magick (ImageMagick 7) is not installed or not on PATH')
  }
}

function pad(index: number): string {
  return String(index).padStart(3, '0')
}

function writeField(file: string, size: Size): void {
  const { width, height } = size
  const header = Buffer.from(`P5\n${String(width)} ${String(height)}\n65535\n`)
  const body = Buffer.alloc(width * height * 2)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const along = (x + 0.5 + SHINE.slant * (y + 0.5)) / crestSpan(size)
      body.writeUInt16BE(Math.round(along * 65535), (y * width + x) * 2)
    }
  }
  writeFileSync(file, Buffer.concat([header, body]))
}

function band(size: Size, center: number): string {
  const { core, halo, trail } = SHINE
  const u = `u*${String(crestSpan(size))}`
  const term = (gain: number, sigma: number, at: number): string =>
    `${String(gain)}*exp(-pow((${u}-(${String(at)}))/${String(sigma)},2))`
  return [
    term(core.gain, core.sigma, center),
    term(halo.gain, halo.sigma, center),
    term(trail.gain, trail.sigma, center - trail.offset),
  ].join('+')
}

function shineFrame(dir: string, size: Size, shine: string, i: number, center: number) {
  const bandFile = join(dir, `band-${pad(i)}.png`)
  const mask = join(dir, `mask-${pad(i)}.png`)
  const out = join(dir, `frame-${pad(i)}.png`)
  magick([
    join(dir, 'field.pgm'),
    '-fx',
    band(size, center),
    '-level',
    SHINE.floor,
    bandFile,
  ])
  magick([
    bandFile,
    join(dir, 'soft-alpha.png'),
    '-compose',
    'Multiply',
    '-composite',
    mask,
  ])
  magick([
    join(dir, 'colour.png'),
    '(',
    '-size',
    `${String(size.width)}x${String(size.height)}`,
    `xc:${shine}`,
    mask,
    '-compose',
    'Multiply',
    '-composite',
    ')',
    '-compose',
    'Screen',
    '-composite',
    join(dir, 'hard-alpha.png'),
    '-compose',
    'CopyOpacity',
    '-composite',
    out,
  ])
  return out
}

function assemble(dir: string, still: string, shines: string[], out: string): void {
  const frames = [still, ...shines, still]
  const palette = join(dir, 'palette.png')
  const sampled = frames.filter((_, i) => i % SHINE.paletteStep === 0)
  magick([
    ...sampled,
    '-append',
    '-colors',
    String(SHINE.colors),
    '+dither',
    '-unique-colors',
    palette,
  ])
  const delays = [SHINE.holdCs, ...shines.map(() => SHINE.frameCs), SHINE.restCs]
  const args = frames.flatMap((frame, i) => ['-delay', String(delays[i]), frame])
  magick([
    ...args,
    '-remap',
    palette,
    '+dither',
    '-layers',
    'OptimizeFrame',
    '-layers',
    'OptimizeTransparency',
    out,
  ])
  writeFileSync(out, stripLoop(readFileSync(out)))
  if (readFileSync(out).includes('NETSCAPE2.0'))
    throw new Error(`${out} still has a loop block`)
}

export function writeAnimatedCrest(art: string, size: Size, shine: string, out: string) {
  const dir = mkdtempSync(join(tmpdir(), 'sig-crest-'))
  try {
    const still = join(dir, 'still.png')
    magick([art, '-alpha', 'extract', join(dir, 'soft-alpha.png')])
    magick([
      join(dir, 'soft-alpha.png'),
      '-threshold',
      SHINE.alphaCut,
      join(dir, 'hard-alpha.png'),
    ])
    magick([art, '-alpha', 'off', join(dir, 'colour.png')])
    magick([
      join(dir, 'colour.png'),
      join(dir, 'hard-alpha.png'),
      '-compose',
      'CopyOpacity',
      '-composite',
      still,
    ])
    writeField(join(dir, 'field.pgm'), size)
    const shines = crestCenters(size).map((center, i) =>
      shineFrame(dir, size, shine, i, center),
    )
    assemble(dir, still, shines, out)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const bytes = statSync(out).size
  if (bytes > SHINE.maxBytes)
    throw new Error(`${out} is ${String(bytes)} bytes, over ${String(SHINE.maxBytes)}`)
  return bytes
}
