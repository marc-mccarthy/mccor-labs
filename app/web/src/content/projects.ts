import type { Project } from './types'

export const projects: readonly Project[] = [
  {
    slug: 'mndex',
    title: 'MNdex',
    kind: 'MCP Server',
    detail:
      'Minnesota public records for AI assistants, refreshed on a schedule and cited with source and date. Built for contractors, trades and businesses across Minnesota: ask who holds a license, which bids just opened or what permits a property has.',
    highlights: [
      'Open bids, contract awards and state payments',
      'Contractor and business licenses',
      'Building permits, parcels and inspections',
      'Public meetings, roads, schools and transit',
    ],
    link: 'https://mndex-mcp-server.mccorlabs.com',
    install: {
      command:
        'claude mcp add --scope user --transport http mndex https://mndex-mcp-server.mccorlabs.com/mcp',
      commandNote: 'Works without a key, on the free daily limit.',
      connector: 'https://mndex-mcp-server.mccorlabs.com/oauth/mcp',
      connectorNote:
        'In Claude on the web or desktop, add a custom connector with this address, then sign in with a free key from the MNdex site.',
    },
  },
  {
    slug: 'sleeper',
    title: 'Sleeper MCP Server',
    kind: 'MCP Server',
    detail:
      'Lineup, waiver and trade advice for Sleeper fantasy leagues in 13 sports, scored with each league’s own rules. Points match the app’s official scoring, and lineups are checked for the best possible pick. Unofficial: not affiliated with or endorsed by Sleeper.',
    highlights: [
      'Your best legal lineup for the week, with the swaps to make',
      'Waiver pickups ranked by how much they help your team',
      'Trades judged by both teams’ remaining weeks',
      'Read-only: it never asks for a login or changes your league',
    ],
    install: {
      command:
        'claude mcp add --scope user --transport http sleeper https://sleeper-mcp-server.mccorlabs.com/mcp',
      commandNote: 'No key or sign-in needed.',
      connector: 'https://sleeper-mcp-server.mccorlabs.com/mcp',
      connectorNote:
        'In Claude or ChatGPT, add a custom connector with this address. Cursor and VS Code take the same address in their MCP settings.',
    },
  },
  {
    slug: 'lit-and-found',
    title: 'Lit & Found',
    kind: 'Web App',
    detail:
      'A shared map of holiday light displays, starting in the Twin Cities. It shows what is lit tonight and plans a route past the best displays near you, so the night goes to looking, not searching.',
    highlights: [
      'A night map of displays, with photos and stars',
      'Check-ins from people on the spot: lit tonight, or dark',
      'Driving and walking routes built around your time',
      'Add your own display to the map',
    ],
    link: 'https://lit-and-found.mccorlabs.com',
  },
  {
    slug: 'medicare-crm',
    title: 'A Medicare Agency’s CRM, Run from Chat',
    kind: 'MCP Server',
    access: 'Private',
    detail:
      'More than 1,100 CRM actions, from contacts and policies to prescriptions and appointment forms, run by asking an AI assistant.',
    highlights: [
      'Every change is previewed first',
      'A person approves each one before it runs',
      'Each saved change is read back to confirm it',
    ],
  },
  {
    slug: 'co-parenting',
    title: 'A Family Co-parenting App, Run from Chat',
    kind: 'MCP Server',
    access: 'Private',
    detail:
      'Messages, calendars, parenting schedules, expenses and journals, reachable from an AI assistant through about 100 tools.',
    highlights: [
      'Each area stays off until the parent turns it on',
      'Every message or change waits for their go-ahead',
    ],
  },
  {
    slug: 'medicare-website',
    title: 'A Website for a Medicare Agency',
    kind: 'Website',
    access: 'Client Site',
    detail:
      'A fast, accessible site for a Minnesota Medicare agency, with articles, events and online booking built in.',
    highlights: [
      'The lead form stores each visitor’s consent word for word',
      'Every lead is saved before it is sent on',
    ],
  },
] as const
