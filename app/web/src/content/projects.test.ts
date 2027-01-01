import { describe, expect, it } from 'vitest'

import { projects } from './projects'

const PROD_HOST = /^(?!dev\.)[a-z0-9-]+\.mccorlabs\.com$/

describe('projects content', () => {
  it('lists what a visitor can use before what they cannot', () => {
    expect(projects.map((project) => project.slug)).toEqual([
      'mndex',
      'sleeper',
      'lit-and-found',
      'medicare-crm',
      'co-parenting',
      'medicare-website',
    ])
    expect(projects.map((project) => project.access)).toEqual([
      undefined,
      undefined,
      undefined,
      'Private',
      'Private',
      'Client Site',
    ])
  })

  it('sets every title in Chicago title case', () => {
    expect(projects.map((project) => project.title)).toEqual([
      'MNdex',
      'Sleeper MCP Server',
      'Lit & Found',
      'A Medicare Agency’s CRM, Run from Chat',
      'A Family Co-parenting App, Run from Chat',
      'A Website for a Medicare Agency',
    ])
  })

  it('links each public app to its own prod address', () => {
    expect(
      Object.fromEntries(
        projects
          .filter((project) => project.link)
          .map((project) => [project.slug, project.link]),
      ),
    ).toEqual({
      mndex: 'https://mndex-mcp-server.mccorlabs.com',
      'lit-and-found': 'https://lit-and-found.mccorlabs.com',
    })
  })

  it('gives every public MCP server an install command and a connector on one prod host', () => {
    const servers = projects.filter(
      (project) => project.kind === 'MCP Server' && !project.access,
    )
    expect(servers.map((project) => project.slug)).toEqual(['mndex', 'sleeper'])
    for (const { slug, install } of servers) {
      const [, name, address] =
        /^claude mcp add --scope user --transport http (\S+) (https:\/\/\S+\/mcp)$/.exec(
          install?.command ?? '',
        ) ?? []
      expect(name).toBe(slug)
      const command = new URL(address ?? '')
      const connector = new URL(install?.connector ?? '')
      expect(command.hostname).toMatch(PROD_HOST)
      expect(command.pathname).toBe('/mcp')
      expect(connector.protocol).toBe('https:')
      expect(connector.host).toBe(command.host)
      expect(connector.pathname).toMatch(/\/mcp$/)
    }
  })

  it('gives private and client work no address and never names it', () => {
    const closed = projects.filter((project) => project.access)
    expect(closed).toHaveLength(3)
    for (const project of closed) {
      expect(project.link).toBeUndefined()
      expect(project.install).toBeUndefined()
      expect(JSON.stringify(project)).not.toMatch(
        /medicarepro|ourfamilywizard|ofw|legacy benefits|mccorlabs|\b(Inc|LLC|Corp)\b/i,
      )
    }
  })

  it('claims no hourly refresh for MNdex, whose data loads weekly', () => {
    const mndex = projects.find((project) => project.slug === 'mndex')
    expect(mndex?.detail).toContain('refreshed on a schedule')
    expect(mndex?.detail).not.toMatch(/hour/i)
  })

  it('says the Sleeper server is unofficial', () => {
    const sleeper = projects.find((project) => project.slug === 'sleeper')
    expect(sleeper?.detail).toContain('not affiliated with or endorsed by Sleeper')
  })
})
