import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PERSON_KEYS,
  type Person,
  type SignatureContext,
  escapeHtml,
  parsePeople,
  phoneHref,
  readTeam,
  readTokens,
  renderSignature,
} from './signature'

const css = readFileSync(
  join(import.meta.dirname, '..', '..', 'src', 'styles', 'globals.css'),
  'utf8',
)
const template = readFileSync(join(import.meta.dirname, 'card-template.html'), 'utf8')

const ctx: SignatureContext = {
  assetBase: 'https://mccorlabs.com/sig/framed',
  company: 'McCor Labs',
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

const render = (p: Person) => renderSignature(template, p, ctx)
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
  })

  it('fails on an unknown placeholder', () => {
    expect(() => renderSignature('{{nope}}', person, ctx)).toThrow('{{nope}}')
  })

  it('keeps the stable root id at 500px wide', () => {
    expect(flat(html)).toContain('<table id="sig"')
    expect(html).toContain('width="500"')
  })

  it('escapes person fields', () => {
    expect(html).toContain('Marc &lt;McCarthy&gt;')
  })

  it('frames the light card in one 2px crimson line', () => {
    expect(html).toContain(
      `background:${ctx.tokens.text ?? ''};border:2px solid ${ctx.tokens['crimson-deep'] ?? ''};border-radius:6px`,
    )
    expect(html.match(/border:2px solid/g)).toHaveLength(1)
  })

  it('links the 88 by 116 photo, the animated 104 by 100 crest and the 20px icons', () => {
    expect(html).toContain(
      '<img src="https://mccorlabs.com/sig/framed/marcm-card.png" width="88" height="116"',
    )
    expect(flat(html)).toContain(
      '<img src="https://mccorlabs.com/sig/framed/card-crest.gif" width="104" height="100"',
    )
    for (const key of ['mccor', 'linkedin', 'github'])
      expect(html).toContain(
        `<img src="https://mccorlabs.com/sig/framed/card-icon-${key}.png" width="20" height="20"`,
      )
    expect(html.match(/\.gif"/g)).toHaveLength(1)
  })

  it('labels the crest McCor Labs in live text at 1px spacing, not inside the image', () => {
    expect(flat(html)).toMatch(
      /alt="McCarthy Coat of Arms".*<td align="center" style="padding-top:3px;[^"]*letter-spacing:1px;[^"]*text-transform:uppercase[^"]*"> McCor Labs <\/td>/,
    )
  })

  it('fills the 486px inner row exactly with photo, text and crest', () => {
    const [, text = '', gap = ''] =
      /width:(\d+)px;padding:0 16px 0 (\d+)px/.exec(flat(html)) ?? []
    expect(88 + Number(gap) + Number(text) + 16 + 104).toBe(486)
    expect(html).toContain('width="486"')
  })

  it('splits the role from the specialty line', () => {
    expect(html).toContain('Founder, McCor Labs')
    expect(html).toContain('Full-Stack &amp; AI Engineer')
    const plain = render({ ...person, title: 'Designer' })
    expect(plain).toContain('Designer, McCor Labs')
    const rows = (h: string) => h.match(/font-size:12px;line-height:14px/g)?.length
    expect(rows(html)).toBe(3)
    expect(rows(plain)).toBe(2)
  })

  it('stacks name, role, specialty, email, phone and button in order', () => {
    const order = [
      'Marc &lt;McCarthy&gt;',
      'Founder, McCor Labs',
      'Full-Stack &amp; AI Engineer',
      'mailto:',
      'tel:+16125550123',
      'Book a call',
    ].map((s) => html.indexOf(s))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('shows the phone without the US country code but links all of it', () => {
    expect(html).toContain('href="tel:+16125550123"')
    expect(html).toContain('>(612) 555-0123</a>')
    expect(render({ ...person, phone: '+44 20 7946 0958' })).toContain(
      '>+44 20 7946 0958</a>',
    )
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

  it('links the icons to the website, LinkedIn and GitHub', () => {
    expect(html).toContain(
      '<a href="https://example.com"><img src="https://mccorlabs.com/sig/framed/card-icon-mccor.png"',
    )
    expect(html).toContain('<a href="https://www.linkedin.com/in/marc"><img')
    expect(html).toContain('<a href="https://github.com/marc-mccarthy"><img')
  })

  it('spaces rows with table cells, not divs, so Outlook keeps the rhythm', () => {
    expect(html).not.toContain('<div')
    expect(template).not.toContain('<div')
    expect(flat(html)).toContain(
      `<td height="1" bgcolor="${ctx.tokens['border-strong'] ?? ''}"`,
    )
  })

  it('uses only theme colours', () => {
    const used = new Set(html.match(/#[0-9a-f]{6}/gi)?.map((hex) => hex.toLowerCase()))
    expect(used.size).toBeGreaterThan(0)
    for (const hex of used) expect(Object.values(ctx.tokens)).toContain(hex)
    expect(template).not.toMatch(/#[0-9a-f]{3,6}\b/i)
  })

  it('emits only ASCII so mail clients cannot mis-decode it', () => {
    const accented = render({ ...person, name: 'Zoë Müller' })
    expect(accented).toContain('Zo&#235; M&#252;ller')
    expect(accented).toMatch(/^[\x00-\x7e]*$/)
  })
})

describe('parsePeople', () => {
  it('accepts a person with every key', () => {
    expect(parsePeople(JSON.stringify([person]))).toEqual([person])
  })

  it.each(PERSON_KEYS)('rejects a missing %s', (key) => {
    const broken = Object.fromEntries(Object.entries(person).filter(([k]) => k !== key))
    expect(() => parsePeople(JSON.stringify([broken]))).toThrow(`"${key}"`)
  })

  it('rejects an empty value', () => {
    expect(() => parsePeople(JSON.stringify([{ ...person, github: '' }]))).toThrow(
      '"github"',
    )
  })

  it('rejects a non-string value', () => {
    expect(() => parsePeople(JSON.stringify([{ ...person, phone: 4 }]))).toThrow(
      '"phone"',
    )
  })

  it('rejects unknown keys and names them', () => {
    expect(() =>
      parsePeople(JSON.stringify([{ ...person, facebook: 'https://fb.example' }])),
    ).toThrow('person 0 has unknown keys: facebook')
  })

  it('rejects an entry that is not an object', () => {
    expect(() => parsePeople('[["marcm"]]')).toThrow('person 0 is not an object')
  })

  it('rejects an empty list', () => {
    expect(() => parsePeople('[]')).toThrow('non-empty')
  })
})

describe('readTeam', () => {
  it('reads the team from TEAM_MEMBERS', () => {
    expect(readTeam({ TEAM_MEMBERS: JSON.stringify([person]) })).toEqual([person])
  })

  it('stops with a clear error when TEAM_MEMBERS is not loaded', () => {
    expect(() => readTeam({})).toThrow('TEAM_MEMBERS is not set')
  })
})

describe('published signatures', () => {
  it.each(['ashleyt', 'marcm', 'mariem', 'nateb'])(
    '%s names McCor Labs in the title, the site icon and under the crest',
    (slug) => {
      const html = readFileSync(
        join(import.meta.dirname, '..', '..', 'public', 'sig', 'framed', `${slug}.html`),
        'utf8',
      )
      expect(html.match(/McCor Labs/g)).toHaveLength(3)
      expect(html).not.toContain('McCarthy Labs')
    },
  )
})
