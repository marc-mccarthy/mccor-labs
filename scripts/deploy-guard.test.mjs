import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  deployVerdict,
  findPull,
  gateVerdict,
  guard,
  onBranch,
  treeVerdict,
} from './deploy-guard.mjs'

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const HEAD = 'f0e1d2c3b4a5968778695a4b3c2d1e0f12345678'
const OLDER = '0123456789abcdef0123456789abcdef01234567'
const REPO = 'owner/repo'

const pull = (over = {}) => ({
  number: 7,
  merged_at: '2026-12-28T10:00:00Z',
  merge_commit_sha: SHA,
  base: { ref: 'develop', repo: { full_name: REPO } },
  head: { ref: 'feat/x', sha: HEAD, repo: { full_name: REPO } },
  ...over,
})
const intoMain = (head) =>
  pull({ base: { ref: 'main', repo: { full_name: REPO } }, head })
const gateResult = (over = {}) => ({
  id: 1,
  context: 'gate',
  state: 'success',
  creator: { login: 'owner' },
  ...over,
})
const deployRun = (over = {}) => ({
  name: 'deploy',
  status: 'completed',
  conclusion: 'success',
  started_at: '2026-12-28T09:00:00Z',
  ...over,
})

describe('findPull', () => {
  it('takes the merged pull request into this branch whose merge commit is this commit', () => {
    const wanted = pull()
    assert.deepEqual(
      findPull({
        sha: SHA,
        branch: 'develop',
        pulls: [pull({ number: 1, merge_commit_sha: HEAD }), wanted],
      }),
      { ok: true, pull: wanted },
    )
  })

  for (const [why, pulls] of [
    ['no pull request holds the commit', []],
    ['the pull request was closed without a merge', [pull({ merged_at: null })]],
    [
      'the commit is inside the pull request, not its merge commit',
      [pull({ merge_commit_sha: HEAD })],
    ],
    [
      'the pull request went into another branch',
      [pull({ base: { ref: 'main', repo: { full_name: REPO } } })],
    ],
  ]) {
    it(`refuses when ${why}`, () => {
      assert.deepEqual(findPull({ sha: SHA, branch: 'develop', pulls }), {
        ok: false,
        reason: 'a1b2c3d is not the merge commit of a pull request into develop',
      })
    })
  }

  it('takes a pull request into main from this repo’s develop', () => {
    const wanted = intoMain({
      ref: 'develop',
      sha: HEAD,
      repo: { full_name: REPO },
    })
    assert.deepEqual(findPull({ sha: SHA, branch: 'main', pulls: [wanted] }), {
      ok: true,
      pull: wanted,
    })
  })

  for (const [what, head, ref] of [
    [
      'a feature branch',
      { ref: 'feat/x', sha: HEAD, repo: { full_name: REPO } },
      'feat/x',
    ],
    [
      'a fork’s develop',
      { ref: 'develop', sha: HEAD, repo: { full_name: 'other/repo' } },
      'develop',
    ],
    ['a deleted fork’s develop', { ref: 'develop', sha: HEAD, repo: null }, 'develop'],
  ]) {
    it(`refuses a pull request into main from ${what}`, () => {
      assert.deepEqual(findPull({ sha: SHA, branch: 'main', pulls: [intoMain(head)] }), {
        ok: false,
        reason: `pull request #7 into main comes from ${ref}, not from this repo's develop`,
      })
    })
  }

  it('lets a fork’s branch into develop: only main names its source', () => {
    const wanted = pull({
      head: { ref: 'feat/x', sha: HEAD, repo: { full_name: 'other/repo' } },
    })
    assert.deepEqual(findPull({ sha: SHA, branch: 'develop', pulls: [wanted] }), {
      ok: true,
      pull: wanted,
    })
  })
})

describe('gateVerdict', () => {
  const refused = (reason) => ({ ok: false, reason })

  it('passes a gate the owner posted as a success', () => {
    assert.deepEqual(gateVerdict([gateResult()], HEAD, 'owner'), { ok: true })
  })

  for (const [why, statuses] of [
    ['nothing was posted', []],
    ['only another check was posted', [gateResult({ context: 'lint' })]],
  ]) {
    it(`refuses when ${why}`, () => {
      assert.deepEqual(
        gateVerdict(statuses, HEAD, 'owner'),
        refused('no gate result on f0e1d2c'),
      )
    })
  }

  for (const state of ['failure', 'error', 'pending']) {
    it(`refuses a gate that is ${state}`, () => {
      assert.deepEqual(
        gateVerdict([gateResult({ state })], HEAD, 'owner'),
        refused(`the gate result on f0e1d2c is ${state}, not success`),
      )
    })
  }

  for (const [creator, shown] of [
    [{ login: 'github-actions[bot]' }, 'github-actions[bot]'],
    [null, 'nobody'],
  ]) {
    it(`refuses a gate posted by ${shown}`, () => {
      assert.deepEqual(
        gateVerdict([gateResult({ creator })], HEAD, 'owner'),
        refused(`the gate result on f0e1d2c was posted by ${shown}, not owner`),
      )
    })
  }

  it('goes by the newest result, whichever order they come in', () => {
    const failed = (id) => gateResult({ id, state: 'failure' })
    const passed = (id) => gateResult({ id })
    for (const [statuses, ok] of [
      [[failed(1), passed(2)], true],
      [[passed(2), failed(1)], true],
      [[passed(1), failed(2)], false],
      [[failed(2), passed(1)], false],
    ])
      assert.equal(gateVerdict(statuses, HEAD, 'owner').ok, ok)
  })

  it('ignores a newer result of another check', () => {
    assert.deepEqual(
      gateVerdict(
        [gateResult(), gateResult({ id: 9, context: 'lint', state: 'failure' })],
        HEAD,
        'owner',
      ),
      { ok: true },
    )
  })
})

describe('deployVerdict', () => {
  it('passes a completed, successful deploy', () => {
    assert.deepEqual(deployVerdict([deployRun()], HEAD), { ok: true })
  })

  it('refuses when only other checks ran', () => {
    assert.deepEqual(deployVerdict([deployRun({ name: 'build' })], HEAD), {
      ok: false,
      reason: 'no deploy check ran on f0e1d2c',
    })
  })

  for (const [shown, over] of [
    ['failure', { conclusion: 'failure' }],
    ['skipped', { conclusion: 'skipped' }],
    ['in_progress', { status: 'in_progress', conclusion: null }],
    ['success', { status: 'in_progress' }],
  ]) {
    it(`refuses a deploy that is ${JSON.stringify(over)}`, () => {
      assert.deepEqual(deployVerdict([deployRun(over)], HEAD), {
        ok: false,
        reason: `the deploy check on f0e1d2c is ${shown}, not success`,
      })
    })
  }

  it('goes by the newest run, whichever order they come in', () => {
    const early = { started_at: '2026-12-28T08:00:00Z' }
    const failed = (over) => deployRun({ conclusion: 'failure', ...over })
    for (const [runs, ok] of [
      [[failed(early), deployRun()], true],
      [[deployRun(), failed(early)], true],
      [[deployRun(early), failed()], false],
      [[failed(), deployRun(early)], false],
    ])
      assert.equal(deployVerdict(runs, HEAD).ok, ok)
  })
})

describe('onBranch', () => {
  for (const status of ['ahead', 'identical']) {
    it(`passes when the branch is ${status}`, () => {
      assert.deepEqual(onBranch(status, SHA, 'main'), { ok: true })
    })
  }

  for (const status of ['behind', 'diverged', undefined]) {
    it(`refuses when the branch is ${status}`, () => {
      assert.deepEqual(onBranch(status, SHA, 'main'), {
        ok: false,
        reason: 'a1b2c3d is not on main',
      })
    })
  }
})

describe('treeVerdict', () => {
  const git = (trees) => {
    const asked = []
    return {
      asked,
      run: ([command, rev]) => {
        asked.push(`${command} ${rev}`)
        if (!(rev in trees)) throw new Error(`unknown revision ${rev}`)
        return trees[rev]
      },
    }
  }

  it('passes when the merge holds exactly the tested files', () => {
    const { asked, run: runGit } = git({
      [`${SHA}^{tree}`]: 't1',
      [`${SHA}^2^{tree}`]: 't1',
    })

    assert.deepEqual(treeVerdict(runGit, SHA), { ok: true })
    assert.deepEqual(asked, [`rev-parse ${SHA}^{tree}`, `rev-parse ${SHA}^2^{tree}`])
  })

  it('refuses when the merge changed the tested files', () => {
    const { run: runGit } = git({ [`${SHA}^{tree}`]: 't1', [`${SHA}^2^{tree}`]: 't2' })

    assert.deepEqual(treeVerdict(runGit, SHA), {
      ok: false,
      reason:
        'a1b2c3d holds other files than the gate tested; merge develop into a branch, run pnpm gate and merge that',
    })
  })

  it('refuses a commit with no second parent', () => {
    const { run: runGit } = git({ [`${SHA}^{tree}`]: 't1' })

    assert.deepEqual(treeVerdict(runGit, SHA), {
      ok: false,
      reason: 'a1b2c3d is not a merge commit with two parents in this checkout',
    })
  })
})

describe('guard', () => {
  const ENV = {
    GITHUB_REPOSITORY: REPO,
    GITHUB_SHA: SHA,
    GITHUB_REF_NAME: 'develop',
    GITHUB_TOKEN: 'synthetic-token',
  }

  function github(given, status = 200) {
    const answers = { compare: { status: 'ahead' }, ...given }
    const calls = []
    const fetch = async (url, init) => {
      calls.push({ url, headers: init.headers })
      const key = Object.keys(answers).find((part) => url.includes(part))
      return {
        ok: status === 200 && key !== undefined,
        status: key === undefined ? 404 : status,
        json: async () => answers[key],
      }
    }
    return { calls, fetch }
  }

  it('asks for the commit’s pull requests, then the gate result on the pull request’s head, and passes', async () => {
    const { calls, fetch } = github({
      [`commits/${SHA}/pulls`]: [pull()],
      [`commits/${HEAD}/statuses`]: [gateResult()],
    })

    assert.deepEqual(await guard({ env: ENV, fetch }), {
      ok: true,
      sha: SHA,
      message: 'pull request #7 into develop, gate passed on f0e1d2c',
    })
    assert.deepEqual(
      calls.map((call) => call.url),
      [
        `https://api.github.com/repos/${REPO}/commits/${SHA}/pulls?per_page=100`,
        `https://api.github.com/repos/${REPO}/compare/${SHA}...develop`,
        `https://api.github.com/repos/${REPO}/commits/${HEAD}/statuses?per_page=100`,
      ],
    )
    assert.deepEqual(calls[0].headers, {
      authorization: 'Bearer synthetic-token',
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
    })
  })

  it('guards DEPLOY_SHA when a redeploy names an older commit', async () => {
    const { calls, fetch } = github({
      [`commits/${OLDER}/pulls`]: [pull({ merge_commit_sha: OLDER })],
      statuses: [gateResult()],
    })

    const result = await guard({ env: { ...ENV, DEPLOY_SHA: OLDER }, fetch })

    assert.equal(result.ok, true)
    assert.equal(result.sha, OLDER)
    assert.equal(
      calls[1].url,
      `https://api.github.com/repos/${REPO}/compare/${OLDER}...develop`,
    )
    assert.equal(
      calls[0].url,
      `https://api.github.com/repos/${REPO}/commits/${OLDER}/pulls?per_page=100`,
    )
  })

  it('falls back to GITHUB_SHA when DEPLOY_SHA is empty', async () => {
    const { calls, fetch } = github({
      pulls: [pull()],
      statuses: [gateResult()],
    })

    await guard({ env: { ...ENV, DEPLOY_SHA: '' }, fetch })

    assert.equal(
      calls[0].url,
      `https://api.github.com/repos/${REPO}/commits/${SHA}/pulls?per_page=100`,
    )
  })

  it('needs no GITHUB_SHA when DEPLOY_SHA is set', async () => {
    const { fetch } = github({
      pulls: [pull({ merge_commit_sha: OLDER })],
      statuses: [gateResult()],
    })

    const result = await guard({
      env: { ...ENV, GITHUB_SHA: '', DEPLOY_SHA: OLDER },
      fetch,
    })

    assert.equal(result.ok, true)
  })

  it('uses GITHUB_API_URL when it is set', async () => {
    const { calls, fetch } = github({
      pulls: [pull()],
      statuses: [gateResult()],
    })

    await guard({
      env: { ...ENV, GITHUB_API_URL: 'https://ghe.example/api/v3' },
      fetch,
    })

    assert.equal(
      calls[0].url,
      `https://ghe.example/api/v3/repos/${REPO}/commits/${SHA}/pulls?per_page=100`,
    )
  })

  it('refuses a commit with no pull request and never asks for a check', async () => {
    const { calls, fetch } = github({ pulls: [] })

    assert.deepEqual(await guard({ env: ENV, fetch }), {
      ok: false,
      reason: 'a1b2c3d is not the merge commit of a pull request into develop',
    })
    assert.equal(calls.length, 1)
  })

  it('refuses a pull request whose gate failed', async () => {
    const { fetch } = github({
      pulls: [pull()],
      statuses: [gateResult({ state: 'failure' })],
    })

    assert.deepEqual(await guard({ env: ENV, fetch }), {
      ok: false,
      reason: 'the gate result on f0e1d2c is failure, not success',
    })
  })

  for (const status of ['behind', 'diverged']) {
    it(`refuses a commit that is ${status} of the branch and asks for no check`, async () => {
      const { calls, fetch } = github({ pulls: [pull()], compare: { status } })

      assert.deepEqual(await guard({ env: ENV, fetch }), {
        ok: false,
        reason: 'a1b2c3d is not on develop',
      })
      assert.equal(calls.length, 2)
    })
  }

  describe('on main', () => {
    const FEATURE = '9999999999999999999999999999999999999999'
    const MAIN = { ...ENV, GITHUB_REF_NAME: 'main' }
    const release = intoMain({ ref: 'develop', sha: HEAD, repo: { full_name: REPO } })
    const intoDevelop = pull({
      number: 6,
      merge_commit_sha: HEAD,
      head: { ref: 'feat/x', sha: FEATURE, repo: { full_name: REPO } },
    })
    const answers = (over = {}) => ({
      [`commits/${SHA}/pulls`]: [release],
      [`commits/${HEAD}/pulls`]: [release, intoDevelop],
      [`commits/${FEATURE}/statuses`]: [gateResult()],
      [`commits/${HEAD}/check-runs`]: { check_runs: [deployRun()] },
      ...over,
    })

    it('asks how develop’s commit got there, for its gate and for its dev deploy, and passes', async () => {
      const { calls, fetch } = github(answers())

      assert.deepEqual(await guard({ env: MAIN, fetch }), {
        ok: true,
        sha: SHA,
        message:
          'pull request #7 into main, gate passed on 9999999 and dev deployed f0e1d2c',
      })
      assert.deepEqual(
        calls.slice(2).map((call) => call.url),
        [
          `https://api.github.com/repos/${REPO}/commits/${HEAD}/pulls?per_page=100`,
          `https://api.github.com/repos/${REPO}/commits/${FEATURE}/statuses?per_page=100`,
          `https://api.github.com/repos/${REPO}/commits/${HEAD}/check-runs?check_name=deploy&per_page=100`,
        ],
      )
    })

    for (const [why, over, reason] of [
      [
        'develop’s commit did not come through a pull request',
        { [`commits/${HEAD}/pulls`]: [release] },
        'f0e1d2c is not the merge commit of a pull request into develop',
      ],
      [
        'the gate never ran',
        { [`commits/${FEATURE}/statuses`]: [] },
        'no gate result on 9999999',
      ],
      [
        'dev never deployed it',
        { [`commits/${HEAD}/check-runs`]: { check_runs: [] } },
        'no deploy check ran on f0e1d2c',
      ],
      [
        'the dev deploy failed',
        {
          [`commits/${HEAD}/check-runs`]: {
            check_runs: [deployRun({ conclusion: 'failure' })],
          },
        },
        'the deploy check on f0e1d2c is failure, not success',
      ],
    ]) {
      it(`refuses when ${why}`, async () => {
        const { fetch } = github(answers(over))

        assert.deepEqual(await guard({ env: MAIN, fetch }), { ok: false, reason })
      })
    }
  })

  for (const key of [
    'GITHUB_REPOSITORY',
    'GITHUB_SHA',
    'GITHUB_REF_NAME',
    'GITHUB_TOKEN',
  ]) {
    it(`refuses without ${key} and asks nothing`, async () => {
      const { calls, fetch } = github({})

      assert.deepEqual(await guard({ env: { ...ENV, [key]: '' }, fetch }), {
        ok: false,
        reason: `not set: ${key}`,
      })
      assert.deepEqual(calls, [])
    })
  }

  it('names every missing variable, separated by a comma and a space', async () => {
    const { fetch } = github({})

    assert.deepEqual(
      await guard({
        env: { ...ENV, GITHUB_SHA: '', GITHUB_TOKEN: '' },
        fetch,
      }),
      { ok: false, reason: 'not set: GITHUB_SHA, GITHUB_TOKEN' },
    )
  })

  it('throws when GitHub does not answer 200, so the job fails', async () => {
    const { fetch } = github({ pulls: [pull()] }, 403)

    await assert.rejects(guard({ env: ENV, fetch }), {
      message: `GET commits/${SHA}/pulls?per_page=100 answered 403`,
    })
  })
})

describe('deploy-guard.mjs as a workflow step', () => {
  const SCRIPT = join(import.meta.dirname, 'deploy-guard.mjs')

  it('exits 1 with a GitHub error line when it cannot tell which commit it guards', () => {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
    })

    assert.equal(r.status, 1)
    assert.equal(
      r.stderr,
      '::error::deploy-guard.mjs: refusing to deploy: not set: GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_REF_NAME, GITHUB_TOKEN\n',
    )
  })

  function repo(changeOnMerge) {
    const dir = mkdtempSync(join(tmpdir(), 'deploy-guard-'))
    const git = (...args) =>
      spawnSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        { cwd: dir, encoding: 'utf8' },
      ).stdout.trim()
    git('init', '-q', '-b', 'develop')
    git('commit', '-q', '--allow-empty', '-m', 'base')
    git('checkout', '-q', '-b', 'feat')
    git('commit', '-q', '--allow-empty', '-m', 'work')
    const feat = git('rev-parse', 'HEAD')
    git('checkout', '-q', 'develop')
    git('merge', '-q', '--no-ff', '--no-commit', 'feat')
    if (changeOnMerge) {
      writeFileSync(join(dir, 'other.txt'), 'x')
      git('add', 'other.txt')
    }
    git('commit', '-q', '--allow-empty', '-m', 'merge')
    return { dir, feat, merge: git('rev-parse', 'HEAD') }
  }

  async function step(cwd, sha) {
    const server = createServer((request, response) => {
      response.setHeader('content-type', 'application/json')
      const body = request.url.includes('/pulls')
        ? [pull({ merge_commit_sha: sha })]
        : request.url.includes('/compare/')
          ? { status: 'identical' }
          : [gateResult()]
      response.end(JSON.stringify(body))
    }).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const child = spawn(process.execPath, [SCRIPT], {
      cwd,
      env: {
        PATH: process.env.PATH,
        GITHUB_REPOSITORY: REPO,
        GITHUB_SHA: sha,
        GITHUB_REF_NAME: 'develop',
        GITHUB_TOKEN: 'synthetic-token',
        GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
      },
    })
    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    const status = await new Promise((resolve) => child.once('close', resolve))
    server.close()
    rmSync(cwd, { recursive: true, force: true })
    return { status, stderr }
  }

  it('exits 0 and says which pull request let the deploy through', async () => {
    const { dir, merge } = repo(false)

    const r = await step(dir, merge)

    assert.equal(
      r.stderr,
      'deploy-guard.mjs: pull request #7 into develop, gate passed on f0e1d2c; the merge holds exactly the tested files\n',
    )
    assert.equal(r.status, 0)
  })

  it('exits 1 when the merge holds files the gate never tested', async () => {
    const { dir, merge } = repo(true)

    const r = await step(dir, merge)

    assert.equal(r.status, 1)
    assert.match(r.stderr, /holds other files than the gate tested/)
  })

  it('exits 1 for a commit that is not a merge commit', async () => {
    const { dir, feat } = repo(false)

    const r = await step(dir, feat)

    assert.equal(r.status, 1)
    assert.equal(
      r.stderr,
      `::error::deploy-guard.mjs: refusing to deploy: ${feat.slice(0, 7)} is not a merge commit with two parents in this checkout\n`,
    )
  })
})
