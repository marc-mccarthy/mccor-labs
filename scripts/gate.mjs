import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureRules, gh } from './github-rules.mjs'

const HIDDEN_FROM_THE_CHECKS = /^(GH_|GITHUB_|OP_|AWS_)/

export function refusal({ branch, sha, remoteSha, hasDevelop }) {
  if (['main', 'develop', 'HEAD'].includes(branch))
    return `run it on a feature branch, not ${branch}`
  if (!remoteSha) return `${branch} is not on GitHub; push it first`
  if (remoteSha !== sha)
    return `${branch} on GitHub is not at this commit; push or pull first`
  if (!hasDevelop) return 'develop has commits this branch lacks; merge origin/develop in'
  return null
}

export function checkEnv(env) {
  const kept = Object.entries(env).filter(([key]) => !HIDDEN_FROM_THE_CHECKS.test(key))
  return { ...Object.fromEntries(kept), CI: '1' }
}

export function gate({ dir, steps, api, env = process.env, now = Date.now }) {
  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()
  const answers = (...args) => {
    try {
      return { ok: true, out: git(...args) }
    } catch {
      return { ok: false, out: '' }
    }
  }
  git('fetch', '--quiet', '--prune', 'origin')
  const sha = git('rev-parse', 'HEAD')
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
  const refused = refusal({
    branch,
    sha,
    remoteSha: answers(
      'rev-parse',
      '--verify',
      '--quiet',
      `refs/remotes/origin/${branch}`,
    ).out,
    hasDevelop: answers('merge-base', '--is-ancestor', 'origin/develop', 'HEAD').ok,
  })
  if (refused) return { ok: false, message: `refused: ${refused}` }

  const started = now()
  const copy = mkdtempSync(join(tmpdir(), 'gate-'))
  try {
    const inCopy = (...args) =>
      execFileSync('git', ['-C', copy, ...args], { stdio: 'pipe' })
    inCopy('clone', '--quiet', '--no-checkout', dir, '.')
    inCopy(
      'update-ref',
      'refs/remotes/origin/develop',
      git('rev-parse', 'origin/develop'),
    )
    inCopy('checkout', '--quiet', '--detach', sha)
    const { status } = spawnSync(steps[0], steps.slice(1), {
      cwd: copy,
      env: checkEnv(env),
      stdio: 'inherit',
    })
    const ok = status === 0
    const description = `${ok ? 'passed' : 'failed'} locally in ${Math.round((now() - started) / 1000)}s`
    api('POST', `repos/{owner}/{repo}/statuses/${sha}`, {
      state: ok ? 'success' : 'failure',
      context: 'gate',
      description,
    })
    return { ok, message: `${description}, posted on ${sha.slice(0, 7)}` }
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, '..')
  const api = gh(dir)
  for (const line of ensureRules({ api, dir })) console.error(`gate: ${line}`)
  const { ok, message } = gate({ dir, steps: ['bash', 'scripts/gate.sh'], api })
  console.error(`gate: ${message}`)
  process.exit(ok ? 0 : 1)
}
