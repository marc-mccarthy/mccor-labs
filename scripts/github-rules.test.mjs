import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { ensureRules, gh, holds } from './github-rules.mjs'

const dir = join(import.meta.dirname, '..')
const REPO = 'repos/{owner}/{repo}'
const file = (branch) =>
  JSON.parse(readFileSync(join(dir, `.github/settings/ruleset-${branch}.json`), 'utf8'))
const UPGRADE =
  'gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)'

function github({ visibility = 'public', rules = [], scans = 'disabled' } = {}) {
  const state = { visibility, rules, scans: { ...scanning(scans) }, writes: [] }
  const api = (method, path, body) => {
    if (method !== 'GET') state.writes.push(`${method} ${path}`)
    if (path.startsWith(`${REPO}/rulesets`)) {
      if (state.visibility === 'private')
        throw Object.assign(new Error('Command failed: gh api'), { stderr: UPGRADE })
      const id = Number(path.split('/').at(-1))
      if (method === 'POST') {
        state.rules.push({ id: state.rules.length + 1, ...stored(body) })
        return null
      }
      if (Number.isNaN(id)) return state.rules.map((rule) => ({ id: rule.id }))
      const at = state.rules.findIndex((rule) => rule.id === id)
      if (method === 'PUT') state.rules[at] = { id, ...stored(body) }
      return state.rules[at]
    }
    assert.equal(path, REPO)
    if (method === 'PATCH') Object.assign(state.scans, body.security_and_analysis)
    return state.visibility === 'private'
      ? { visibility: 'private' }
      : { visibility: 'public', security_and_analysis: state.scans }
  }
  return { state, api }
}
const scanning = (status) => ({
  secret_scanning: { status },
  secret_scanning_push_protection: { status },
})
const stored = (rule) => ({
  ...structuredClone(rule),
  rules: rule.rules.map((each) =>
    each.type === 'pull_request'
      ? { ...each, parameters: { ...each.parameters, required_reviewers: [] } }
      : each,
  ),
})
const rulesOnGitHub = () => [
  { id: 1, ...stored(file('develop')) },
  { id: 2, ...stored(file('main')) },
]

describe('the two rule files', () => {
  const checks = (branch) =>
    file(branch).rules.find((rule) => rule.type === 'required_status_checks').parameters

  it('let develop take the gate from a local run, on an up-to-date branch', () => {
    assert.deepEqual(checks('develop').required_status_checks, [{ context: 'gate' }])
    assert.equal(checks('develop').strict_required_status_checks_policy, true)
  })

  it('let main take only a commit GitHub Actions deployed to dev', () => {
    assert.deepEqual(checks('main').required_status_checks, [
      { context: 'deploy', integration_id: 15368 },
    ])
  })

  for (const branch of ['develop', 'main']) {
    it(`cover ${branch} alone, with no bypass, no force push, no deletion and merge commits only`, () => {
      const rule = file(branch)
      assert.deepEqual(rule.conditions.ref_name, {
        include: [`refs/heads/${branch}`],
        exclude: [],
      })
      assert.equal(rule.enforcement, 'active')
      assert.deepEqual(rule.bypass_actors, [])
      assert.deepEqual(
        rule.rules.map(({ type }) => type),
        ['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks'],
      )
      assert.deepEqual(rule.rules[2].parameters.allowed_merge_methods, ['merge'])
    })
  }
})

describe('holds', () => {
  for (const [live, wanted, expected] of [
    [{ a: 1, added: 2 }, { a: 1 }, true],
    [{ a: 2 }, { a: 1 }, false],
    [undefined, { a: 1 }, false],
    [[1, 2], [2, 1], true],
    [[1, 2], [1], false],
    [[1, 3], [1, 2], false],
    ['12', [1, 2], false],
    [null, null, true],
    [{}, null, false],
  ]) {
    it(`${JSON.stringify(live)} ${expected ? 'holds' : 'does not hold'} ${JSON.stringify(wanted)}`, () => {
      assert.equal(holds(live, wanted), expected)
    })
  }
})

describe('ensureRules', () => {
  const run = (server) => ensureRules({ api: server.api, dir })

  it('changes nothing while the repo is private', () => {
    const server = github({ visibility: 'private' })
    assert.deepEqual(run(server), [])
    assert.deepEqual(server.state.writes, [])
  })

  it('sets everything the first time the repo is public, and nothing the second time', () => {
    const server = github()
    assert.deepEqual(run(server), [
      'created the GitHub rule for develop',
      'created the GitHub rule for main',
      'turned on secret_scanning and secret_scanning_push_protection',
    ])
    assert.deepEqual(server.state.scans, scanning('enabled'))
    server.state.writes.length = 0
    assert.deepEqual(run(server), [])
    assert.deepEqual(server.state.writes, [])
  })

  it('needs no change after private and back, because GitHub keeps the rules', () => {
    const server = github()
    run(server)
    server.state.writes.length = 0
    for (const visibility of ['private', 'public']) {
      server.state.visibility = visibility
      assert.deepEqual(run(server), [])
    }
    assert.deepEqual(server.state.writes, [])
  })

  it('corrects in place a rule that only takes the gate from GitHub Actions', () => {
    const rules = rulesOnGitHub()
    rules[0].rules[3].parameters.required_status_checks[0].integration_id = 15368
    const server = github({ rules, scans: 'enabled' })
    assert.deepEqual(run(server), ['corrected the GitHub rule for develop'])
    assert.deepEqual(server.state.writes, [`PUT ${REPO}/rulesets/1`])
    assert.deepEqual(run(server), [])
  })

  it('corrects a rule that was switched off', () => {
    const rules = rulesOnGitHub()
    rules[1].enforcement = 'disabled'
    assert.deepEqual(run(github({ rules, scans: 'enabled' })), [
      'corrected the GitHub rule for main',
    ])
  })

  it('turns on only the scan that is off', () => {
    const server = github({ rules: rulesOnGitHub(), scans: 'enabled' })
    server.state.scans.secret_scanning_push_protection = { status: 'disabled' }
    assert.deepEqual(run(server), ['turned on secret_scanning_push_protection'])
  })

  it('stops on any other error from GitHub', () => {
    const api = () => {
      throw Object.assign(new Error('Command failed'), { stderr: 'HTTP 502' })
    }
    assert.throws(() => ensureRules({ api, dir }), { message: 'Command failed' })
    const bare = () => {
      throw new Error('spawn gh ENOENT')
    }
    assert.throws(() => ensureRules({ api: bare, dir }), { message: 'spawn gh ENOENT' })
  })
})

describe('gh', () => {
  function withFakeGh(script, use) {
    const bin = mkdtempSync(join(tmpdir(), 'fake-gh-'))
    const path = process.env.PATH
    writeFileSync(join(bin, 'gh'), `#!/bin/bash\n${script}\n`)
    chmodSync(join(bin, 'gh'), 0o755)
    process.env.PATH = `${bin}:${path}`
    try {
      return use(bin)
    } finally {
      process.env.PATH = path
      rmSync(bin, { recursive: true, force: true })
    }
  }

  it('sends the method, the path and the body, from the repo folder', () => {
    const sent = withFakeGh(
      `printf '{"args":"%s","body":%s,"cwd":"%s"}' "$*" "$(cat)" "$(basename "$PWD")"`,
      () => gh('/tmp')('POST', 'some/path', { a: 1 }),
    )
    assert.deepEqual(sent, {
      args: 'api -X POST some/path --input -',
      body: { a: 1 },
      cwd: 'tmp',
    })
  })

  it('sends no body when there is none, and answers null when GitHub says nothing', () => {
    const answer = withFakeGh(
      `[ "$*" = 'api -X GET some/path' ] && [ -z "$(cat)" ] || echo '"wrong call"'`,
      () => gh('/tmp')('GET', 'some/path'),
    )
    assert.equal(answer, null)
  })

  it('carries GitHub’s message on the error', () => {
    assert.throws(
      () =>
        withFakeGh(`echo '${UPGRADE}' >&2; exit 1`, () => gh('/tmp')('GET', 'some/path')),
      (error) => error.stderr.includes(UPGRADE),
    )
  })
})
