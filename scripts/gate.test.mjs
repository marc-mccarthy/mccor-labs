import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { checkEnv, gate, refusal } from './gate.mjs'

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'gate-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'work')
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.com',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.hooksPath=/dev/null',
        ...args,
      ],
      { cwd: existsSync(dir) ? dir : root, encoding: 'utf8', stdio: 'pipe' },
    ).trim()
  git('init', '-q', '--bare', 'origin.git')
  git('clone', '-q', 'origin.git', 'work')
  const write = (name, text) => writeFileSync(join(dir, name), text)
  const commit = (name, text) => {
    write(name, text)
    git('add', name)
    git('commit', '-q', '-m', name)
  }
  git('switch', '-q', '-c', 'develop')
  commit('app.txt', 'good')
  git('push', '-q', 'origin', 'develop')
  git('switch', '-q', '-c', 'feat/x')
  commit('new.txt', 'x')
  git('push', '-q', 'origin', 'feat/x')
  const posts = []
  const api = (...call) => posts.push(call)
  const clock = [0, 61_400]
  const run = (script) =>
    gate({ dir, steps: ['bash', '-c', script], api, now: () => clock.shift() ?? 0 })
  const pushFromElsewhere = () => {
    git('clone', '-q', '-b', 'develop', '../origin.git', '../elsewhere')
    const there = (...args) => git('-C', '../elsewhere', ...args)
    there('commit', '-q', '--allow-empty', '-m', 'elsewhere')
    there('push', '-q', 'origin', 'develop')
  }
  return {
    dir,
    git,
    write,
    commit,
    posts,
    run,
    pushFromElsewhere,
    sha: () => git('rev-parse', 'HEAD'),
  }
}

describe('refusal', () => {
  const fine = { branch: 'feat/x', sha: 'a', remoteSha: 'a', hasDevelop: true }

  it('lets a pushed, up-to-date feature branch through', () => {
    assert.equal(refusal(fine), null)
  })

  for (const [over, reason] of [
    [{ branch: 'main' }, 'run it on a feature branch, not main'],
    [{ branch: 'develop' }, 'run it on a feature branch, not develop'],
    [{ branch: 'HEAD' }, 'run it on a feature branch, not HEAD'],
    [{ remoteSha: '' }, 'feat/x is not on GitHub; push it first'],
    [{ remoteSha: 'b' }, 'feat/x on GitHub is not at this commit; push or pull first'],
    [
      { hasDevelop: false },
      'develop has commits this branch lacks; merge origin/develop in',
    ],
  ]) {
    it(`refuses ${JSON.stringify(over)}`, () => {
      assert.equal(refusal({ ...fine, ...over }), reason)
    })
  }
})

describe('checkEnv', () => {
  it('hides every sign-in from the checks and marks the run as CI', () => {
    assert.deepEqual(
      checkEnv({
        PATH: '/bin',
        GH_TOKEN: 'x',
        GITHUB_TOKEN: 'x',
        OP_SERVICE_ACCOUNT_TOKEN: 'x',
        AWS_PROFILE: 'x',
        MY_GH_THING: 'kept',
      }),
      { PATH: '/bin', MY_GH_THING: 'kept', CI: '1' },
    )
  })
})

describe('gate', () => {
  it('posts success on the commit when the checks pass', (t) => {
    const p = project(t)
    assert.deepEqual(p.run('test "$(cat app.txt)" = good && test "$CI" = 1'), {
      ok: true,
      message: `passed locally in 61s, posted on ${p.sha().slice(0, 7)}`,
    })
    assert.deepEqual(p.posts, [
      [
        'POST',
        `repos/{owner}/{repo}/statuses/${p.sha()}`,
        {
          state: 'success',
          context: 'gate',
          description: 'passed locally in 61s',
        },
      ],
    ])
  })

  it('posts failure on the commit when a check fails', (t) => {
    const p = project(t)
    p.commit('app.txt', 'broken')
    p.git('push', '-q', 'origin', 'feat/x')
    assert.deepEqual(p.run('test "$(cat app.txt)" = good'), {
      ok: false,
      message: `failed locally in 61s, posted on ${p.sha().slice(0, 7)}`,
    })
    assert.equal(p.posts[0][2].state, 'failure')
  })

  it('posts failure when the checks are killed', (t) => {
    const p = project(t)
    assert.equal(p.run('kill -9 $$').ok, false)
    assert.equal(p.posts[0][2].state, 'failure')
  })

  it('tests the commit, not what lies in the working folder', (t) => {
    const p = project(t)
    p.write('app.txt', 'edited, not committed')
    p.write('stray.txt', 'x')
    assert.equal(p.run('test "$(cat app.txt)" = good && test ! -e stray.txt').ok, true)
    assert.equal(existsSync(join(p.dir, 'stray.txt')), true)
  })

  it('compares with GitHub’s develop, not a stale local one', (t) => {
    const p = project(t)
    p.git('switch', '-q', 'develop')
    p.commit('later.txt', 'x')
    p.git('push', '-q', 'origin', 'develop')
    p.git('switch', '-q', 'feat/x')
    p.git('merge', '-q', '--no-edit', 'origin/develop')
    p.git('push', '-q', 'origin', 'feat/x')
    p.git('branch', '-q', '-f', 'develop', 'develop~1')
    assert.equal(
      p.run('test "$(git diff --name-only origin/develop HEAD)" = new.txt').ok,
      true,
    )
  })

  it('leaves no copy behind', (t) => {
    const p = project(t)
    const own = mkdtempSync(join(tmpdir(), 'gate-own-'))
    const before = process.env.TMPDIR
    process.env.TMPDIR = own
    t.after(() => {
      if (before === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = before
      rmSync(own, { recursive: true, force: true })
    })
    assert.equal(p.run('[[ "$PWD" == *gate-own-* ]]').ok, true)
    assert.deepEqual(readdirSync(own), [])
  })

  for (const [why, prepare, reason] of [
    [
      'the last commit is not pushed',
      (p) => p.commit('y.txt', 'y'),
      /push or pull first/,
    ],
    [
      'the branch is not on GitHub',
      (p) => p.git('switch', '-q', '-c', 'feat/new'),
      /not on GitHub; push it first/,
    ],
    ['it is run on develop', (p) => p.git('switch', '-q', 'develop'), /not develop/],
    [
      'develop moved on',
      (p) => {
        p.git('switch', '-q', 'develop')
        p.commit('z.txt', 'z')
        p.git('push', '-q', 'origin', 'develop')
        p.git('switch', '-q', 'feat/x')
      },
      /merge origin\/develop in/,
    ],
    [
      'someone else moved develop on and this folder has not seen it',
      (p) => p.pushFromElsewhere(),
      /merge origin\/develop in/,
    ],
  ]) {
    it(`refuses, runs nothing and posts nothing when ${why}`, (t) => {
      const p = project(t)
      prepare(p)
      const result = p.run('exit 1')
      assert.equal(result.ok, false)
      assert.match(result.message, /^refused: /)
      assert.match(result.message, reason)
      assert.deepEqual(p.posts, [])
    })
  }
})
