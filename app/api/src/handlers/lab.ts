import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { SSMClient } from '@aws-sdk/client-ssm'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'

import {
  BEDROCK_CLIENT,
  CAPS,
  LAB_DEADLINE_MS,
  MAX_BODY_BYTES,
  MODEL_LABEL,
  PRICES_AS_OF,
} from '../config'
import { argueModel } from '../lab/argue'
import { runCostUsd } from '../lab/cost'
import { checkText } from '../lab/guardrail'
import { createKillFlag } from '../lab/killFlag'
import { logEvent } from '../lab/logEvent'
import { raceModel } from '../lab/race'
import { recordedArgue, recordedRace } from '../lab/replay'
import { programAnswers, scoreAnswers } from '../lab/score'
import type {
  ArgueRequest,
  ArgueResult,
  LabResponse,
  LaneResult,
  RaceExample,
  RaceRequest,
  RaceResult,
  RecordedReason,
} from '../lab/types'
import { validateArgue, validateRace } from '../lab/validate'
import { takeUnit } from '../lib/counter'
import {
  json,
  parseJsonBody,
  type LambdaFunctionURLEvent,
  type LambdaFunctionURLResult,
} from '../lib/http'

export interface LabDeps {
  bedrock: BedrockRuntimeClient
  ddb: DynamoDBDocumentClient
  isLive: (abortSignal?: AbortSignal) => Promise<boolean>
  table: string
  guardrail: { id: string; version: string }
  now: () => Date
  clock: () => number
}

export interface LabEvent extends LambdaFunctionURLEvent {
  rawPath: string
}

type Kind = 'race' | 'argue'

interface Reply {
  outcome: string
  status: number
  body: unknown
  log?: Record<string, string | number>
}

interface Usage {
  inputTokens: number
  outputTokens: number
  guardrailUnits: number
}

type Recorded = (reason: RecordedReason, runsLeft: number | null) => LabResponse<unknown>

interface Lane<Q> {
  cap: number
  validate: (body: unknown) => Q | null
  recorded: Recorded
  run: (req: Q, runsLeft: number, signal: AbortSignal) => Promise<Reply>
}

const ROUTES: Record<string, Kind> = {
  '/api/lab/race': 'race',
  '/api/lab/argue': 'argue',
}

function route(event: LabEvent): Kind | null {
  return ROUTES[event.rawPath] ?? null
}

function reply(outcome: string, status: number, body: unknown): Reply {
  return { outcome, status, body }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown'
}

function serverError(error: unknown): Reply {
  return {
    ...reply('error', 500, { reason: 'server' }),
    log: { error: errorName(error) },
  }
}

const BUSY_ERRORS = new Set([
  'ThrottlingException',
  'AbortError',
  'TimeoutError',
  'ServiceUnavailableException',
  'ModelNotReadyException',
])

function busy(name: string): Reply {
  return { ...reply('busy', 503, { reason: 'busy' }), log: { error: name } }
}

function gateError(error: unknown): Reply {
  const name = errorName(error)
  return name === 'AbortError' ? busy(name) : serverError(error)
}

function mapError(error: unknown, recorded: Recorded): Reply {
  const name = errorName(error)
  if (name === 'AccessDeniedException') return reply('brake', 200, recorded('off', null))
  if (BUSY_ERRORS.has(name)) return busy(name)
  return serverError(error)
}

function blocked(stage: 'input' | 'output', runsLeft: number): Reply {
  return {
    ...reply('blocked', 200, { mode: 'blocked', stage, runsLeft }),
    log: { stage },
  }
}

function live(result: RaceResult | ArgueResult, runsLeft: number, usage: Usage): Reply {
  return { ...reply('live', 200, { mode: 'live', result, runsLeft }), log: { ...usage } }
}

function raceInputText(examples: RaceExample[]): string {
  return examples.flatMap((example) => [example.input, example.expected]).join('\n')
}

function raceOutputText(answers: string[]): string {
  return answers.map((answer) => (answer === '' ? '-' : answer)).join('\n')
}

function respond(kind: Kind | null, ms: number, result: Reply): LambdaFunctionURLResult {
  logEvent({
    event: 'lab_request',
    route: kind ?? 'unknown',
    outcome: result.outcome,
    ...result.log,
    ms,
  })
  return json(result.status, result.body)
}

export function createLabHandler(deps: LabDeps) {
  function check(source: 'INPUT' | 'OUTPUT', text: string, signal: AbortSignal) {
    return checkText(deps.bedrock, { ...deps.guardrail, source, text }, signal)
  }

  function runProgram(examples: RaceExample[], expected: string[]): LaneResult {
    const started = deps.clock()
    const answers = programAnswers(examples)
    const ms = deps.clock() - started
    return { answers, ...scoreAnswers(answers, expected), ms, costUsd: 0 }
  }

  async function runRace(
    req: RaceRequest,
    runsLeft: number,
    signal: AbortSignal,
  ): Promise<Reply> {
    const started = deps.clock()
    const expected = req.examples.map((example) => example.expected)
    const input = await check('INPUT', raceInputText(req.examples), signal)
    if (input.blocked) return blocked('input', runsLeft)
    const run = await raceModel(deps.bedrock, req.examples, deps.clock, signal)
    const program = runProgram(req.examples, expected)
    const output = await check('OUTPUT', raceOutputText(run.answers), signal)
    if (output.blocked) return blocked('output', runsLeft)
    const usage = {
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      guardrailUnits: input.units + output.units,
    }
    const costUsd = runCostUsd({ ...usage, ms: deps.clock() - started })
    const model = {
      answers: run.answers,
      ...scoreAnswers(run.answers, expected),
      ms: run.ms,
      costUsd,
      ...usage,
    }
    const result: RaceResult = {
      kind: 'race',
      modelLabel: MODEL_LABEL,
      pricesAsOf: PRICES_AS_OF,
      model,
      program,
    }
    return live(result, runsLeft, usage)
  }

  async function runArgue(
    req: ArgueRequest,
    runsLeft: number,
    signal: AbortSignal,
  ): Promise<Reply> {
    const started = deps.clock()
    const input = await check('INPUT', req.stepSummary, signal)
    if (input.blocked) return blocked('input', runsLeft)
    const run = await argueModel(deps.bedrock, req, deps.clock, signal)
    const output = await check('OUTPUT', run.text, signal)
    if (output.blocked) return blocked('output', runsLeft)
    const usage = {
      inputTokens: run.inputTokens,
      outputTokens: run.outputTokens,
      guardrailUnits: input.units + output.units,
    }
    const result: ArgueResult = {
      kind: 'argue',
      modelLabel: MODEL_LABEL,
      pricesAsOf: PRICES_AS_OF,
      text: run.text,
      ms: run.ms,
      ...usage,
      costUsd: runCostUsd({ ...usage, ms: deps.clock() - started }),
    }
    return live(result, runsLeft, usage)
  }

  const race: Lane<RaceRequest> = {
    cap: CAPS.raceDaily,
    validate: validateRace,
    recorded: recordedRace,
    run: runRace,
  }
  const argue: Lane<ArgueRequest> = {
    cap: CAPS.argueDaily,
    validate: validateArgue,
    recorded: recordedArgue,
    run: runArgue,
  }

  function takeDailyUnit(kind: Kind, cap: number, signal: AbortSignal) {
    const now = deps.now()
    return takeUnit(
      {
        client: deps.ddb,
        table: deps.table,
        key: `lab-${kind}#${now.toISOString().slice(0, 10)}`,
        cap,
        ttlDays: CAPS.counterTtlDays,
        now,
      },
      signal,
    )
  }

  async function withDeadline(work: (signal: AbortSignal) => Promise<Reply>) {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort()
    }, LAB_DEADLINE_MS)
    try {
      return await work(controller.signal)
    } finally {
      clearTimeout(timer)
    }
  }

  async function gate<Q>(
    kind: Kind,
    lane: Lane<Q>,
    event: LabEvent,
    signal: AbortSignal,
  ): Promise<Reply> {
    if (!(await deps.isLive(signal))) return reply('off', 200, lane.recorded('off', null))
    const req = lane.validate(parseJsonBody<unknown>(event, MAX_BODY_BYTES))
    if (req === null) return reply('invalid', 400, { reason: 'validation' })
    const unit = await takeDailyUnit(kind, lane.cap, signal)
    if (!unit.ok) return reply('cap', 200, lane.recorded('cap', 0))
    try {
      return await lane.run(req, unit.remaining, signal)
    } catch (error) {
      return mapError(error, lane.recorded)
    }
  }

  async function handle(kind: Kind | null, event: LabEvent): Promise<Reply> {
    if (event.requestContext.http.method !== 'POST')
      return reply('method', 405, { reason: 'method' })
    if (kind === null) return reply('not_found', 404, { reason: 'not_found' })
    try {
      return await withDeadline((signal) =>
        kind === 'race'
          ? gate(kind, race, event, signal)
          : gate(kind, argue, event, signal),
      )
    } catch (error) {
      return gateError(error)
    }
  }

  return async (event: LabEvent): Promise<LambdaFunctionURLResult> => {
    const started = deps.clock()
    const kind = route(event)
    const result = await handle(kind, event)
    return respond(kind, deps.clock() - started, result)
  }
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') throw new Error(`missing env ${name}`)
  return value
}

function defaultDeps(): LabDeps {
  const table = requireEnv('TABLE_NAME')
  const flagParam = requireEnv('LAB_FLAG_PARAM')
  const guardrail = {
    id: requireEnv('GUARDRAIL_ID'),
    version: requireEnv('GUARDRAIL_VERSION'),
  }
  return {
    bedrock: new BedrockRuntimeClient({
      region: 'us-east-1',
      maxAttempts: BEDROCK_CLIENT.maxAttempts,
      requestHandler: { requestTimeout: BEDROCK_CLIENT.requestTimeoutMs },
    }),
    ddb: DynamoDBDocumentClient.from(new DynamoDBClient({})),
    isLive: createKillFlag({ client: new SSMClient({}), name: flagParam, now: Date.now }),
    table,
    guardrail,
    now: () => new Date(),
    clock: Date.now,
  }
}

let built: ReturnType<typeof createLabHandler> | undefined

export async function handler(event: LabEvent): Promise<LambdaFunctionURLResult> {
  const started = Date.now()
  try {
    built ??= createLabHandler(defaultDeps())
  } catch (error) {
    return respond(route(event), Date.now() - started, serverError(error))
  }
  return built(event)
}
