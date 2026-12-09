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
      'Lineup, waiver and trade advice for fantasy leagues in 13 sports, scored with each league’s own rules. Points match the app’s official scoring, lineups are checked for the best possible pick, and it works in Claude, ChatGPT and Cursor.',
  },
  {
    title: 'A Medicare agency’s CRM, run from chat',
    detail:
      'More than 1,100 CRM actions, from contacts and policies to prescriptions and appointment forms, run by asking an AI assistant. Every change is previewed, approved by a person and read back to confirm it saved.',
  },
  {
    title: 'A family co-parenting app',
    detail:
      'Messages, calendars, parenting schedules, expenses and journals, reachable from an AI assistant through about 100 tools. Each area stays off until the parent turns it on, and every message or change waits for their go-ahead.',
  },
  {
    title: 'A website for a Medicare agency',
    detail:
      'A fast, accessible site for a Minnesota Medicare agency, with articles, events and online booking built in. Its lead form stores each visitor’s consent word for word, and every lead is saved before it is sent on.',
  },
  {
    title: 'Twinkle Cities',
    detail:
      'A web and phone app for families who want to see the season’s best holiday lights. It finds the brightest displays near you and plans a route to see them all, so the night goes to looking, not searching.',
    building: true,
  },
] as const
