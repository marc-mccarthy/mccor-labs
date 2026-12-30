import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

const GATE = 'gate'
const DEPLOY = 'deploy'
const short = (sha) => sha.slice(0, 7)

export function findPull({ sha, branch, pulls }) {
  const pull = pulls.find(
    (p) => p.merged_at && p.merge_commit_sha === sha && p.base.ref === branch,
  )
  if (!pull)
    return {
      ok: false,
      reason: `${short(sha)} is not the merge commit of a pull request into ${branch}`,
    }
  if (
    branch === 'main' &&
    (pull.head.ref !== 'develop' ||
      pull.head.repo?.full_name !== pull.base.repo.full_name)
  ) {
    return {
      ok: false,
      reason: `pull request #${pull.number} into main comes from ${pull.head.ref}, not from this repo's develop`,
    }
  }
  return { ok: true, pull }
}

export function gateVerdict(checkRuns, headSha, name = GATE) {
  const runs = checkRuns
    .filter((run) => run.name === name)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
  if (runs.length === 0)
    return { ok: false, reason: `no ${name} check ran on ${short(headSha)}` }
  const [latest] = runs
  if (latest.status !== 'completed' || latest.conclusion !== 'success') {
    return {
      ok: false,
      reason: `the ${name} check on ${short(headSha)} is ${latest.conclusion ?? latest.status}, not success`,
    }
  }
  return { ok: true }
}

export function onBranch(status, sha, branch) {
  if (status === 'ahead' || status === 'identical') return { ok: true }
  return { ok: false, reason: `${short(sha)} is not on ${branch}` }
}

export function treeVerdict(git, sha) {
  let merged
  let tested
  try {
    merged = git(['rev-parse', `${sha}^{tree}`])
    tested = git(['rev-parse', `${sha}^2^{tree}`])
  } catch {
    return {
      ok: false,
      reason: `${short(sha)} is not a merge commit with two parents in this checkout`,
    }
  }
  return { ok: true, retest: merged !== tested }
}

export async function guard({ env, fetch }) {
  const sha = env.DEPLOY_SHA || env.GITHUB_SHA
  const { GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch, GITHUB_TOKEN: token } = env
  const absent = [
    'GITHUB_REPOSITORY',
    'GITHUB_SHA',
    'GITHUB_REF_NAME',
    'GITHUB_TOKEN',
  ].filter((key) => (key === 'GITHUB_SHA' ? !sha : !env[key]))
  if (absent.length) return { ok: false, reason: `not set: ${absent.join(', ')}` }
  const api = env.GITHUB_API_URL || 'https://api.github.com'
  const get = async (path) => {
    const response = await fetch(`${api}/repos/${repo}/${path}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    })
    if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`)
    return response.json()
  }
  const found = findPull({
    sha,
    branch,
    pulls: await get(`commits/${sha}/pulls?per_page=100`),
  })
  if (!found.ok) return found
  const { status } = await get(`compare/${sha}...${branch}`)
  const placed = onBranch(status, sha, branch)
  if (!placed.ok) return placed
  const headSha = found.pull.head.sha
  const names = branch === 'main' ? [GATE, DEPLOY] : [GATE]
  for (const name of names) {
    const { check_runs: checkRuns } = await get(
      `commits/${headSha}/check-runs?check_name=${name}&per_page=100`,
    )
    const verdict = gateVerdict(checkRuns, headSha, name)
    if (!verdict.ok) return verdict
  }
  return {
    ok: true,
    sha,
    message: `pull request #${found.pull.number} into ${branch}, ${names.join(' and ')} passed on ${short(headSha)}`,
  }
}

if (import.meta.main) {
  const refuse = (reason) => {
    console.error(`::error::deploy-guard.mjs: refusing to deploy: ${reason}`)
    process.exit(1)
  }
  const result = await guard({ env: process.env, fetch })
  if (!result.ok) refuse(result.reason)
  const tree = treeVerdict(
    (args) => execFileSync('git', args, { encoding: 'utf8', stdio: 'pipe' }).trim(),
    result.sha,
  )
  if (!tree.ok) refuse(tree.reason)
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `retest=${tree.retest}\n`)
  console.error(
    `deploy-guard.mjs: ${result.message}; ${tree.retest ? 'the merge changed the tested files, so the checks run again' : 'the merge holds exactly the tested files'}`,
  )
}
