import { describe, expect, it } from 'vitest'
import argueTraceJson from '@/content/lab/traces/argue-recorded.json'
import raceTraceJson from '@/content/lab/traces/race-recorded.json'
import { parseArgueResult, parseRaceResult } from './lab'
import { recordedArgueTrace, recordedRaceTrace } from './labTraces'

describe('recorded traces', () => {
  it('parses the committed race trace', () => {
    expect(parseRaceResult(raceTraceJson.result)).not.toBeNull()
    expect(recordedRaceTrace).toEqual({
      recordedAt: raceTraceJson.recordedAt,
      result: parseRaceResult(raceTraceJson.result),
    })
  })

  it('parses the committed argue trace with its step summary', () => {
    expect(parseArgueResult(argueTraceJson.result)).not.toBeNull()
    expect(recordedArgueTrace).toEqual({
      recordedAt: argueTraceJson.recordedAt,
      result: parseArgueResult(argueTraceJson.result),
      request: { stepSummary: argueTraceJson.request.stepSummary },
    })
  })
})
