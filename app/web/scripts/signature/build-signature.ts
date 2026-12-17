import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  CARD_CREST,
  CARD_ICON,
  CARD_PHOTO,
  type Person,
  type SignatureContext,
  readTeam,
  readTokens,
  renderSignature,
  requireToken,
} from './signature'
import { dropSpecks, hexToRgb, requireMagick, writeAnimatedCrest } from './crest-art'

const HERE = import.meta.dirname
const WEB = join(HERE, '..', '..')
const OUT_DIR = join(WEB, 'public', 'sig', 'framed')
const SRC_DIR = join(HERE, 'framed-src')
const PHOTO_DIR = join(HERE, 'photos')
const ASSET_BASE = 'https://mccorlabs.com/sig/framed'
const COMPANY = 'McCarthy Labs'

interface Box {
  width: number
  height: number
  radius: number
}

export interface Crop {
  centerX: number
  top: number
  height: number
}

interface Size {
  width: number
  height: number
}

const PHOTO_SCALE = 3
const ICON_SCALE = 2
const CARD_PHOTO_PX: Box = {
  width: CARD_PHOTO.width * PHOTO_SCALE,
  height: CARD_PHOTO.height * PHOTO_SCALE,
  radius: 6 * PHOTO_SCALE,
}
const CARD_CREST_PX: Size = {
  width: CARD_CREST.width * PHOTO_SCALE,
  height: CARD_CREST.height * PHOTO_SCALE,
}
const SPECK_AREA = 10
const CREST_PAD = 6
const CREST_LIFT = 2
const CREST_ART: Size = {
  width: CARD_CREST_PX.width - 2 * CREST_PAD,
  height: CARD_CREST_PX.height - 2 * CREST_PAD - CREST_LIFT,
}
const CARD_ICONS = [
  ['mccor', 'stag.png'],
  ['linkedin', 'linkedin.png'],
  ['github', 'github.png'],
] as const

function roundedMask({ width, height, radius }: Box): Buffer {
  return Buffer.from(
    `<svg width="${String(width)}" height="${String(height)}"><rect width="${String(width)}" height="${String(height)}" rx="${String(radius)}" fill="#fff"/></svg>`,
  )
}

export function parseCrop(json: string, label: string): Crop {
  const data = JSON.parse(json) as Record<string, unknown>
  const whole = (key: keyof Crop, min: number): number => {
    const value = data[key]
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min)
      throw new Error(`${label} needs a whole number "${key}" of at least ${String(min)}`)
    return value
  }
  return {
    centerX: whole('centerX', 0),
    top: whole('top', 0),
    height: whole('height', 1),
  }
}

export function cropRegion(crop: Crop, box: Size, source: Size, label: string) {
  const width = Math.round((crop.height * box.width) / box.height)
  const left = Math.round(crop.centerX - width / 2)
  if (left < 0 || left + width > source.width || crop.top + crop.height > source.height)
    throw new Error(
      `${label} crops ${String(width)}x${String(crop.height)} at ${String(left)},${String(crop.top)}, outside the ${String(source.width)}x${String(source.height)} photo`,
    )
  return { left, top: crop.top, width, height: crop.height }
}

function requireFile(file: string, person: Person): string {
  if (!existsSync(file)) throw new Error(`${person.slug} needs ${file}`)
  return file
}

async function writePhoto(person: Person): Promise<void> {
  const source = requireFile(join(PHOTO_DIR, `${person.photo}.webp`), person)
  const cropFile = requireFile(join(PHOTO_DIR, `${person.photo}.json`), person)
  const crop = parseCrop(readFileSync(cropFile, 'utf8'), cropFile)
  const { width, height } = await sharp(source).metadata()
  await sharp(source)
    .extract(cropRegion(crop, CARD_PHOTO_PX, { width, height }, cropFile))
    .resize(CARD_PHOTO_PX.width, CARD_PHOTO_PX.height)
    .ensureAlpha()
    .composite([{ input: roundedMask(CARD_PHOTO_PX), blend: 'dest-in' }])
    .png()
    .toFile(join(OUT_DIR, `${person.slug}-card.png`))
}

async function writeCrestArt(out: string): Promise<void> {
  const source = await sharp(join(SRC_DIR, 'crest.png'))
    .trim()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const clean = dropSpecks(source.data, source.info.width, source.info.height, SPECK_AREA)
  const { data, info } = await sharp(clean, {
    raw: { width: source.info.width, height: source.info.height, channels: 4 },
  })
    .resize(CREST_ART.width, CREST_ART.height, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = CARD_CREST_PX
  await sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: data,
        raw: { width: info.width, height: info.height, channels: 4 },
        left: Math.round((width - info.width) / 2),
        top: Math.round((height - info.height - CREST_LIFT) / 2),
      },
    ])
    .png()
    .toFile(out)
}

async function writeCrest(shine: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sig-art-'))
  try {
    const art = join(dir, 'crest-art.png')
    await writeCrestArt(art)
    writeAnimatedCrest(art, CARD_CREST_PX, shine, join(OUT_DIR, 'card-crest.gif'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function writeFlatIcon(source: string, color: string, out: string): Promise<void> {
  const { data, info } = await sharp(source)
    .resize(CARD_ICON.width * ICON_SCALE, CARD_ICON.height * ICON_SCALE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const [r, g, b] = hexToRgb(color)
  const pixels = Buffer.alloc(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const light = Math.min(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) / 255
    pixels[i] = r
    pixels[i + 1] = g
    pixels[i + 2] = b
    pixels[i + 3] = Math.round((data[i + 3] ?? 0) * (1 - light))
  }
  await sharp(pixels, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(out)
}

async function main(): Promise<void> {
  const people = readTeam(process.env)
  requireMagick()
  const tokens = readTokens(
    readFileSync(join(WEB, 'src', 'styles', 'globals.css'), 'utf8'),
  )
  const ctx: SignatureContext = { assetBase: ASSET_BASE, company: COMPANY, tokens }
  const template = readFileSync(join(HERE, 'card-template.html'), 'utf8')
  mkdirSync(OUT_DIR, { recursive: true })
  await writeCrest(requireToken(tokens, 'text'))
  for (const [key, file] of CARD_ICONS)
    await writeFlatIcon(
      join(SRC_DIR, file),
      requireToken(tokens, 'border-strong'),
      join(OUT_DIR, `card-icon-${key}.png`),
    )
  for (const person of people) {
    await writePhoto(person)
    writeFileSync(
      join(OUT_DIR, `${person.slug}.html`),
      renderSignature(template, person, ctx),
    )
  }
  console.log(`wrote ${String(people.length)} signatures`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
