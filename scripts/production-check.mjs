import { execFile } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const DAY_MS = 86_400_000
const TOKEN_WARNING_DAYS = 14
export const SITE = 'mccorlabs.com'
export const JOB_LATE_AFTER_DAYS = { digest: 8 }

export function jobProblems(jobs, now, limits = JOB_LATE_AFTER_DAYS) {
  return Object.entries(limits).flatMap(([name, days]) => {
    const finished = jobs?.[name]
    const at = typeof finished === 'string' ? Date.parse(finished) : NaN
    if (Number.isNaN(at)) return [`the ${name} job has never finished`]
    if (now - at > days * DAY_MS)
      return [`the ${name} job last finished ${finished}, more than ${days} days ago`]
    return []
  })
}

export function statusProblems(status, now, limits = JOB_LATE_AFTER_DAYS) {
  if (status === null || typeof status !== 'object' || Array.isArray(status))
    return ['/status did not return a status object']
  const stores = Object.entries(status.stores ?? {})
    .filter(([, state]) => state !== 'ok')
    .map(([name, state]) => `the ${name} store answers ${state}`)
  const notOk = status.ok !== true && stores.length === 0 ? ['/status is not ok'] : []
  return [...stores, ...notOk, ...jobProblems(status.jobs, now, limits)]
}

export function tokenProblems(expires, now) {
  if (!expires) return []
  const at = Date.parse(expires)
  if (Number.isNaN(at)) return [`OP_TOKEN_EXPIRES is not a date: ${expires}`]
  if (at - now > TOKEN_WARNING_DAYS * DAY_MS) return []
  return [`the 1Password CI token expires on ${expires}; run op_repo_token again`]
}

export function runSmoke(
  script = fileURLToPath(new URL('smoke.sh', import.meta.url)),
  env = process.env,
) {
  const settings = {
    ...env,
    DOMAIN_NAME: SITE,
    BASIC_AUTH_USER: '',
    BASIC_AUTH_PASSWORD: '',
    SMOKE_ATTEMPTS: '3',
  }
  return new Promise((resolve) => {
    execFile('bash', [script], { env: settings }, (error, _stdout, stderr) => {
      if (!error) return resolve('')
      const said = stderr.trim().split('\n').at(-1).replace('::error::', '')
      resolve(said || error.message)
    })
  })
}

export async function check({ env, now, smoke, fetch }) {
  const problems = []
  const failed = await smoke()
  if (failed) problems.push(`the live check failed: ${failed}`)
  try {
    const response = await fetch(`https://${SITE}/status`)
    problems.push(...statusProblems(await response.json(), now))
  } catch (error) {
    problems.push(`/status could not be read: ${error.message}`)
  }
  return [...problems, ...tokenProblems(env.EXPIRES, now)]
}

export function writeReport(path, problems) {
  if (problems.length === 0) return 0
  const lines = problems.map((problem) => `- ${problem}\n`).join('')
  writeFileSync(path, lines)
  console.error(lines)
  return 1
}

if (import.meta.main) {
  const report = process.argv[2]
  if (!report) {
    console.error('usage: production-check.mjs <report file>')
    process.exit(2)
  }
  const problems = await check({
    env: process.env,
    now: Date.now(),
    smoke: runSmoke,
    fetch,
  })
  process.exit(writeReport(report, problems))
}
