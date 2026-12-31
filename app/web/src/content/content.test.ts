import { describe, expect, it } from 'vitest'
import { site } from './site'
import { footerNav, nav } from './nav'
import { ui } from './ui'
import { services } from './services'
import { team } from './team'
import { proof } from './proof'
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

  it('does not advertise /work in either nav', () => {
    expect([...nav, ...footerNav].map((n) => n.href)).not.toContain('/work/')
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

describe('proof content', () => {
  it('carries five delivered projects and one in progress, listed last', () => {
    expect(proof.filter((point) => !point.building)).toHaveLength(5)
    expect(proof.at(-1)?.building).toBe(true)
  })

  it('names no client in a proof point', () => {
    for (const point of proof) {
      expect(`${point.title} ${point.detail}`).not.toMatch(/\b(Inc|LLC|Corp)\b/)
    }
  })

  it('claims no hourly refresh for MNdex, whose data loads weekly', () => {
    const mndex = proof.find((point) => point.title === 'MNdex')
    expect(mndex?.detail).toContain('refreshed on a schedule')
    expect(mndex?.detail).not.toMatch(/hour/i)
  })

  it('makes no sports franchise or HIPAA claim anywhere in the delivered work', () => {
    const copy = [
      ...proof.flatMap((point) => [point.title, point.detail]),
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
