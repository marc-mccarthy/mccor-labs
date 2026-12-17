export interface Person {
  slug: string
  name: string
  title: string
  email: string
  phone: string
  booking: string
  website: string
  linkedin: string
  github: string
  photo: string
}

export interface SignatureContext {
  assetBase: string
  company: string
  tokens: Record<string, string>
}

export interface Box {
  width: number
  height: number
}

interface LineStyle {
  size: number
  lineHeight: number
  gap: number
}

const TITLE_SEPARATOR = ' · '
const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif"
const US_PREFIX = /^\+1\s+/

export const CARD_PHOTO: Box = { width: 88, height: 116 }
export const CARD_CREST: Box = { width: 104, height: 100 }
export const CARD_ICON: Box = { width: 20, height: 20 }
const CARD_INNER = 486
const CARD_TEXT_GAP = 18
const CARD_TEXT_END = 16
const CARD_TEXT =
  CARD_INNER - CARD_PHOTO.width - CARD_CREST.width - CARD_TEXT_GAP - CARD_TEXT_END
const CARD_LINES = {
  specialty: { size: 12, lineHeight: 14, gap: 3 },
  email: { size: 12, lineHeight: 14, gap: 0 },
  phone: { size: 12, lineHeight: 14, gap: 2 },
} satisfies Record<string, LineStyle>
const CARD_CONTACT = 150
const ICON_GAP = 12
const PRESENTATION =
  '<table role="presentation" cellpadding="0" cellspacing="0" border="0"'

export const PERSON_KEYS = [
  'slug',
  'name',
  'title',
  'email',
  'phone',
  'booking',
  'website',
  'linkedin',
  'github',
  'photo',
] as const satisfies readonly (keyof Person)[]

export function readTokens(css: string): Record<string, string> {
  const block = /@theme\s*{([^}]*)}/.exec(css)?.[1]
  if (!block) throw new Error('globals.css has no @theme block')
  const tokens: Record<string, string> = {}
  for (const [, name, hex] of block.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6})/gi)) {
    if (name && hex) tokens[name] = hex.toLowerCase()
  }
  return tokens
}

export function requireToken(tokens: Record<string, string>, name: string): string {
  const value = tokens[name]
  if (!value) throw new Error(`missing @theme token --color-${name}`)
  return value
}

function parsePerson(entry: unknown, i: number): Person {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry))
    throw new Error(`person ${String(i)} is not an object`)
  const record = entry as Record<string, unknown>
  const unknown = Object.keys(record).filter(
    (key) => !(PERSON_KEYS as readonly string[]).includes(key),
  )
  if (unknown.length > 0)
    throw new Error(`person ${String(i)} has unknown keys: ${unknown.join(', ')}`)
  const person: Record<string, string> = {}
  for (const key of PERSON_KEYS) {
    const value = record[key]
    if (typeof value !== 'string' || value === '')
      throw new Error(`person ${String(i)} needs a non-empty string "${key}"`)
    person[key] = value
  }
  return person as unknown as Person
}

export function parsePeople(json: string): Person[] {
  const data: unknown = JSON.parse(json)
  if (!Array.isArray(data) || data.length === 0)
    throw new Error('people must be a non-empty array')
  return data.map(parsePerson)
}

export function readTeam(env: Record<string, string | undefined>): Person[] {
  const json = env.TEAM_MEMBERS
  if (!json)
    throw new Error(
      'TEAM_MEMBERS is not set. Run the signature commands from the repo root so 1Password loads it.',
    )
  return parsePeople(json)
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replace(/[^\x20-\x7e]/gu, (ch) => `&#${String(ch.codePointAt(0))};`)
}

export function phoneHref(phone: string): string {
  return phone.replace(/[^\d+]/g, '')
}

function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/{{(\w+)}}/g, (_, key: string) => {
    const value = values[key]
    if (value === undefined)
      throw new Error(`template placeholder {{${key}}} has no value`)
    return value
  })
}

function link(href: string, text: string, ink: string): string {
  return `<a href="${href}" style="color:${ink};text-decoration:none">${text}</a>`
}

function photoCell(src: string, alt: string): string {
  const { width, height } = CARD_PHOTO
  return `<td width="${String(width)}" valign="top" style="width:${String(width)}px;line-height:0"><img src="${src}" width="${String(width)}" height="${String(height)}" alt="${alt}" style="display:block;border:0;width:${String(width)}px;height:${String(height)}px"></td>\n`
}

function buttonCell(booking: string, ctx: SignatureContext): string {
  const red = requireToken(ctx.tokens, 'crimson-deep')
  const light = requireToken(ctx.tokens, 'text')
  return `<td bgcolor="${red}" style="background:${red};border-radius:3px;padding:9px 12px;font-family:${FONT};font-size:11px;line-height:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;white-space:nowrap"><a href="${escapeHtml(booking)}" style="color:${light};text-decoration:none">Book a call</a></td>`
}

interface IconLink {
  href: string
  key: 'mccor' | 'linkedin' | 'github'
  alt: string
}

function iconLinks(person: Person): IconLink[] {
  return [
    { href: person.website, key: 'mccor', alt: 'McCarthy Labs' },
    { href: person.linkedin, key: 'linkedin', alt: 'LinkedIn' },
    { href: person.github, key: 'github', alt: 'GitHub' },
  ]
}

function iconCell(src: string, icon: IconLink, gap: number): string {
  const { width, height } = CARD_ICON
  return `<td valign="middle" style="padding-left:${String(gap)}px;line-height:0"><a href="${escapeHtml(icon.href)}"><img src="${src}" width="${String(width)}" height="${String(height)}" alt="${icon.alt}" style="display:block;border:0;width:${String(width)}px;height:${String(height)}px"></a></td>`
}

function specialtyOf(person: Person): string {
  return person.title.split(TITLE_SEPARATOR).slice(1).join(TITLE_SEPARATOR)
}

function cardRow(body: string, ink: string, style: LineStyle): string {
  const gap = style.gap > 0 ? `padding-top:${String(style.gap)}px;` : ''
  return `<tr><td style="${gap}font-family:${FONT};font-size:${String(style.size)}px;line-height:${String(style.lineHeight)}px;color:${ink}">${body}</td></tr>\n`
}

function cardIcons(person: Person, ctx: SignatureContext): string {
  const cells = iconLinks(person).map((icon, i) =>
    iconCell(`${ctx.assetBase}/card-icon-${icon.key}.png`, icon, i === 0 ? 0 : ICON_GAP),
  )
  return `<tr><td style="padding-top:4px">${PRESENTATION}><tr>\n${cells.join('\n')}\n</tr></table></td></tr>\n`
}

function cardContact(person: Person, ctx: SignatureContext, ink: string): string {
  const crimson = requireToken(ctx.tokens, 'crimson-deep')
  const address = escapeHtml(person.email)
  const shown = escapeHtml(person.phone.replace(US_PREFIX, ''))
  const lines = [
    cardRow(link(`mailto:${address}`, address, crimson), crimson, CARD_LINES.email),
    cardRow(link(`tel:${phoneHref(person.phone)}`, shown, ink), ink, CARD_LINES.phone),
  ]
  const reach = `<td width="${String(CARD_CONTACT)}" valign="middle">${PRESENTATION}>\n${lines.join('')}</table></td>`
  const button = `\n<td width="${String(CARD_TEXT - CARD_CONTACT)}" align="right" valign="middle">${PRESENTATION} align="right"><tr>${buttonCell(person.booking, ctx)}</tr></table></td>`
  return `<tr><td style="padding-top:6px">${PRESENTATION} width="${String(CARD_TEXT)}" style="width:${String(CARD_TEXT)}px"><tr>\n${reach}${button}\n</tr></table></td></tr>\n${cardIcons(person, ctx)}`
}

export function renderSignature(
  template: string,
  person: Person,
  ctx: SignatureContext,
): string {
  const ink = requireToken(ctx.tokens, 'base')
  const [role = ''] = person.title.split(TITLE_SEPARATOR)
  const specialty = specialtyOf(person)
  return fillTemplate(template, {
    assetBase: ctx.assetBase,
    font: FONT,
    base: ink,
    text: requireToken(ctx.tokens, 'text'),
    crimson: requireToken(ctx.tokens, 'crimson-deep'),
    rule: requireToken(ctx.tokens, 'border-strong'),
    name: escapeHtml(person.name),
    roleLine: escapeHtml(`${role}, ${ctx.company}`),
    textWidth: String(CARD_TEXT),
    textGap: String(CARD_TEXT_GAP),
    crestWidth: String(CARD_CREST.width),
    crestHeight: String(CARD_CREST.height),
    photoCell: photoCell(
      `${ctx.assetBase}/${person.slug}-card.png`,
      escapeHtml(person.name),
    ),
    specialtyRow:
      specialty === '' ? '' : cardRow(escapeHtml(specialty), ink, CARD_LINES.specialty),
    contactBlock: cardContact(person, ctx, ink),
  })
}
