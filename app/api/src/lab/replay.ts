import argueJson from '../../../web/src/content/lab/traces/argue-recorded.json'
import raceJson from '../../../web/src/content/lab/traces/race-recorded.json'
import { VERDICT_IDS } from '../config'
import type {
  ArgueResult,
  ArgueTrace,
  LabResponse,
  LaneResult,
  ModelLaneResult,
  RaceResult,
  RaceTrace,
  RecordedReason,
} from './types'

type Fields = Record<string, unknown>

function isRecord(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function hasNumbers(value: Fields, keys: readonly string[]): boolean {
  return keys.every((key) => isNumber(value[key]))
}

function hasStrings(value: Fields, keys: readonly string[]): boolean {
  return keys.every((key) => isString(value[key]))
}

function isLane(value: unknown): value is LaneResult {
  return (
    isRecord(value) &&
    Array.isArray(value.answers) &&
    value.answers.every(isString) &&
    hasNumbers(value, ['correct', 'total', 'ms', 'costUsd'])
  )
}

function isModelLane(value: unknown): value is ModelLaneResult {
  return (
    isLane(value) &&
    hasNumbers(value as unknown as Fields, [
      'inputTokens',
      'outputTokens',
      'guardrailUnits',
    ])
  )
}

function isRaceResult(value: unknown): value is RaceResult {
  return (
    isRecord(value) &&
    value.kind === 'race' &&
    hasStrings(value, ['modelLabel', 'pricesAsOf']) &&
    isModelLane(value.model) &&
    isLane(value.program)
  )
}

function isArgueResult(value: unknown): value is ArgueResult {
  return (
    isRecord(value) &&
    value.kind === 'argue' &&
    hasStrings(value, ['modelLabel', 'pricesAsOf', 'text']) &&
    value.text !== '' &&
    hasNumbers(value, ['ms', 'inputTokens', 'outputTokens', 'guardrailUnits', 'costUsd'])
  )
}

function isExample(value: unknown): boolean {
  return isRecord(value) && hasStrings(value, ['input', 'expected'])
}

function isRaceRequest(value: unknown): boolean {
  return (
    isRecord(value) && Array.isArray(value.examples) && value.examples.every(isExample)
  )
}

function isArgueRequest(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.stepSummary) &&
    (VERDICT_IDS as readonly unknown[]).includes(value.verdict)
  )
}

function isTraceHead(value: unknown, kind: 'race' | 'argue'): value is Fields {
  return (
    isRecord(value) &&
    value.schema === 1 &&
    value.kind === kind &&
    hasStrings(value, ['recordedAt', 'modelId']) &&
    isRecord(value.prompt) &&
    hasStrings(value.prompt, ['system', 'user'])
  )
}

export function parseRaceTrace(value: unknown): RaceTrace {
  if (
    !isTraceHead(value, 'race') ||
    !isString((value.prompt as Fields).toolName) ||
    !isRaceRequest(value.request) ||
    !isRaceResult(value.result)
  )
    throw new Error('invalid_trace')
  return value as unknown as RaceTrace
}

export function parseArgueTrace(value: unknown): ArgueTrace {
  if (
    !isTraceHead(value, 'argue') ||
    !isArgueRequest(value.request) ||
    !isArgueResult(value.result)
  )
    throw new Error('invalid_trace')
  return value as unknown as ArgueTrace
}

const RACE_TRACE = parseRaceTrace(raceJson)
const ARGUE_TRACE = parseArgueTrace(argueJson)

function recorded<R>(
  trace: { recordedAt: string; result: R },
  reason: RecordedReason,
  runsLeft: number | null,
): LabResponse<R> {
  return {
    mode: 'recorded',
    reason,
    recordedAt: trace.recordedAt,
    result: trace.result,
    runsLeft,
  }
}

export function recordedRace(
  reason: RecordedReason,
  runsLeft: number | null,
): LabResponse<RaceResult> {
  return recorded(RACE_TRACE, reason, runsLeft)
}

export function recordedArgue(
  reason: RecordedReason,
  runsLeft: number | null,
): LabResponse<ArgueResult> {
  return recorded(ARGUE_TRACE, reason, runsLeft)
}
