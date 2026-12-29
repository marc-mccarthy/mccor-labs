import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb'
import {
  json,
  type LambdaFunctionURLEvent,
  type LambdaFunctionURLResult,
} from '../lib/http'
import { JOB_KEYS, type JobName } from '../lib/jobs'

interface StatusDeps {
  client: DynamoDBDocumentClient
  table: string
}

type Jobs = Record<JobName, string | null>

const JOB_ENTRIES = Object.entries(JOB_KEYS) as [JobName, string][]

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown'
}

async function readJobs(deps: StatusDeps): Promise<Jobs> {
  const jobs = {} as Jobs
  for (const [name, key] of JOB_ENTRIES) {
    const { Item } = await deps.client.send(
      new GetCommand({ TableName: deps.table, Key: { pk: key } }),
    )
    jobs[name] = typeof Item?.finishedAt === 'string' ? Item.finishedAt : null
  }
  return jobs
}

function unknownJobs(): Jobs {
  return Object.fromEntries(JOB_ENTRIES.map(([name]) => [name, null])) as Jobs
}

export function createStatusHandler(deps: StatusDeps) {
  return async (event: LambdaFunctionURLEvent): Promise<LambdaFunctionURLResult> => {
    if (event.requestContext.http.method !== 'GET') return json(405, { reason: 'method' })
    try {
      const jobs = await readJobs(deps)
      return json(200, { ok: true, stores: { dynamodb: 'ok' }, jobs })
    } catch (error) {
      console.info(JSON.stringify({ outcome: 'error', error: errorName(error) }))
      return json(503, { ok: false, stores: { dynamodb: 'error' }, jobs: unknownJobs() })
    }
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

let live: ReturnType<typeof createStatusHandler> | undefined

export function handler(event: LambdaFunctionURLEvent): Promise<LambdaFunctionURLResult> {
  live ??= createStatusHandler({
    client: DynamoDBDocumentClient.from(new DynamoDBClient({})),
    table: requiredEnv('TABLE_NAME'),
  })
  return live(event)
}
