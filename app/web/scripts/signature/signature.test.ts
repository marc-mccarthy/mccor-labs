import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type Person,
  type SignatureContext,
  escapeHtml,
  parsePeople,
  phoneHref,
  readTokens,
  renderCardSignature,
  renderSignature,
} from './signature'

const css = readFileSync(
  join(import.meta.dirname, '..', '..', 'src', 'styles', 'globals.css'),
  'utf8',
)
const template = readFileSync(join(import.meta.dirname, 'template.html'), 'utf8')
const cardTemplate = readFileSync(join(import.meta.dirname, 'card-template.html'), 'utf8')

const ctx: SignatureContext = {
  assetBase: 'https://mccorlabs.com/sig/framed',
  siteUrl: 'https://mccorlabs.com',
  company: 'McCarthy Labs',
  tokens: readTokens(css),
}

const person: Person = {
  slug: 'marcm',
  name: 'Marc <McCarthy>',
  title: 'Founder · Full-Stack & AI Engineer',
  email: 'marcm@mccorlabs.com',
  phone: '+1 (612) 555-0123',
  booking: 'https://cal.com/mccorlabs',
  website: 'https://example.com',
  linkedin: 'https://www.linkedin.com/in/marc',
  github: 'https://github.com/marc-mccarthy',
  photo: 'marcm',
}

const minimal: Person = {
  slug: 'nateb',
  name: 'Nate Best',
  title: 'Consultation Specialist',
  email: 'nateb@mccorlabs.com',
}

const render = (p: Person, hasCard = true) => renderSignature(template, p, ctx, hasCard)
const flat = (html: string) => html.replace(/\s+/g, ' ').replace(/" >/g, '">')

describe('readTokens', () => {
  it('reads every colour token from the @theme block', () => {
    expect(ctx.tokens.base).toMatch(/^#[0-9a-f]{6}$/)
    expect(ctx.tokens['crimson-deep']).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('phoneHref', () => {
  it('keeps only digits and the plus sign', () => {
    expect(phoneHref('+1 (612) 555-0123')).toBe('+16125550123')
  })
})

describe('escapeHtml', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;',
    )
  })

  it('keeps astral characters as one entity', () => {
    expect(escapeHtml('A😀')).toBe('A&#128512;')
  })
})

describe('renderSignature', () => {
  const html = render(person)

  it('fills every placeholder', () => {
    expect(html).not.toMatch(/{{\w+}}/)
    expect(render(minimal, false)).not.toMatch(/{{\w+}}/)
  })

  it('keeps the stable root id and 546px width', () => {
    expect(flat(html)).toContain('<table id="sig"')
    expect(html).toContain('width="546"')
  })

  it('escapes person fields', () => {
    expect(html).toContain('Marc &lt;McCarthy&gt;')
  })

  it('emits only ASCII so mail clients cannot mis-decode it', () => {
    const accented = render({ ...person, name: 'Zoë Müller' })
    expect(accented).toContain('Zo&#235; M&#252;ller')
    expect(accented).toMatch(/^[\x00-\x7e]*$/)
  })

  it('links the framed assets and the per-person card', () => {
    expect(html).toContain('https://mccorlabs.com/sig/framed/frame-tl.gif')
    expect(html).toContain('https://mccorlabs.com/sig/framed/crest.gif')
    expect(html).toContain('https://mccorlabs.com/sig/framed/marcm.png')
    expect(html).toContain('https://mccorlabs.com/sig/framed/icon-mccor.gif')
  })

  it('splits the role from the specialty line', () => {
    expect(html).toContain('Founder, McCarthy Labs')
    expect(html).toContain('Full-Stack &amp; AI Engineer')
    const plain = render({ ...person, title: 'Designer' })
    expect(plain).toContain('Designer, McCarthy Labs')
    expect(plain).not.toContain('padding-top:2px">Designer')
  })

  it('sets the email in crimson-deep and bold', () => {
    const crimson = ctx.tokens['crimson-deep'] ?? ''
    expect(flat(html)).toContain(
      `<a href="mailto:marcm@mccorlabs.com" style="color:${crimson};text-decoration:none;font-weight:700">`,
    )
  })

  it('links the phone below the email without the US country code on display', () => {
    expect(html).toContain('href="tel:+16125550123"')
    expect(html).toContain('>(612) 555-0123</a>')
    expect(html.indexOf('mailto:')).toBeLessThan(html.indexOf('tel:'))
  })

  it('shows non-US numbers as stored', () => {
    expect(render({ ...person, phone: '+44 20 7946 0958' })).toContain(
      '>+44 20 7946 0958</a>',
    )
  })

  it('keeps the role line and crest alt as in the reference', () => {
    expect(flat(html)).toContain(
      'font-weight:700;padding-top:7px"> Founder, McCarthy Labs',
    )
    expect(html).toContain('alt="McCarthy coat of arms"')
  })

  it('shows the booking button and the three icons in order', () => {
    expect(html).toContain('href="https://cal.com/mccorlabs"')
    expect(html).toContain('Book a call')
    const order = ['icon-mccor', 'icon-linkedin', 'icon-github'].map((n) =>
      html.indexOf(n),
    )
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(order).not.toContain(-1)
    expect(html).toContain('width="24" height="56"')
  })

  it('stacks email, phone and button beside the icons', () => {
    expect(flat(html)).toMatch(
      /<td valign="bottom" style="padding:2px 0 0 0">.*mailto:.*tel:.*padding-top:7px.*Book a call.*<\/div><\/td> <td valign="bottom" style="padding:0 0 0 12px;line-height:0"><table.*icon-mccor\.gif/,
    )
  })

  it('keeps the button gap under the email when there is no phone', () => {
    const noPhone = flat(render({ ...person, phone: '' }))
    expect(noPhone).not.toContain('tel:')
    expect(noPhone).toMatch(/mailto:.*<div style="padding-top:7px"><table/)
  })

  it('puts the icons in a cell beside the phone when there is no booking', () => {
    const plain = flat(render({ ...person, booking: '' }))
    expect(plain).not.toContain('Book a call')
    expect(plain).toMatch(
      /tel:.*<\/a><\/div> <\/td> <td valign="bottom" style="padding:0 0 0 12px;line-height:0"><table.*icon-mccor\.gif/,
    )
  })

  it('shows only the email beside the icons when there is no phone and no booking', () => {
    const bare = flat(render({ ...person, phone: '', booking: '' }))
    expect(bare).not.toContain('tel:')
    expect(bare).not.toContain('Book a call')
    expect(bare).toMatch(
      /<td valign="top" style="padding:2px 0 0 0">.*mailto:.*icon-mccor\.gif/,
    )
  })

  it('fits the 546 by 190 frame', () => {
    const f = flat(html)
    expect(f).toContain('height="139"')
    expect(f).toContain('width="95" height="131"')
    expect(f).toContain('width="118" height="131"')
  })

  it('links the mccor icon to the website', () => {
    expect(html).toContain(
      '<a href="https://example.com"><img src="https://mccorlabs.com/sig/framed/icon-mccor.gif"',
    )
  })

  it('falls back to the site url when there is no website', () => {
    expect(render(minimal)).toContain(
      '<a href="https://mccorlabs.com"><img src="https://mccorlabs.com/sig/framed/icon-mccor.gif"',
    )
  })

  it('omits phone, booking, linkedin and github when missing', () => {
    const bare = render(minimal)
    expect(bare).not.toContain('tel:')
    expect(bare).not.toContain('Book a call')
    expect(bare).not.toContain('icon-linkedin')
    expect(bare).not.toContain('icon-github')
    expect(bare).toContain('icon-mccor')
  })

  it('treats empty strings as missing', () => {
    const blank = render({ ...person, phone: '', booking: '', linkedin: '', github: '' })
    expect(blank).not.toContain('tel:')
    expect(blank).not.toContain('Book a call')
    expect(blank).not.toContain('icon-linkedin')
    expect(blank).not.toContain('icon-github')
  })

  it('omits the photo cell when there is no card', () => {
    expect(render(person, false)).not.toContain('marcm.png')
  })

  it('uses only theme colours', () => {
    const used = new Set(html.match(/#[0-9a-f]{6}/gi)?.map((hex) => hex.toLowerCase()))
    expect(used.size).toBeGreaterThan(0)
    for (const hex of used) expect(Object.values(ctx.tokens)).toContain(hex)
    expect(template).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })

  it('fails on an unknown placeholder', () => {
    expect(() => renderSignature('{{nope}}', person, ctx, true)).toThrow('{{nope}}')
  })
})

describe('renderCardSignature', () => {
  const card = (p: Person, hasPhoto = true) =>
    renderCardSignature(cardTemplate, p, ctx, hasPhoto)
  const html = card(person)

  it('fills every placeholder', () => {
    expect(html).not.toMatch(/{{\w+}}/)
    expect(card(minimal, false)).not.toMatch(/{{\w+}}/)
  })

  it('keeps the stable root id at 500px wide', () => {
    expect(flat(html)).toContain('<table id="sig"')
    expect(html).toContain('width="500"')
  })

  it('frames the light card in one 2px crimson line', () => {
    expect(html).toContain(
      `background:${ctx.tokens.text ?? ''};border:2px solid ${ctx.tokens['crimson-deep'] ?? ''};border-radius:6px`,
    )
    expect(html.match(/border:2px solid/g)).toHaveLength(1)
  })

  it('links the 88 by 116 photo, the 104 by 100 crest and the 20px icons', () => {
    expect(html).toContain(
      '<img src="https://mccorlabs.com/sig/framed/marcm-card.png" width="88" height="116"',
    )
    expect(flat(html)).toContain(
      '<img src="https://mccorlabs.com/sig/framed/card-crest.png" width="104" height="100"',
    )
    for (const key of ['mccor', 'linkedin', 'github'])
      expect(html).toContain(
        `<img src="https://mccorlabs.com/sig/framed/card-icon-${key}.png" width="20" height="20"`,
      )
    expect(html).not.toContain('.gif')
  })

  it('labels the crest McCarthy in live text, not inside the image', () => {
    expect(flat(html)).toMatch(
      /alt="McCarthy coat of arms".*<td align="center" style="padding-top:3px;[^"]*text-transform:uppercase[^"]*"> McCarthy <\/td>/,
    )
  })

  it('omits the photo cell when there is no photo', () => {
    expect(card(person, false)).not.toContain('marcm-card.png')
  })

  it('widens the text cell to fill the photo column when there is no photo', () => {
    expect(flat(html)).toContain('width:260px;padding:0 16px 0 18px')
    expect(flat(card(person, false))).toContain('width:366px;padding:0 16px 0 0px')
  })

  it('fills the 486px inner row exactly with photo, text and crest', () => {
    const [, text = '', gap = ''] =
      /width:(\d+)px;padding:0 16px 0 (\d+)px/.exec(flat(html)) ?? []
    expect(88 + Number(gap) + Number(text) + 16 + 104).toBe(486)
    expect(html).toContain('width="486"')
  })

  it('stacks name, role, specialty, email and phone in order', () => {
    const order = [
      'Marc &lt;McCarthy&gt;',
      'Founder, McCarthy Labs',
      'Full-Stack &amp; AI Engineer',
      'mailto:',
      'tel:+16125550123',
      'Book a call',
    ].map((s) => html.indexOf(s))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('sets the email and phone in regular weight on a 14px line box', () => {
    expect(flat(html)).toMatch(
      /line-height:14px;[^"]*"><a href="mailto:[^"]*" style="[^"]*text-decoration:none">/,
    )
    expect(flat(html)).toMatch(
      /line-height:14px;[^"]*"><a href="tel:[^"]*" style="[^"]*text-decoration:none">/,
    )
    expect(flat(html)).not.toMatch(/font-weight:700"><a href="(mailto|tel):/)
  })

  it('puts the button beside the email and phone, with the icons on their own row', () => {
    expect(flat(html)).toMatch(
      /<td width="150" valign="middle">.*mailto:.*tel:.*<\/table><\/td> <td width="110" align="right" valign="middle">.*padding:9px 12px;[^"]*font-size:11px;line-height:12px;.*Book a call<\/a><\/td><\/tr><\/table><\/td> <\/tr><\/table><\/td><\/tr> <tr><td style="padding-top:4px">.*card-icon-mccor.*padding-left:12px.*card-icon-linkedin.*padding-left:12px.*card-icon-github/,
    )
  })

  it('gives the email and phone the full width when there is no booking', () => {
    const plain = flat(card({ ...person, booking: '' }))
    expect(plain).toContain('<td width="260" valign="middle">')
    expect(plain).not.toContain('align="right" valign="middle"')
  })

  it('spaces rows with table cells, not divs, so Outlook keeps the rhythm', () => {
    expect(html).not.toContain('<div')
    expect(cardTemplate).not.toContain('<div')
    expect(flat(html)).toContain(
      `<td height="1" bgcolor="${ctx.tokens['border-strong'] ?? ''}"`,
    )
  })

  it('starts the icons flush left when there is no booking', () => {
    const plain = flat(card({ ...person, booking: '' }))
    expect(plain).not.toContain('Book a call')
    expect(plain).toContain('<td valign="middle" style="padding-left:0px;line-height:0">')
  })

  it('omits phone, booking, linkedin, github and specialty when missing', () => {
    const bare = card(minimal)
    expect(bare).not.toContain('tel:')
    expect(bare).not.toContain('Book a call')
    expect(bare).not.toContain('card-icon-linkedin')
    expect(bare).not.toContain('card-icon-github')
    expect(bare).toContain('card-icon-mccor')
    expect(bare).toContain('Consultation Specialist, McCarthy Labs')
  })

  it('uses only theme colours', () => {
    const used = new Set(html.match(/#[0-9a-f]{6}/gi)?.map((hex) => hex.toLowerCase()))
    expect(used.size).toBeGreaterThan(0)
    for (const hex of used) expect(Object.values(ctx.tokens)).toContain(hex)
    expect(cardTemplate).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })

  it('emits only ASCII', () => {
    expect(card({ ...person, name: 'Zo\u00eb' })).toMatch(/^[\x00-\x7e]*$/)
  })
})

describe('parsePeople', () => {
  it('accepts required keys only', () => {
    expect(parsePeople(JSON.stringify([minimal]))).toEqual([minimal])
  })

  it('accepts every optional key', () => {
    expect(parsePeople(JSON.stringify([person]))).toEqual([person])
  })

  it('ignores unknown keys', () => {
    const [parsed] = parsePeople(
      JSON.stringify([{ ...minimal, facebook: 'https://fb.example' }]),
    )
    expect(parsed).toEqual(minimal)
  })

  it.each(['slug', 'name', 'title', 'email'] as const)('rejects a missing %s', (key) => {
    const broken = Object.fromEntries(Object.entries(minimal).filter(([k]) => k !== key))
    expect(() => parsePeople(JSON.stringify([broken]))).toThrow(`"${key}"`)
  })

  it('rejects a non-string required value', () => {
    expect(() => parsePeople(JSON.stringify([{ ...minimal, name: 4 }]))).toThrow('"name"')
  })

  it('rejects a non-string optional value', () => {
    expect(() => parsePeople(JSON.stringify([{ ...minimal, phone: 4 }]))).toThrow(
      '"phone"',
    )
  })

  it('accepts the card layout', () => {
    const [parsed] = parsePeople(JSON.stringify([{ ...minimal, layout: 'card' }]))
    expect(parsed?.layout).toBe('card')
  })

  it('rejects an unknown layout', () => {
    expect(() => parsePeople(JSON.stringify([{ ...minimal, layout: 'wide' }]))).toThrow(
      '"layout" must be one of framed, card',
    )
  })

  it('rejects an empty list', () => {
    expect(() => parsePeople('[]')).toThrow('non-empty')
  })
})
