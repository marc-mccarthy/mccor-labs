import { describe, expect, it } from 'vitest'

import argueJson from '../../../web/src/content/lab/traces/argue-recorded.json'
import raceJson from '../../../web/src/content/lab/traces/race-recorded.json'
import { parseArgueTrace, parseRaceTrace, recordedArgue, recordedRace } from './replay'

describe('parseRaceTrace', () => {
  it('parses the committed race trace', () => {
    const trace = parseRaceTrace(raceJson)
    expect(trace.result.kind).toBe('race')
    expect(trace.result.model.total).toBe(trace.request.examples.length)
  })

  it.each([
    ['a different schema', { ...raceJson, schema: 2 }],
    ['a missing result', { ...raceJson, result: undefined }],
    [
      'a string model cost',
      {
        ...raceJson,
        result: {
          ...raceJson.result,
          model: { ...raceJson.result.model, costUsd: '0.001' },
        },
      },
    ],
  ])('throws invalid_trace for %s', (_, value) => {
    expect(() => parseRaceTrace(value)).toThrow('invalid_trace')
  })
})

describe('parseArgueTrace', () => {
  it('parses the committed argue trace', () => {
    const trace = parseArgueTrace(argueJson)
    expect(trace.result.text).not.toBe('')
  })

  it('throws invalid_trace for a race trace', () => {
    expect(() => parseArgueTrace(raceJson)).toThrow('invalid_trace')
  })
})

describe('recordedRace', () => {
  it('wraps the race trace as a recorded response', () => {
    expect(recordedRace('cap', 0)).toEqual({
      mode: 'recorded',
      reason: 'cap',
      recordedAt: raceJson.recordedAt,
      result: raceJson.result,
      runsLeft: 0,
    })
  })

  it('keeps runsLeft null when the lab is off', () => {
    expect(recordedRace('off', null).runsLeft).toBeNull()
  })
})

describe('recordedArgue', () => {
  it('wraps the argue trace as a recorded response', () => {
    expect(recordedArgue('off', null)).toEqual({
      mode: 'recorded',
      reason: 'off',
      recordedAt: argueJson.recordedAt,
      result: argueJson.result,
      runsLeft: null,
    })
  })
})
