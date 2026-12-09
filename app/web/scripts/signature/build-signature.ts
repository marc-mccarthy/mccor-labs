import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  CARD_CREST,
  CARD_ICON,
  CARD_PHOTO,
  type Layout,
  type Person,
  type Renderer,
  type SignatureContext,
  parsePeople,
  readTokens,
  renderCardSignature,
  renderSignature,
  requireToken,
} from './signature'
import { dropSpecks, hexToRgb, silhouette } from './crest-art'

const HERE = import.meta.dirname
const WEB = join(HERE, '..', '..')
const OUT_DIR = join(WEB, 'public', 'sig', 'framed')
const TEAM_DIR = join(WEB, 'public', 'media', 'team')
const SRC_DIR = join(HERE, 'framed-src')
const PHOTO_DIR = join(HERE, 'photos')
const ASSET_BASE = 'https://mccorlabs.com/sig/framed'
const SITE_URL = 'https://mccorlabs.com'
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
const CARD_CREST_PX = {
  width: CARD_CREST.width * PHOTO_SCALE,
  height: CARD_CREST.height * PHOTO_SCALE,
}
const SPECK_AREA = 10
const CREST_SHADOW = { opacity: 0.35, blur: 2, drop: 2 }
const SHADOW_ROOM = Math.ceil(CREST_SHADOW.blur * 3)
const CREST_ART = {
  width: CARD_CREST_PX.width - 2 * SHADOW_ROOM,
  height: CARD_CREST_PX.height - 2 * SHADOW_ROOM - CREST_SHADOW.drop,
}
const CARD_ICONS = [
  ['mccor', 'stag.png'],
  ['linkedin', 'linkedin.png'],
  ['github', 'github.png'],
] as const

interface LayoutBuild {
  template: string
  render: Renderer
  photoSuffix: string
  photo: Box
}

const LAYOUT_BUILDS: Record<Layout, LayoutBuild> = {
  framed: {
    template: 'template.html',
    render: renderSignature,
    photoSuffix: '',
    photo: { width: 378, height: 525, radius: 36 },
  },
  card: {
    template: 'card-template.html',
    render: renderCardSignature,
    photoSuffix: '-card',
    photo: CARD_PHOTO_PX,
  },
}

function roundedMask({ width, height, radius }: Box): Buffer {
  return Buffer.from(
    `<svg width="${String(width)}" height="${String(height)}"><rect width="${String(width)}" height="${String(height)}" rx="${String(radius)}" fill="#fff"/></svg>`,
  )
}

async function renderPhoto(source: string, out: string, box: Box): Promise<void> {
  await sharp(source)
    .resize(box.width, box.height, { fit: 'cover', position: 'top' })
    .ensureAlpha()
    .composite([{ input: roundedMask(box), blend: 'dest-in' }])
    .png()
    .toFile(out)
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

async function renderCroppedPhoto(
  source: string,
  cropFile: string,
  out: string,
  box: Box,
): Promise<void> {
  const crop = parseCrop(readFileSync(cropFile, 'utf8'), cropFile)
  const { width, height } = await sharp(source).metadata()
  await sharp(source)
    .extract(cropRegion(crop, box, { width, height }, cropFile))
    .resize(box.width, box.height)
    .ensureAlpha()
    .composite([{ input: roundedMask(box), blend: 'dest-in' }])
    .png()
    .toFile(out)
}

async function ensurePhoto(person: Person, build: LayoutBuild): Promise<boolean> {
  const photo = join(OUT_DIR, `${person.slug}${build.photoSuffix}.png`)
  const crop = join(PHOTO_DIR, `${person.photo ?? ''}.json`)
  if (person.photo && existsSync(crop)) {
    await renderCroppedPhoto(
      join(PHOTO_DIR, `${person.photo}.webp`),
      crop,
      photo,
      build.photo,
    )
    return true
  }
  if (existsSync(photo)) return true
  const source = join(TEAM_DIR, `${person.photo ?? ''}.webp`)
  if (!person.photo || !existsSync(source)) return false
  await renderPhoto(source, photo, build.photo)
  return true
}

async function writeCrest(shadowColor: string): Promise<void> {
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
  const art = { width: info.width, height: info.height, channels: 4 as const }
  const { width, height } = CARD_CREST_PX
  const left = Math.round((width - art.width) / 2)
  const top = Math.round((height - art.height - CREST_SHADOW.drop) / 2)
  const blank = {
    create: {
      width,
      height,
      channels: 4 as const,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }
  const placed = await sharp(blank)
    .composite([
      {
        input: Buffer.from(silhouette(data, shadowColor, CREST_SHADOW.opacity)),
        raw: art,
        left,
        top: top + CREST_SHADOW.drop,
      },
    ])
    .raw()
    .toBuffer()
  const shadow = await sharp(placed, { raw: { width, height, channels: 4 } })
    .blur(CREST_SHADOW.blur)
    .png()
    .toBuffer()
  await sharp(blank)
    .composite([{ input: shadow }, { input: data, raw: art, left, top }])
    .png()
    .toFile(join(OUT_DIR, 'card-crest.png'))
}

async function writeCardArt(iconColor: string, shadowColor: string): Promise<void> {
  await writeCrest(shadowColor)
  for (const [key, file] of CARD_ICONS)
    await writeFlatIcon(
      join(SRC_DIR, file),
      iconColor,
      join(OUT_DIR, `card-icon-${key}.png`),
    )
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
  const tokens = readTokens(
    readFileSync(join(WEB, 'src', 'styles', 'globals.css'), 'utf8'),
  )
  const people = parsePeople(
    process.env.TEAM_MEMBERS ?? readFileSync(join(HERE, 'people.json'), 'utf8'),
  )
  const ctx: SignatureContext = {
    assetBase: ASSET_BASE,
    siteUrl: SITE_URL,
    company: COMPANY,
    tokens,
  }
  mkdirSync(OUT_DIR, { recursive: true })
  if (people.some((person) => person.layout === 'card'))
    await writeCardArt(
      requireToken(tokens, 'border-strong'),
      requireToken(tokens, 'base'),
    )
  for (const person of people) {
    const build = LAYOUT_BUILDS[person.layout ?? 'framed']
    const template = readFileSync(join(HERE, build.template), 'utf8')
    const hasPhoto = await ensurePhoto(person, build)
    writeFileSync(
      join(OUT_DIR, `${person.slug}.html`),
      build.render(template, person, ctx, hasPhoto),
    )
  }
  console.log(`wrote ${String(people.length)} signatures`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
