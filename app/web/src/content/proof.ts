import type { ProofPoint } from './types'

export const proof: readonly ProofPoint[] = [
  {
    title: 'MNdex',
    detail:
      'Minnesota public records for AI assistants: bids, licenses, permits, meetings, roads and transit, refreshed every hour and cited with source and date. Built for contractors, trades and businesses across Minnesota.',
  },
  {
    title: 'Fantasy sports decisions',
    detail:
      'An MCP server that gives AI assistants lineup, waiver and trade advice for fantasy leagues, scored with each league’s own rules across every sport the app covers.',
  },
  {
    title: 'A Medicare agency’s CRM, run from chat',
    detail:
      'The agency’s team looks up and updates client records by asking an AI assistant. A person approves every change before it is written.',
  },
  {
    title: 'A family co-parenting app',
    detail:
      'An MCP server that connects an AI assistant to a co-parenting app on web and phone, covering messages, calendars and expenses. Every area stays off until the parent turns it on.',
  },
  {
    title: 'A website for a Medicare agency',
    detail:
      'A fast, accessible site with a lead form that records each visitor’s consent exactly as it was shown.',
  },
  {
    title: 'Twinkle Cities',
    detail:
      'A web and phone app that helps families find the best holiday lights near them, with routes to see them all.',
    building: true,
  },
] as const
