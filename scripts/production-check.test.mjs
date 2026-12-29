import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import {
  JOB_LATE_AFTER_DAYS,
  SITE,
  check,
  jobProblems,
  runSmoke,
  statusProblems,
  tokenProblems,
  writeReport,
} from './production-check.mjs'

const NOW = Date.parse('2026-12-29T13:17:00Z')
const DAY = 86_400_000
const ago = (ms) => new Date(NOW - ms).toISOString()
const healthy = () => ({
  ok: true,
  stores: { dynamodb: 'ok' },
  jobs: { digest: ago(DAY) },
})
const dir = mkdtempSync(join(tmpdir(), 'production-check-'))
after(() => rmSync(dir, { recursive: true, force: true }))

describe('what this repo checks', () => {
  it('reads prod and gives the weekly digest 8 days', () => {
    assert.equal(SITE, 'mccorlabs.com')
    assert.deepEqual(JOB_LATE_AFTER_DAYS, { digest: 8 })
  })
})

describe('jobProblems', () => {
  it('passes a job that finished inside its limit, to the millisecond', () => {
    assert.deepEqual(jobProblems({ digest: ago(8 * DAY) }, NOW), [])
  })

  it('calls a job late one millisecond past its limit', () => {
    const finished = ago(8 * DAY + 1)
    assert.deepEqual(jobProblems({ digest: finished }, NOW), [
      `the digest job last finished ${finished}, more than 8 days ago`,
    ])
  })

  for (const [why, jobs] of [
    ['is null', { digest: null }],
    ['is missing', {}],
    ['is not a date', { digest: 'soon' }],
    ['is a number', { digest: NOW }],
    ['has no jobs object', undefined],
  ]) {
    it(`calls a job that ${why} never finished`, () => {
      assert.deepEqual(jobProblems(jobs, NOW), ['the digest job has never finished'])
    })
  }

  it('judges each job by its own limit and ignores jobs it has no limit for', () => {
    assert.deepEqual(
      jobProblems({ daily: ago(2 * DAY), weekly: ago(2 * DAY), other: null }, NOW, {
        daily: 1.5,
        weekly: 8,
      }),
      [`the daily job last finished ${ago(2 * DAY)}, more than 1.5 days ago`],
    )
  })
})

describe('statusProblems', () => {
  it('finds nothing in a healthy status', () => {
    assert.deepEqual(statusProblems(healthy(), NOW), [])
  })

  it('names each store that does not answer ok, and says nothing more about ok', () => {
    assert.deepEqual(
      statusProblems(
        { ...healthy(), ok: false, stores: { dynamodb: 'error', kv: 'ok', d1: 'slow' } },
        NOW,
      ),
      ['the dynamodb store answers error', 'the d1 store answers slow'],
    )
  })

  for (const ok of [false, 'true', undefined]) {
    it(`reports ok ${String(ok)} when no store explains it`, () => {
      assert.deepEqual(statusProblems({ ...healthy(), ok }, NOW), ['/status is not ok'])
    })
  }

  it('reports stores, then jobs', () => {
    assert.deepEqual(
      statusProblems({ ok: false, stores: { dynamodb: 'error' }, jobs: {} }, NOW),
      ['the dynamodb store answers error', 'the digest job has never finished'],
    )
  })

  it('reads a status with no stores and uses the limits it is given', () => {
    assert.deepEqual(statusProblems({ ok: true }, NOW, {}), [])
  })

  for (const [why, status] of [
    ['null', null],
    ['text', 'ok'],
    ['a list', []],
  ]) {
    it(`refuses ${why} as a status`, () => {
      assert.deepEqual(statusProblems(status, NOW), [
        '/status did not return a status object',
      ])
    })
  }
})

describe('tokenProblems', () => {
  for (const expires of ['', undefined]) {
    it(`says nothing when the expiry is ${JSON.stringify(expires)}`, () => {
      assert.deepEqual(tokenProblems(expires, NOW), [])
    })
  }

  it('says nothing more than 14 days before the expiry', () => {
    assert.deepEqual(tokenProblems(new Date(NOW + 14 * DAY + 1).toISOString(), NOW), [])
  })

  for (const [why, offset] of [
    ['exactly 14 days before', 14 * DAY],
    ['after', -DAY],
  ]) {
    it(`reports the token ${why} the expiry`, () => {
      const expires = new Date(NOW + offset).toISOString()
      assert.deepEqual(tokenProblems(expires, NOW), [
        `the 1Password CI token expires on ${expires}; run op_repo_token again`,
      ])
    })
  }

  it('reports an expiry that is not a date', () => {
    assert.deepEqual(tokenProblems('next month', NOW), [
      'OP_TOKEN_EXPIRES is not a date: next month',
    ])
  })
})

describe('runSmoke', () => {
  const script = (name, body) => {
    const path = join(dir, name)
    writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`)
    chmodSync(path, 0o755)
    return path
  }

  it('resolves to nothing when the live check passes, and aims it at open prod with three tries', async () => {
    const seen = join(dir, 'seen')
    const path = script(
      'pass.sh',
      `printf '%s|%s|%s|%s|%s' "$DOMAIN_NAME" "$BASIC_AUTH_USER" "$BASIC_AUTH_PASSWORD" "$SMOKE_ATTEMPTS" "$KEPT" >"${seen}"`,
    )
    const env = {
      PATH: process.env.PATH,
      KEPT: 'yes',
      DOMAIN_NAME: 'dev.example.com',
      BASIC_AUTH_USER: 'dev',
      BASIC_AUTH_PASSWORD: 'pw',
      SMOKE_ATTEMPTS: '30',
    }
    assert.equal(await runSmoke(path, env), '')
    const [said] = spawnSync('cat', [seen], { encoding: 'utf8' }).stdout.split('\n')
    assert.equal(said, 'mccorlabs.com|||3|yes')
  })

  it('resolves to the last error line, without the GitHub prefix', async () => {
    const path = script('fail.sh', 'echo noise >&2; echo "::error::it broke" >&2; exit 1')
    assert.equal(await runSmoke(path, { PATH: process.env.PATH }), 'it broke')
  })

  it('resolves to the failure itself when the live check says nothing', async () => {
    const path = script('silent.sh', 'exit 3')
    assert.match(await runSmoke(path, { PATH: process.env.PATH }), /Command failed/)
  })

  it('runs scripts/smoke.sh when no script is named', async () => {
    script('curl', 'exit 7')
    const said = await runSmoke(undefined, {
      PATH: `${dir}:${process.env.PATH}`,
      SMOKE_PAUSE: '0',
    })
    assert.equal(said, 'https://mccorlabs.com/ returned , not 200')
  })
})

describe('check', () => {
  const answering = (status) => async (url) => {
    assert.equal(url, 'https://mccorlabs.com/status')
    return { json: async () => status }
  }

  it('finds nothing when the live check, the status and the token are fine', async () => {
    assert.deepEqual(
      await check({
        env: { EXPIRES: '' },
        now: NOW,
        smoke: async () => '',
        fetch: answering(healthy()),
      }),
      [],
    )
  })

  it('lists the live check, then the status, then the token', async () => {
    const expires = new Date(NOW + DAY).toISOString()
    assert.deepEqual(
      await check({
        env: { EXPIRES: expires },
        now: NOW,
        smoke: async () => 'https://mccorlabs.com/ returned 503, not 200',
        fetch: answering({ ok: false, stores: { dynamodb: 'error' }, jobs: {} }),
      }),
      [
        'the live check failed: https://mccorlabs.com/ returned 503, not 200',
        'the dynamodb store answers error',
        'the digest job has never finished',
        `the 1Password CI token expires on ${expires}; run op_repo_token again`,
      ],
    )
  })

  for (const [why, fetch] of [
    [
      'cannot be reached',
      async () => {
        throw new Error('connect ECONNREFUSED')
      },
    ],
    [
      'is not JSON',
      async () => ({
        json: async () => {
          throw new Error('Unexpected token <')
        },
      }),
    ],
  ]) {
    it(`reports a status that ${why} and still checks the token`, async () => {
      const problems = await check({
        env: { EXPIRES: 'x' },
        now: NOW,
        smoke: async () => '',
        fetch,
      })
      assert.equal(problems.length, 2)
      assert.match(problems[0], /^\/status could not be read: (connect|Unexpected)/)
      assert.equal(problems[1], 'OP_TOKEN_EXPIRES is not a date: x')
    })
  }
})

describe('writeReport', () => {
  it('writes one line per problem, says them on stderr and returns 1', (t) => {
    const said = t.mock.method(console, 'error', () => {})
    const path = join(dir, 'problems.md')
    assert.equal(writeReport(path, ['one thing', 'another']), 1)
    assert.equal(readFileSync(path, 'utf8'), '- one thing\n- another\n')
    assert.deepEqual(said.mock.calls[0].arguments, ['- one thing\n- another\n'])
  })

  it('writes nothing and returns 0 when there is no problem', (t) => {
    const said = t.mock.method(console, 'error', () => {})
    const path = join(dir, 'none.md')
    assert.equal(writeReport(path, []), 0)
    assert.equal(existsSync(path), false)
    assert.equal(said.mock.callCount(), 0)
  })
})

describe('production-check.mjs as a workflow step', () => {
  it('exits 2 with a usage line and writes nothing when no report file is named', () => {
    const result = spawnSync(process.execPath, ['scripts/production-check.mjs'], {
      encoding: 'utf8',
    })
    assert.equal(result.status, 2)
    assert.equal(result.stderr.trim(), 'usage: production-check.mjs <report file>')
    assert.equal(existsSync(join(dir, 'report.md')), false)
  })
})
