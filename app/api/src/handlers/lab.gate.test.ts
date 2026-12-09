import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MAX_BODY_BYTES } from '../config'
import { recordedArgue, recordedRace } from '../lab/replay'
import { createLabHandler, type LabEvent } from './lab'

vi.hoisted(() => {
  process.env.TABLE_NAME = 'mccorlabs-lab'
  process.env.LAB_FLAG_PARAM = '/mccorlabs/labs/should-this-be-ai/enabled'
  process.env.GUARDRAIL_ID = 'g-1'
  process.env.GUARDRAIL_VERSION = '1'
})

const ddb = mockClient(DynamoDBDocumentClient)
const bedrock = mockClient(BedrockRuntimeClient)
const now = new Date('2026-10-09T23:59:59Z')

const raceBody = JSON.stringify({
  examples: [
    { input: 'Card charged twice', expected: 'billing' },
    { input: 'Cannot log in', expected: 'account' },
  ],
})
const argueBody = JSON.stringify({ stepSummary: 'Card charged twice', verdict: 'rules' })
const bodies = { race: raceBody, argue: argueBody }

function event(method: string, path: string, body: string): LabEvent {
  return {
    rawPath: path,
    body,
    isBase64Encoded: false,
    requestContext: { http: { method } },
  }
}

function setup(live = true) {
  return createLabHandler({
    bedrock: new BedrockRuntimeClient({ region: 'us-east-1' }),
    ddb: DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' })),
    isLive: () => Promise.resolve(live),
    table: 'mccorlabs-lab',
    guardrail: { id: 'g-1', version: '1' },
    now: () => now,
    clock: () => 0,
  })
}

let written: string[] = []

function logLines(): Record<string, unknown>[] {
  return written
    .map((chunk) => JSON.parse(chunk) as Record<string, unknown>)
    .filter((line) => line.event === 'lab_request')
}

function stdout(): string {
  return written.join('')
}

function body(result: { body: string }): unknown {
  return JSON.parse(result.body)
}

beforeEach(() => {
  ddb.reset()
  bedrock.reset()
  written = []
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    written.push(String(chunk))
    return true
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('lab handler gate', () => {
  it('rejects a non-POST with 405 method', async () => {
    const result = await setup()(event('GET', '/api/lab/race', raceBody))
    expect(result.statusCode).toBe(405)
    expect(body(result)).toEqual({ reason: 'method' })
    expect(logLines()).toEqual([
      { event: 'lab_request', route: 'race', outcome: 'method', ms: 0 },
    ])
  })

  it('returns 404 not_found for an unknown path', async () => {
    const result = await setup()(event('POST', '/api/lab/other', raceBody))
    expect(result.statusCode).toBe(404)
    expect(body(result)).toEqual({ reason: 'not_found' })
    expect(logLines()).toEqual([
      { event: 'lab_request', route: 'unknown', outcome: 'not_found', ms: 0 },
    ])
  })

  describe.each([
    ['race', recordedRace, 50],
    ['argue', recordedArgue, 100],
  ] as const)('%s', (kind, recorded, cap) => {
    const path = `/api/lab/${kind}`

    it('returns the recorded run when the flag is off, with no AWS call', async () => {
      const result = await setup(false)(event('POST', path, bodies[kind]))
      expect(result.statusCode).toBe(200)
      expect(body(result)).toEqual(recorded('off', null))
      expect(ddb.calls()).toHaveLength(0)
      expect(bedrock.calls()).toHaveLength(0)
      expect(logLines()).toEqual([
        { event: 'lab_request', route: kind, outcome: 'off', ms: 0 },
      ])
    })

    it.each([
      ['not JSON', '{'],
      ['over MAX_BODY_BYTES', ' '.repeat(MAX_BODY_BYTES) + bodies[kind]],
      [
        'one example or an unknown verdict',
        kind === 'race'
          ? JSON.stringify({ examples: [{ input: 'Card charged twice', expected: 'x' }] })
          : JSON.stringify({ stepSummary: 'Card charged twice', verdict: 'magic' }),
      ],
    ])('returns 400 validation for %s and takes no unit', async (_, raw) => {
      const result = await setup()(event('POST', path, raw))
      expect(result.statusCode).toBe(400)
      expect(body(result)).toEqual({ reason: 'validation' })
      expect(ddb.calls()).toHaveLength(0)
      expect(logLines()).toEqual([
        { event: 'lab_request', route: kind, outcome: 'invalid', ms: 0 },
      ])
    })

    it('returns the recorded run at the daily cap, with no Bedrock call', async () => {
      ddb
        .on(UpdateCommand)
        .rejects(new ConditionalCheckFailedException({ message: 'cap', $metadata: {} }))
      const result = await setup()(event('POST', path, bodies[kind]))
      expect(result.statusCode).toBe(200)
      expect(body(result)).toEqual(recorded('cap', 0))
      expect(bedrock.calls()).toHaveLength(0)
      expect(logLines()).toEqual([
        { event: 'lab_request', route: kind, outcome: 'cap', ms: 0 },
      ])
    })

    it('takes a unit from the daily counter for its route', async () => {
      ddb.on(UpdateCommand).resolves({ Attributes: { used: 1 } })
      await setup()(event('POST', path, bodies[kind]))
      const input = ddb.commandCalls(UpdateCommand)[0]?.args[0].input
      expect(input?.TableName).toBe('mccorlabs-lab')
      expect(input?.Key).toEqual({ pk: `lab-${kind}#2026-10-09` })
      expect(input?.ExpressionAttributeValues).toMatchObject({
        ':cap': cap,
        ':expiresAt': Math.floor(now.getTime() / 1000) + 7 * 86_400,
      })
    })

    it('returns 500 server when the counter fails', async () => {
      ddb.on(UpdateCommand).rejects(new Error('boom'))
      const result = await setup()(event('POST', path, bodies[kind]))
      expect(result.statusCode).toBe(500)
      expect(body(result)).toEqual({ reason: 'server' })
      expect(logLines()).toEqual([
        { event: 'lab_request', route: kind, outcome: 'error', error: 'Error', ms: 0 },
      ])
    })

    it('never logs the request text', async () => {
      ddb.on(UpdateCommand).resolves({ Attributes: { used: 1 } })
      await setup()(event('POST', path, bodies[kind]))
      await setup(false)(event('POST', path, bodies[kind]))
      expect(logLines()).toHaveLength(2)
      expect(stdout()).not.toContain('Card charged twice')
    })
  })

  it('measures ms with the injected clock', async () => {
    const ticks = [100, 142]
    const handler = createLabHandler({
      bedrock: new BedrockRuntimeClient({ region: 'us-east-1' }),
      ddb: DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' })),
      isLive: () => Promise.resolve(false),
      table: 'mccorlabs-lab',
      guardrail: { id: 'g-1', version: '1' },
      now: () => now,
      clock: () => ticks.shift() ?? 0,
    })
    await handler(event('POST', '/api/lab/race', raceBody))
    expect(logLines()[0]?.ms).toBe(42)
  })
})

describe('lab handler env', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each(['TABLE_NAME', 'LAB_FLAG_PARAM', 'GUARDRAIL_ID', 'GUARDRAIL_VERSION'])(
    'returns 500 server and logs one line when %s is empty',
    async (name) => {
      vi.resetModules()
      vi.stubEnv(name, '')
      const { handler } = await import('./lab')
      const result = await handler(event('POST', '/api/lab/race', raceBody))
      expect(result.statusCode).toBe(500)
      expect(body(result)).toEqual({ reason: 'server' })
      expect(logLines()).toEqual([
        {
          event: 'lab_request',
          route: 'race',
          outcome: 'error',
          error: 'Error',
          ms: expect.any(Number) as number,
        },
      ])
      expect(stdout()).not.toContain('Card charged twice')
    },
  )

  it('loads the module when env is missing', async () => {
    vi.resetModules()
    vi.stubEnv('TABLE_NAME', '')
    await expect(import('./lab')).resolves.toHaveProperty('handler')
  })
})
