import {
  AccessDeniedException,
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  ConverseCommand,
  InternalServerException,
  ModelNotReadyException,
  ServiceUnavailableException,
  ThrottlingException,
} from '@aws-sdk/client-bedrock-runtime'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LAB_DEADLINE_MS, MODEL_LABEL, PRICES_AS_OF } from '../config'
import { runCostUsd } from '../lab/cost'
import { createKillFlag } from '../lab/killFlag'
import { recordedRace } from '../lab/replay'
import { programAnswers, scoreAnswers } from '../lab/score'
import { createLabHandler, type LabDeps, type LabEvent } from './lab'

vi.hoisted(() => {
  process.env.TABLE_NAME = 'mccorlabs-lab'
  process.env.LAB_FLAG_PARAM = '/mccorlabs/labs/should-this-be-ai/enabled'
  process.env.GUARDRAIL_ID = 'g-1'
  process.env.GUARDRAIL_VERSION = '1'
})

const ddb = mockClient(DynamoDBDocumentClient)
const bedrock = mockClient(BedrockRuntimeClient)
const ssm = mockClient(SSMClient)

const examples = [
  { input: 'Card charged twice', expected: 'billing' },
  { input: 'Cannot log in to my account', expected: 'account' },
  { input: 'Refund the card charge', expected: 'billing' },
]
const expected = examples.map((example) => example.expected)
const raceBody = JSON.stringify({ examples })
const argueBody = JSON.stringify({
  stepSummary: 'Sort support emails by topic',
  verdict: 'rules',
})
const argueText = 'A trained model would adapt to new topics.'

function event(path: string, body: string): LabEvent {
  return {
    rawPath: path,
    body,
    isBase64Encoded: false,
    requestContext: { http: { method: 'POST' } },
  }
}

function setup(isLive: LabDeps['isLive'] = () => Promise.resolve(true)) {
  let tick = 0
  return createLabHandler({
    bedrock: new BedrockRuntimeClient({ region: 'us-east-1' }),
    ddb: DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-1' })),
    isLive,
    table: 'mccorlabs-lab',
    guardrail: { id: 'g-1', version: '7' },
    now: () => new Date('2026-10-09T12:00:00Z'),
    clock: () => (tick += 10),
  })
}

function guardrail(source: 'INPUT' | 'OUTPUT', units: number, blocked = false) {
  bedrock.on(ApplyGuardrailCommand, { source }).resolves({
    action: blocked ? 'GUARDRAIL_INTERVENED' : 'NONE',
    outputs: blocked ? [{ text: 'Sorry, blocked.' }] : [],
    usage: { contentPolicyUnits: units },
  } as never)
}

function toolReply(answers: string[]) {
  return {
    output: {
      message: {
        role: 'assistant',
        content: [
          {
            toolUse: {
              toolUseId: 't-1',
              name: 'submit_answers',
              input: { answers: answers.map((answer, i) => ({ index: i + 1, answer })) },
            },
          },
        ],
      },
    },
    stopReason: 'tool_use',
    usage: { inputTokens: 400, outputTokens: 60 },
  } as never
}

function textReply(text: string) {
  return {
    output: { message: { role: 'assistant', content: [{ text }] } },
    usage: { inputTokens: 130, outputTokens: 70 },
  } as never
}

let written: string[] = []

function logLines(): Record<string, unknown>[] {
  return written
    .map((chunk) => JSON.parse(chunk) as Record<string, unknown>)
    .filter((line) => line.event === 'lab_request')
}

function body(result: { body: string }): Record<string, unknown> {
  return JSON.parse(result.body) as Record<string, unknown>
}

function guardrailInputs() {
  return bedrock.commandCalls(ApplyGuardrailCommand).map((call) => call.args[0].input)
}

interface Recorder {
  calls: () => { args: unknown[] }[]
}

function sendSignals(client: Recorder = bedrock): unknown[] {
  return client
    .calls()
    .map((call) => call.args[1] as { abortSignal?: AbortSignal } | undefined)
    .map((options) => options?.abortSignal)
}

function abortError(): Error {
  const error = new Error('Request aborted')
  error.name = 'AbortError'
  return error
}

function hangUntilAborted(reached: () => void, client: Recorder = bedrock) {
  const [signal] = sendSignals(client).slice(-1) as AbortSignal[]
  reached()
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => {
      reject(abortError())
    })
  })
}

beforeEach(() => {
  ddb.reset()
  bedrock.reset()
  ssm.reset()
  ddb.on(UpdateCommand).resolves({ Attributes: { used: 3 } })
  written = []
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    written.push(String(chunk))
    return true
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('lab handler live race', () => {
  it('runs guardrail, model, guardrail and returns the scored result', async () => {
    const modelAnswers = ['billing', 'account', 'account']
    guardrail('INPUT', 2)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).resolves(toolReply(modelAnswers))

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(200)
    const names = bedrock.calls().map((call) => call.args[0].constructor.name)
    expect(names).toEqual([
      'ApplyGuardrailCommand',
      'ConverseCommand',
      'ApplyGuardrailCommand',
    ])
    const program = programAnswers(examples)
    expect(body(result)).toEqual({
      mode: 'live',
      runsLeft: 47,
      result: {
        kind: 'race',
        modelLabel: MODEL_LABEL,
        pricesAsOf: PRICES_AS_OF,
        model: {
          answers: modelAnswers,
          ...scoreAnswers(modelAnswers, expected),
          ms: 10,
          inputTokens: 400,
          outputTokens: 60,
          guardrailUnits: 3,
          costUsd: runCostUsd({
            inputTokens: 400,
            outputTokens: 60,
            guardrailUnits: 3,
            ms: 50,
          }),
        },
        program: {
          answers: program,
          ...scoreAnswers(program, expected),
          ms: 10,
          costUsd: 0,
        },
      },
    })
  })

  it('sends the examples to the input guardrail and the answers to the output guardrail', async () => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).resolves(toolReply(['billing']))

    await setup()(event('/api/lab/race', raceBody))

    expect(guardrailInputs()).toEqual([
      {
        guardrailIdentifier: 'g-1',
        guardrailVersion: '7',
        source: 'INPUT',
        content: [
          {
            text: {
              text: 'Card charged twice\nbilling\nCannot log in to my account\naccount\nRefund the card charge\nbilling',
            },
          },
        ],
      },
      {
        guardrailIdentifier: 'g-1',
        guardrailVersion: '7',
        source: 'OUTPUT',
        content: [{ text: { text: 'billing\n-\n-' } }],
      },
    ])
  })

  it('returns blocked at the input stage without calling the model', async () => {
    guardrail('INPUT', 1, true)

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(200)
    expect(body(result)).toEqual({ mode: 'blocked', stage: 'input', runsLeft: 47 })
    expect(bedrock.commandCalls(ConverseCommand)).toHaveLength(0)
  })

  it('returns blocked at the output stage with no model text', async () => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1, true)
    bedrock.on(ConverseCommand).resolves(toolReply(['billing', 'account', 'billing']))

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(body(result)).toEqual({ mode: 'blocked', stage: 'output', runsLeft: 47 })
    expect(result.body).not.toContain('account')
    expect(result.body).not.toContain('Sorry')
  })

  it('logs live metadata only', async () => {
    guardrail('INPUT', 2)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).resolves(toolReply(['billing', 'account', 'billing']))

    await setup()(event('/api/lab/race', raceBody))

    expect(logLines()).toEqual([
      {
        event: 'lab_request',
        route: 'race',
        outcome: 'live',
        inputTokens: 400,
        outputTokens: 60,
        guardrailUnits: 3,
        ms: 70,
      },
    ])
    const out = written.join('')
    for (const text of ['Card charged twice', 'billing', 'account'])
      expect(out).not.toContain(text)
  })
})

describe('lab handler live argue', () => {
  it('returns the model text with cost and tokens after two guardrail calls', async () => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).resolves(textReply(argueText))

    const result = await setup()(event('/api/lab/argue', argueBody))

    expect(result.statusCode).toBe(200)
    expect(body(result)).toEqual({
      mode: 'live',
      runsLeft: 97,
      result: {
        kind: 'argue',
        modelLabel: MODEL_LABEL,
        pricesAsOf: PRICES_AS_OF,
        text: argueText,
        ms: 10,
        inputTokens: 130,
        outputTokens: 70,
        guardrailUnits: 2,
        costUsd: runCostUsd({
          inputTokens: 130,
          outputTokens: 70,
          guardrailUnits: 2,
          ms: 30,
        }),
      },
    })
    expect(guardrailInputs().map((input) => [input.source, input.content])).toEqual([
      ['INPUT', [{ text: { text: 'Sort support emails by topic' } }]],
      ['OUTPUT', [{ text: { text: argueText } }]],
    ])
    const out = written.join('')
    expect(out).not.toContain('Sort support emails')
    expect(out).not.toContain(argueText)
  })

  it('returns blocked at the output stage without the model text', async () => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1, true)
    bedrock.on(ConverseCommand).resolves(textReply(argueText))

    const result = await setup()(event('/api/lab/argue', argueBody))

    expect(body(result)).toEqual({ mode: 'blocked', stage: 'output', runsLeft: 97 })
  })
})

describe('lab handler live errors', () => {
  it('treats AccessDeniedException as the brake and returns the recorded run', async () => {
    guardrail('INPUT', 1)
    bedrock
      .on(ConverseCommand)
      .rejects(new AccessDeniedException({ message: 'denied', $metadata: {} }))

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(200)
    expect(body(result)).toEqual(recordedRace('off', null))
    expect(logLines()[0]).toMatchObject({ outcome: 'brake' })
  })

  it('returns 503 busy on ThrottlingException', async () => {
    guardrail('INPUT', 1)
    bedrock
      .on(ConverseCommand)
      .rejects(new ThrottlingException({ message: 'slow down', $metadata: {} }))

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(503)
    expect(body(result)).toEqual({ reason: 'busy' })
  })

  it.each([
    [
      'ServiceUnavailableException',
      () => new ServiceUnavailableException({ message: 'down', $metadata: {} }),
    ],
    [
      'ModelNotReadyException',
      () => new ModelNotReadyException({ message: 'warming', $metadata: {} }),
    ],
    [
      'TimeoutError',
      () => Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
    ],
  ])('returns 503 busy on %s and logs its name', async (name, error) => {
    guardrail('INPUT', 1)
    bedrock.on(ConverseCommand).rejects(error())

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(503)
    expect(body(result)).toEqual({ reason: 'busy' })
    expect(logLines()).toEqual([
      expect.objectContaining({ route: 'race', outcome: 'busy', error: name }),
    ])
  })

  it('returns 500 server on InternalServerException', async () => {
    guardrail('INPUT', 1)
    bedrock
      .on(ConverseCommand)
      .rejects(new InternalServerException({ message: 'oops', $metadata: {} }))

    const result = await setup()(event('/api/lab/race', raceBody))

    expect(result.statusCode).toBe(500)
    expect(body(result)).toEqual({ reason: 'server' })
    expect(logLines()).toEqual([
      expect.objectContaining({ outcome: 'error', error: 'InternalServerException' }),
    ])
  })

  it.each([
    ['empty model output', () => textReply('  ')],
    ['an unknown failure', () => Promise.reject(new TypeError('Card charged twice'))],
  ])('returns 500 server on %s and logs the error name only', async (_, converse) => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).callsFake(converse)

    const result = await setup()(event('/api/lab/argue', argueBody))

    expect(result.statusCode).toBe(500)
    expect(body(result)).toEqual({ reason: 'server' })
    const [line] = logLines()
    expect(line).toMatchObject({ outcome: 'error' })
    expect(Object.keys(line ?? {}).sort()).toEqual([
      'error',
      'event',
      'ms',
      'outcome',
      'route',
    ])
    expect(written.join('')).not.toContain('Card charged twice')
    expect(written.join('')).not.toContain('empty_model_output')
  })
})

describe('lab handler live deadline', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('passes one abort signal to all three Bedrock calls', async () => {
    guardrail('INPUT', 1)
    guardrail('OUTPUT', 1)
    bedrock.on(ConverseCommand).resolves(toolReply(['billing', 'account', 'billing']))

    await setup()(event('/api/lab/race', raceBody))

    const signals = sendSignals()
    expect(signals).toHaveLength(3)
    expect(signals[0]).toBeInstanceOf(AbortSignal)
    expect(new Set(signals).size).toBe(1)
    expect((signals[0] as AbortSignal).aborted).toBe(false)
  })

  type Stall = (fake: () => Promise<unknown>) => void

  const stallModel: Stall = (fake) => {
    guardrail('INPUT', 1)
    bedrock.on(ConverseCommand).callsFake(fake)
  }
  const stallGuardrail: Stall = (fake) => {
    bedrock.on(ApplyGuardrailCommand).callsFake(fake)
  }

  it.each([
    ['race', 'the model', raceBody, stallModel],
    ['argue', 'the input guardrail', argueBody, stallGuardrail],
  ] as const)(
    'returns 503 busy when %s stalls in %s past LAB_DEADLINE_MS',
    async (kind, _, raw, stall) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const stalled = new Promise<void>((resolve) => {
        stall(() => hangUntilAborted(resolve))
      })

      const pending = setup()(event(`/api/lab/${kind}`, raw))
      await stalled
      const [signal] = sendSignals().slice(-1) as AbortSignal[]
      await vi.advanceTimersByTimeAsync(LAB_DEADLINE_MS - 1)
      expect(signal?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      const result = await pending

      expect(signal).toBeInstanceOf(AbortSignal)
      expect(signal?.aborted).toBe(true)
      expect(result.statusCode).toBe(503)
      expect(body(result)).toEqual({ reason: 'busy' })
      expect(logLines()).toEqual([
        expect.objectContaining({ route: kind, outcome: 'busy', error: 'AbortError' }),
      ])
    },
  )

  it.each([
    ['the kill-flag read', ssm, () => ssm.on(GetParameterCommand), 0],
    ['the daily counter', ddb, () => ddb.on(UpdateCommand), 1],
  ] as const)(
    'returns 503 busy when %s hangs past LAB_DEADLINE_MS',
    async (_, client, on, counterCalls) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      ssm.on(GetParameterCommand).resolves({ Parameter: { Value: 'true' } })
      const stalled = new Promise<void>((resolve) => {
        on().callsFake(() => hangUntilAborted(resolve, client))
      })
      const isLive = createKillFlag({
        client: new SSMClient({}),
        name: 'flag',
        now: () => 0,
      })

      const pending = setup(isLive)(event('/api/lab/race', raceBody))
      await stalled
      const [signal] = sendSignals(client).slice(-1) as AbortSignal[]
      await vi.advanceTimersByTimeAsync(LAB_DEADLINE_MS - 1)
      expect(signal?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      const result = await pending

      expect(signal).toBeInstanceOf(AbortSignal)
      expect(signal?.aborted).toBe(true)
      expect(result.statusCode).toBe(503)
      expect(body(result)).toEqual({ reason: 'busy' })
      expect(written).toHaveLength(1)
      expect(logLines()).toEqual([
        expect.objectContaining({ route: 'race', outcome: 'busy', error: 'AbortError' }),
      ])
      expect(bedrock.calls()).toHaveLength(0)
      expect(ddb.calls()).toHaveLength(counterCalls)
    },
  )

  it('counts LAB_DEADLINE_MS from request start, including a slow counter', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const counterMs = 5_000
    ddb.on(UpdateCommand).callsFake(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({ Attributes: { used: 3 } })
          }, counterMs)
        }),
    )
    const stalled = new Promise<void>((resolve) => {
      stallModel(() => hangUntilAborted(resolve))
    })

    const pending = setup()(event('/api/lab/race', raceBody))
    await vi.advanceTimersByTimeAsync(counterMs)
    await stalled
    const [signal] = sendSignals().slice(-1) as AbortSignal[]
    await vi.advanceTimersByTimeAsync(LAB_DEADLINE_MS - counterMs - 1)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const result = await pending

    expect(signal?.aborted).toBe(true)
    expect(result.statusCode).toBe(503)
    expect(body(result)).toEqual({ reason: 'busy' })
    expect(logLines()).toEqual([
      expect.objectContaining({ route: 'race', outcome: 'busy', error: 'AbortError' }),
    ])
  })
})
