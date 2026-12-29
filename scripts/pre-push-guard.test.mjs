import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { refusedBranch } from './pre-push-guard.mjs'

const SCRIPT = join(import.meta.dirname, 'pre-push-guard.mjs')
const SHA = 'a'.repeat(40)
const line = (remote, local = 'refs/heads/feat/x') => `${local} ${SHA} ${remote} ${SHA}`

describe('refusedBranch', () => {
  for (const branch of ['main', 'develop']) {
    it(`names ${branch} when a line pushes to it`, () => {
      assert.equal(refusedBranch(`${line(`refs/heads/${branch}`)}\n`), branch)
    })
  }

  it('names the protected branch among other refs, wherever its line is', () => {
    assert.equal(
      refusedBranch(
        [
          line('refs/heads/feat/x'),
          line('refs/heads/develop'),
          line('refs/tags/v1'),
        ].join('\n'),
      ),
      'develop',
    )
  })

  for (const [what, stdin] of [
    ['a feature branch', line('refs/heads/feat/x')],
    ['a branch whose name only starts with main', line('refs/heads/main-menu')],
    ['a branch whose name only ends with develop', line('refs/heads/feat/develop')],
    ['a tag named main', line('refs/tags/main')],
    ['a note ref that ends in main', line('refs/notes/main')],
    [
      'a local main pushed to a feature branch',
      line('refs/heads/feat/x', 'refs/heads/main'),
    ],
    ['no refs at all', ''],
    ['a short line', 'refs/heads/main'],
  ]) {
    it(`lets through ${what}`, () => {
      assert.equal(refusedBranch(stdin), undefined)
    })
  }

  it('reads the remote ref past extra spaces and a carriage return', () => {
    assert.equal(
      refusedBranch(`  refs/heads/x   ${SHA}   refs/heads/main   ${SHA}\r\n`),
      'main',
    )
  })
})

describe('pre-push-guard.mjs as the hook', () => {
  const run = (stdin) =>
    spawnSync(process.execPath, [SCRIPT], { input: stdin, encoding: 'utf8' })

  it('exits 1 and says which branch it refused', () => {
    const r = run(`${line('refs/heads/main')}\n`)
    assert.equal(r.status, 1)
    assert.equal(
      r.stderr,
      'pre-push-guard.mjs: refusing a push to main; open a pull request instead\n',
    )
  })

  it('exits 0 and prints nothing for a feature branch', () => {
    const r = run(`${line('refs/heads/feat/x')}\n`)
    assert.equal(r.status, 0)
    assert.equal(r.stderr, '')
  })
})
