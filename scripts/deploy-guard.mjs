import { execFileSync } from 'node:child_process'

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

export function gateVerdict(statuses, headSha, owner) {
  const [latest] = statuses
    .filter((status) => status.context === GATE)
    .sort((a, b) => b.id - a.id)
  if (!latest) return { ok: false, reason: `no gate result on ${short(headSha)}` }
  if (latest.creator?.login !== owner)
    return {
      ok: false,
      reason: `the gate result on ${short(headSha)} was posted by ${latest.creator?.login ?? 'nobody'}, not ${owner}`,
    }
  if (latest.state !== 'success')
    return {
      ok: false,
      reason: `the gate result on ${short(headSha)} is ${latest.state}, not success`,
    }
  return { ok: true }
}

export function deployVerdict(checkRuns, headSha) {
  const [latest] = checkRuns
    .filter((run) => run.name === DEPLOY)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
  if (!latest) return { ok: false, reason: `no deploy check ran on ${short(headSha)}` }
  if (latest.status !== 'completed' || latest.conclusion !== 'success')
    return {
      ok: false,
      reason: `the deploy check on ${short(headSha)} is ${latest.conclusion ?? latest.status}, not success`,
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
  if (merged !== tested)
    return {
      ok: false,
      reason: `${short(sha)} holds other files than the gate tested; merge develop into a branch, run pnpm gate and merge that`,
    }
  return { ok: true }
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
  const mergedInto = async (target, commit) =>
    findPull({
      sha: commit,
      branch: target,
      pulls: await get(`commits/${commit}/pulls?per_page=100`),
    })
  const gated = async (pull) =>
    gateVerdict(
      await get(`commits/${pull.head.sha}/statuses?per_page=100`),
      pull.head.sha,
      repo.split('/')[0],
    )
  const found = await mergedInto(branch, sha)
  if (!found.ok) return found
  const { status } = await get(`compare/${sha}...${branch}`)
  const placed = onBranch(status, sha, branch)
  if (!placed.ok) return placed
  const { number, head } = found.pull
  const pass = (message) => ({
    ok: true,
    sha,
    message: `pull request #${number} into ${branch}, ${message}`,
  })
  if (branch !== 'main') {
    const verdict = await gated(found.pull)
    return verdict.ok ? pass(`gate passed on ${short(head.sha)}`) : verdict
  }
  const onDev = await mergedInto('develop', head.sha)
  if (!onDev.ok) return onDev
  const verdict = await gated(onDev.pull)
  if (!verdict.ok) return verdict
  const { check_runs: checkRuns } = await get(
    `commits/${head.sha}/check-runs?check_name=${DEPLOY}&per_page=100`,
  )
  const deployed = deployVerdict(checkRuns, head.sha)
  return deployed.ok
    ? pass(
        `gate passed on ${short(onDev.pull.head.sha)} and dev deployed ${short(head.sha)}`,
      )
    : deployed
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
  console.error(
    `deploy-guard.mjs: ${result.message}; the merge holds exactly the tested files`,
  )
}
