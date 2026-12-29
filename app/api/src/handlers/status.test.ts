import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LambdaFunctionURLEvent } from '../lib/http'
import { createStatusHandler } from './status'

const ddb = mockClient(DynamoDBDocumentClient)
const handler = createStatusHandler({
  client: DynamoDBDocumentClient.from(new DynamoDBClient({})),
  table: 'mccorlabs-lab',
})

function event(method: string): LambdaFunctionURLEvent {
  return { isBase64Encoded: false, requestContext: { http: { method } } }
}

let info: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  ddb.reset()
  info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('status handler', () => {
  it('reports the store and when the digest last finished', async () => {
    ddb
      .on(GetCommand)
      .resolves({ Item: { pk: 'job#digest', finishedAt: '2026-12-28T14:00:03.000Z' } })
    const result = await handler(event('GET'))
    expect(result.statusCode).toBe(200)
    expect(result.headers['cache-control']).toBe('no-store')
    expect(JSON.parse(result.body)).toEqual({
      ok: true,
      stores: { dynamodb: 'ok' },
      jobs: { digest: '2026-12-28T14:00:03.000Z' },
    })
    expect(ddb.commandCalls(GetCommand)).toHaveLength(1)
    expect(ddb.commandCalls(GetCommand)[0]?.args[0].input).toEqual({
      TableName: 'mccorlabs-lab',
      Key: { pk: 'job#digest' },
    })
    expect(info).not.toHaveBeenCalled()
  })

  it.each([
    ['no record', {}],
    ['a record without a finish time', { Item: { pk: 'job#digest' } }],
    ['a finish time that is not text', { Item: { pk: 'job#digest', finishedAt: 5 } }],
  ])('reports a job with %s as never finished', async (_why, output) => {
    ddb.on(GetCommand).resolves(output)
    const result = await handler(event('GET'))
    expect(result.statusCode).toBe(200)
    expect(JSON.parse(result.body)).toEqual({
      ok: true,
      stores: { dynamodb: 'ok' },
      jobs: { digest: null },
    })
  })

  it('answers 503 and names the store when DynamoDB does not answer', async () => {
    const failure = new Error('down')
    failure.name = 'ServiceUnavailable'
    ddb.on(GetCommand).rejects(failure)
    const result = await handler(event('GET'))
    expect(result.statusCode).toBe(503)
    expect(JSON.parse(result.body)).toEqual({
      ok: false,
      stores: { dynamodb: 'error' },
      jobs: { digest: null },
    })
    expect(info).toHaveBeenCalledWith(
      JSON.stringify({ outcome: 'error', error: 'ServiceUnavailable' }),
    )
  })

  it('logs a thrown value that is not an Error as unknown', async () => {
    const broken = createStatusHandler({
      client: {
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        send: () => Promise.reject('down'),
      } as unknown as DynamoDBDocumentClient,
      table: 'mccorlabs-lab',
    })
    expect((await broken(event('GET'))).statusCode).toBe(503)
    expect(info).toHaveBeenCalledWith(
      JSON.stringify({ outcome: 'error', error: 'unknown' }),
    )
  })

  it.each(['POST', 'HEAD', 'DELETE'])('rejects %s with 405', async (method) => {
    const result = await handler(event(method))
    expect(result.statusCode).toBe(405)
    expect(JSON.parse(result.body)).toEqual({ reason: 'method' })
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0)
  })
})

describe('status entry point', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('refuses to start without TABLE_NAME', async () => {
    vi.stubEnv('TABLE_NAME', '')
    const { handler: entry } = await import('./status')
    expect(() => entry(event('GET'))).toThrow('TABLE_NAME is not set')
  })

  it('reads the table named by TABLE_NAME, with one client kept between calls', async () => {
    vi.stubEnv('TABLE_NAME', 'dev-lab')
    ddb.on(GetCommand).resolves({})
    const { handler: entry } = await import('./status')
    expect((await entry(event('GET'))).statusCode).toBe(200)
    vi.stubEnv('TABLE_NAME', '')
    expect((await entry(event('GET'))).statusCode).toBe(200)
    expect(
      ddb.commandCalls(GetCommand).map((call) => call.args[0].input.TableName),
    ).toEqual(['dev-lab', 'dev-lab'])
  })
})
