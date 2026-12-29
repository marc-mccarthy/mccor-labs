const GATE = 'gate'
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

export function gateVerdict(checkRuns, headSha) {
  const runs = checkRuns
    .filter((run) => run.name === GATE)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))
  if (runs.length === 0)
    return { ok: false, reason: `no ${GATE} check ran on ${short(headSha)}` }
  const [latest] = runs
  if (latest.status !== 'completed' || latest.conclusion !== 'success') {
    return {
      ok: false,
      reason: `the ${GATE} check on ${short(headSha)} is ${latest.conclusion ?? latest.status}, not success`,
    }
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
  const found = findPull({
    sha,
    branch,
    pulls: await get(`commits/${sha}/pulls?per_page=100`),
  })
  if (!found.ok) return found
  const headSha = found.pull.head.sha
  const { check_runs: checkRuns } = await get(
    `commits/${headSha}/check-runs?check_name=${GATE}&per_page=100`,
  )
  const gate = gateVerdict(checkRuns, headSha)
  if (!gate.ok) return gate
  return {
    ok: true,
    message: `pull request #${found.pull.number} into ${branch}, ${GATE} passed on ${short(headSha)}`,
  }
}

if (import.meta.main) {
  const result = await guard({ env: process.env, fetch })
  if (!result.ok) {
    console.error(`::error::deploy-guard.mjs: refusing to deploy: ${result.reason}`)
    process.exit(1)
  }
  console.error(`deploy-guard.mjs: ${result.message}`)
}
