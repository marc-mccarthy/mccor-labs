import argueTraceJson from '@/content/lab/traces/argue-recorded.json'
import raceTraceJson from '@/content/lab/traces/race-recorded.json'
import { VERDICTS, type Verdict } from '@/content/lab/rubric'
import { parseArgueResult, parseRaceResult } from '@/lib/lab'

function loadTrace<R>(
  trace: { recordedAt: string; result: unknown },
  parse: (v: unknown) => R | null,
): { recordedAt: string; result: R } {
  const result = parse(trace.result)
  if (result === null) throw new Error('invalid_trace')
  return { recordedAt: trace.recordedAt, result }
}

function parseVerdict(raw: string): Verdict {
  const verdict = VERDICTS.find((known) => known === raw)
  if (verdict === undefined) throw new Error('invalid_trace')
  return verdict
}

export const recordedRaceTrace = loadTrace(raceTraceJson, parseRaceResult)

export const recordedArgueTrace = {
  ...loadTrace(argueTraceJson, parseArgueResult),
  request: {
    stepSummary: argueTraceJson.request.stepSummary,
    verdict: parseVerdict(argueTraceJson.request.verdict),
  },
}
