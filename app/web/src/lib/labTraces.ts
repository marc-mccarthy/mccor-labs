import argueTraceJson from '@/content/lab/traces/argue-recorded.json'
import raceTraceJson from '@/content/lab/traces/race-recorded.json'
import { parseArgueResult, parseRaceResult } from '@/lib/lab'

function loadTrace<R>(
  trace: { recordedAt: string; result: unknown },
  parse: (v: unknown) => R | null,
): { recordedAt: string; result: R } {
  const result = parse(trace.result)
  if (result === null) throw new Error('invalid_trace')
  return { recordedAt: trace.recordedAt, result }
}

export const recordedRaceTrace = loadTrace(raceTraceJson, parseRaceResult)

export const recordedArgueTrace = {
  ...loadTrace(argueTraceJson, parseArgueResult),
  request: { stepSummary: argueTraceJson.request.stepSummary },
}
