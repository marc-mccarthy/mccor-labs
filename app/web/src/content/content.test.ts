import { describe, expect, it } from 'vitest'
import { site } from './site'
import { footerNav, nav } from './nav'
import { ui } from './ui'
import { services } from './services'
import { team } from './team'
import { projects } from './projects'
import { process } from './process'
import { roles } from './careers'

describe('site content', () => {
  it('has a name and tagline', () => {
    expect(site.name).toBe('McCarthy Labs')
    expect(site.tagline).toContain('websites, applications and AI features')
  })

  it('has a lede distinct from the tagline', () => {
    expect(site.lede.length).toBeGreaterThan(0)
    expect(site.lede).not.toBe(site.tagline)
  })

  it('has a contact mailbox on the firm domain', () => {
    expect(site.contactEmail).toMatch(/@mccorlabs\.com$/)
  })

  it('offers budget options for the contact form', () => {
    expect(site.budgetOptions.length).toBeGreaterThanOrEqual(3)
    expect(new Set(site.budgetOptions).size).toBe(site.budgetOptions.length)
  })
})

describe('navigation', () => {
  it('links only to internal routes with trailing slashes', () => {
    for (const item of [...nav, ...footerNav]) {
      expect(item.href, `${item.label} must be a rooted path`).toMatch(/^\/$|^\/.+\/$/)
      expect(item.label.length).toBeGreaterThan(0)
    }
  })

  it('has no duplicate destinations in the main nav', () => {
    const hrefs = nav.map((n) => n.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  it('lists Projects right after Services', () => {
    expect(nav.slice(0, 2)).toEqual([
      { label: 'Services', href: '/services/' },
      { label: 'Projects', href: '/projects/' },
    ])
  })
})

describe('ui strings', () => {
  it('provides every accessible name a component needs', () => {
    for (const key of ['skipToContent', 'openMenu', 'closeMenu', 'bookCall'] as const) {
      expect(ui[key], `ui.${key} is missing`).toBeTruthy()
    }
  })
})

describe('services content', () => {
  it('offers five services in the order the spec fixes', () => {
    expect(services.map((s) => s.slug)).toEqual([
      'websites',
      'applications',
      'ai-engineering',
      'consulting',
      'teaching',
    ])
  })

  it('gives every service a one-line outcome', () => {
    for (const service of services) {
      expect(service.outcome.length, `${service.slug} outcome is empty`).toBeGreaterThan(
        0,
      )
      expect(service.outcome.length, `${service.slug} outcome is too long`).toBeLessThan(
        120,
      )
    }
  })

  it('gives ai-engineering five capabilities', () => {
    const aiEngineering = services.find((s) => s.slug === 'ai-engineering')
    expect(aiEngineering?.capabilities?.map((c) => c.slug)).toEqual([
      'ai-integration',
      'workflow-automation',
      'retrieval-pipelines',
      'mcp-servers',
      'evaluation',
    ])
  })

  it('makes no accuracy guarantee in the service descriptions', () => {
    const prose = services.map((s) => s.detail).join(' ')
    expect(prose).not.toMatch(/hallucination-free|100% accurate|guaranteed/i)
  })
})

describe('team content', () => {
  it('lists four people with firm mailboxes', () => {
    expect(team).toHaveLength(4)
    for (const member of team) {
      expect(member.email).toMatch(/@mccorlabs\.com$/)
    }
  })
})

describe('delivered work claims', () => {
  it('calls the holiday lights app by its current name in the founder bio', () => {
    const bio = team.find((member) => member.name === 'Marc M.')?.bio
    expect(bio).toContain('He also built Lit & Found, an app that helps families')
    expect(bio).not.toMatch(/glowsota/i)
  })

  it('makes no sports franchise or HIPAA claim anywhere in the delivered work', () => {
    const copy = [
      ...projects.flatMap((project) => [
        project.title,
        project.detail,
        ...project.highlights,
      ]),
      ...services.map((service) => service.detail),
      ...team.map((member) => member.bio),
    ].join(' ')
    expect(copy).not.toMatch(/franchise|HIPAA/i)
  })
})

describe('process content', () => {
  it('numbers the process stages consecutively from one', () => {
    expect(process.map((stage) => stage.index)).toEqual(process.map((_, i) => i + 1))
  })
})

describe('careers content', () => {
  it('lists five roles', () => {
    expect(roles).toHaveLength(5)
  })

  it('prefixes every apply subject exactly', () => {
    for (const role of roles) {
      expect(role.applySubject).toMatch(/^Application: /)
    }
  })
})
