import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { SSMClient } from '@aws-sdk/client-ssm'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'

import { BEDROCK_CLIENT, CAPS, MAX_BODY_BYTES } from '../config'
import { createKillFlag } from '../lab/killFlag'
import { logEvent } from '../lab/logEvent'
import { recordedArgue, recordedRace } from '../lab/replay'
import type { ArgueRequest, LabResponse, RaceRequest, RecordedReason } from '../lab/types'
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
  isLive: () => Promise<boolean>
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

interface Lane<Q> {
  cap: number
  validate: (body: unknown) => Q | null
  recorded: (reason: RecordedReason, runsLeft: number | null) => LabResponse<unknown>
  run: (req: Q, runsLeft: number) => Promise<Reply>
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

function notImplemented(): Promise<Reply> {
  return Promise.resolve(reply('not_implemented', 501, { reason: 'not_implemented' }))
}

export function createLabHandler(deps: LabDeps) {
  const race: Lane<RaceRequest> = {
    cap: CAPS.raceDaily,
    validate: validateRace,
    recorded: recordedRace,
    run: notImplemented,
  }
  const argue: Lane<ArgueRequest> = {
    cap: CAPS.argueDaily,
    validate: validateArgue,
    recorded: recordedArgue,
    run: notImplemented,
  }

  function takeDailyUnit(kind: Kind, cap: number) {
    const now = deps.now()
    return takeUnit({
      client: deps.ddb,
      table: deps.table,
      key: `lab-${kind}#${now.toISOString().slice(0, 10)}`,
      cap,
      ttlDays: CAPS.counterTtlDays,
      now,
    })
  }

  async function gate<Q>(kind: Kind, lane: Lane<Q>, event: LabEvent): Promise<Reply> {
    if (!(await deps.isLive())) return reply('off', 200, lane.recorded('off', null))
    const req = lane.validate(parseJsonBody<unknown>(event, MAX_BODY_BYTES))
    if (req === null) return reply('invalid', 400, { reason: 'validation' })
    const unit = await takeDailyUnit(kind, lane.cap)
    if (!unit.ok) return reply('cap', 200, lane.recorded('cap', 0))
    return lane.run(req, unit.remaining)
  }

  async function handle(kind: Kind | null, event: LabEvent): Promise<Reply> {
    if (event.requestContext.http.method !== 'POST')
      return reply('method', 405, { reason: 'method' })
    if (kind === null) return reply('not_found', 404, { reason: 'not_found' })
    try {
      return kind === 'race'
        ? await gate(kind, race, event)
        : await gate(kind, argue, event)
    } catch (error) {
      return {
        ...reply('error', 500, { reason: 'server' }),
        log: { error: errorName(error) },
      }
    }
  }

  function respond(kind: Kind | null, started: number, result: Reply) {
    logEvent({
      event: 'lab_request',
      route: kind ?? 'unknown',
      outcome: result.outcome,
      ...result.log,
      ms: deps.clock() - started,
    })
    return json(result.status, result.body)
  }

  return async (event: LabEvent): Promise<LambdaFunctionURLResult> => {
    const started = deps.clock()
    const kind = route(event)
    return respond(kind, started, await handle(kind, event))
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

export const handler = createLabHandler(defaultDeps())
