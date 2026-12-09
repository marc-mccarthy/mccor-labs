import { describe, expect, it, vi } from 'vitest'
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
      request: {
        stepSummary: argueTraceJson.request.stepSummary,
        verdict: argueTraceJson.request.verdict,
      },
    })
  })

  it('rejects an argue trace whose verdict is not a known verdict', async () => {
    vi.resetModules()
    vi.doMock('@/content/lab/traces/argue-recorded.json', () => ({
      default: {
        ...argueTraceJson,
        request: { ...argueTraceJson.request, verdict: 'magic' },
      },
    }))
    await expect(import('./labTraces')).rejects.toThrow('invalid_trace')
    vi.doUnmock('@/content/lab/traces/argue-recorded.json')
  })
})
