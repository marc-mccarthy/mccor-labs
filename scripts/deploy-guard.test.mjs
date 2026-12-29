import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { findPull, gateVerdict, guard, onBranch, treeVerdict } from './deploy-guard.mjs'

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
const run = (over = {}) => ({
  name: 'gate',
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
  it('passes a completed, successful gate', () => {
    assert.deepEqual(gateVerdict([run()], HEAD), { ok: true })
  })

  for (const [why, runs] of [
    ['no check ran', []],
    ['only other checks ran', [run({ name: 'test' })]],
  ]) {
    it(`refuses when ${why}`, () => {
      assert.deepEqual(gateVerdict(runs, HEAD), {
        ok: false,
        reason: 'no gate check ran on f0e1d2c',
      })
    })
  }

  for (const [shown, latest] of [
    ['failure', run({ conclusion: 'failure' })],
    ['skipped', run({ conclusion: 'skipped' })],
    ['in_progress', run({ status: 'in_progress', conclusion: null })],
    ['success', run({ status: 'in_progress' })],
  ]) {
    it(`refuses a gate that is ${shown} (${latest.status})`, () => {
      assert.deepEqual(gateVerdict([latest], HEAD), {
        ok: false,
        reason: `the gate check on f0e1d2c is ${shown}, not success`,
      })
    })
  }

  it('judges the named check when given one', () => {
    assert.deepEqual(gateVerdict([run()], HEAD, 'deploy'), {
      ok: false,
      reason: 'no deploy check ran on f0e1d2c',
    })
    assert.deepEqual(gateVerdict([run({ name: 'deploy' })], HEAD, 'deploy'), { ok: true })
  })

  it('goes by the newest run, whichever order they come in', () => {
    const old = run({
      conclusion: 'failure',
      started_at: '2026-12-28T08:00:00Z',
    })
    const fresh = run({ started_at: '2026-12-28T09:30:00Z' })
    assert.deepEqual(gateVerdict([old, fresh], HEAD), { ok: true })
    assert.deepEqual(gateVerdict([fresh, old], HEAD), { ok: true })
    const failedLater = run({
      conclusion: 'failure',
      started_at: '2026-12-28T10:00:00Z',
    })
    assert.equal(gateVerdict([failedLater, fresh], HEAD).ok, false)
    assert.equal(gateVerdict([fresh, failedLater], HEAD).ok, false)
  })

  it('ignores a newer run of another check', () => {
    assert.deepEqual(
      gateVerdict(
        [
          run(),
          run({
            name: 'test',
            conclusion: 'failure',
            started_at: '2026-12-28T11:00:00Z',
          }),
        ],
        HEAD,
      ),
      { ok: true },
    )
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

  it('needs no second test run when the merge holds exactly the tested files', () => {
    const { asked, run: runGit } = git({
      [`${SHA}^{tree}`]: 't1',
      [`${SHA}^2^{tree}`]: 't1',
    })

    assert.deepEqual(treeVerdict(runGit, SHA), { ok: true, retest: false })
    assert.deepEqual(asked, [`rev-parse ${SHA}^{tree}`, `rev-parse ${SHA}^2^{tree}`])
  })

  it('asks for a second test run when the merge changed the files', () => {
    const { run: runGit } = git({ [`${SHA}^{tree}`]: 't1', [`${SHA}^2^{tree}`]: 't2' })

    assert.deepEqual(treeVerdict(runGit, SHA), { ok: true, retest: true })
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

  it('asks for the commit’s pull requests, then the gate check on the pull request’s head, and passes', async () => {
    const { calls, fetch } = github({
      [`commits/${SHA}/pulls`]: [pull()],
      [`commits/${HEAD}/check-runs`]: { check_runs: [run()] },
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
        `https://api.github.com/repos/${REPO}/commits/${HEAD}/check-runs?check_name=gate&per_page=100`,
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
      'check-runs': { check_runs: [run()] },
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
      'check-runs': { check_runs: [run()] },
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
      'check-runs': { check_runs: [run()] },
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
      'check-runs': { check_runs: [run()] },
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
      'check-runs': { check_runs: [run({ conclusion: 'failure' })] },
    })

    assert.deepEqual(await guard({ env: ENV, fetch }), {
      ok: false,
      reason: 'the gate check on f0e1d2c is failure, not success',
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
    const MAIN = { ...ENV, GITHUB_REF_NAME: 'main' }
    const release = intoMain({ ref: 'develop', sha: HEAD, repo: { full_name: REPO } })
    const deployed = (over) => run({ name: 'deploy', ...over })

    it('asks for the gate check, then the deploy check on develop’s commit, and passes', async () => {
      const { calls, fetch } = github({
        pulls: [release],
        'check_name=gate': { check_runs: [run()] },
        'check_name=deploy': { check_runs: [deployed()] },
      })

      assert.deepEqual(await guard({ env: MAIN, fetch }), {
        ok: true,
        sha: SHA,
        message: 'pull request #7 into main, gate and deploy passed on f0e1d2c',
      })
      assert.deepEqual(
        calls.slice(2).map((call) => call.url),
        [
          `https://api.github.com/repos/${REPO}/commits/${HEAD}/check-runs?check_name=gate&per_page=100`,
          `https://api.github.com/repos/${REPO}/commits/${HEAD}/check-runs?check_name=deploy&per_page=100`,
        ],
      )
    })

    for (const [why, runs, reason] of [
      ['dev never deployed it', [], 'no deploy check ran on f0e1d2c'],
      [
        'the dev deploy was skipped',
        [deployed({ conclusion: 'skipped' })],
        'the deploy check on f0e1d2c is skipped, not success',
      ],
      [
        'the dev deploy failed',
        [deployed({ conclusion: 'failure' })],
        'the deploy check on f0e1d2c is failure, not success',
      ],
    ]) {
      it(`refuses when ${why}`, async () => {
        const { fetch } = github({
          pulls: [release],
          'check_name=gate': { check_runs: [run()] },
          'check_name=deploy': { check_runs: runs },
        })

        assert.deepEqual(await guard({ env: MAIN, fetch }), { ok: false, reason })
      })
    }

    it('refuses a failed gate before it asks about the deploy', async () => {
      const { calls, fetch } = github({
        pulls: [release],
        'check_name=gate': { check_runs: [run({ conclusion: 'failure' })] },
        'check_name=deploy': { check_runs: [deployed()] },
      })

      assert.equal((await guard({ env: MAIN, fetch })).ok, false)
      assert.equal(calls.length, 3)
    })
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
    const tree = changeOnMerge
      ? git('mktree', '--missing', '--batch').length === 0 &&
        git('hash-object', '-t', 'tree', '-w', '--stdin')
      : null
    git('commit', '-q', '--allow-empty', '-m', 'merge')
    return { dir, feat, merge: git('rev-parse', 'HEAD'), tree }
  }

  async function step(cwd, sha) {
    const server = createServer((request, response) => {
      response.setHeader('content-type', 'application/json')
      const body = request.url.includes('/pulls')
        ? [pull({ merge_commit_sha: sha })]
        : request.url.includes('/compare/')
          ? { status: 'identical' }
          : { check_runs: [run()] }
      response.end(JSON.stringify(body))
    }).listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const output = join(cwd, 'github-output')
    const child = spawn(process.execPath, [SCRIPT], {
      cwd,
      env: {
        PATH: process.env.PATH,
        GITHUB_REPOSITORY: REPO,
        GITHUB_SHA: sha,
        GITHUB_REF_NAME: 'develop',
        GITHUB_TOKEN: 'synthetic-token',
        GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
        GITHUB_OUTPUT: output,
      },
    })
    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    const status = await new Promise((resolve) => child.once('close', resolve))
    server.close()
    let written = ''
    try {
      written = readFileSync(output, 'utf8')
    } catch {}
    rmSync(cwd, { recursive: true, force: true })
    return { status, stderr, written }
  }

  it('exits 0, says which pull request let the deploy through and that no second test run is needed', async () => {
    const { dir, merge } = repo(false)

    const r = await step(dir, merge)

    assert.equal(
      r.stderr,
      'deploy-guard.mjs: pull request #7 into develop, gate passed on f0e1d2c; the merge holds exactly the tested files\n',
    )
    assert.equal(r.status, 0)
    assert.equal(r.written, 'retest=false\n')
  })

  it('exits 1 for a commit that is not a merge commit', async () => {
    const { dir, feat } = repo(false)

    const r = await step(dir, feat)

    assert.equal(r.status, 1)
    assert.equal(
      r.stderr,
      `::error::deploy-guard.mjs: refusing to deploy: ${feat.slice(0, 7)} is not a merge commit with two parents in this checkout\n`,
    )
    assert.equal(r.written, '')
  })
})
