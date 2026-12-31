import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const REPO = 'repos/{owner}/{repo}'
const SCANS = ['secret_scanning', 'secret_scanning_push_protection']
const NOT_ON_A_PRIVATE_REPO = 'Upgrade to GitHub Pro or make this repository public'

export function gh(cwd) {
  return (method, path, body) => {
    const input = body === undefined ? [] : ['--input', '-']
    const out = execFileSync('gh', ['api', '-X', method, path, ...input], {
      cwd,
      encoding: 'utf8',
      input: body === undefined ? '' : JSON.stringify(body),
      stdio: 'pipe',
    })
    return out === '' ? null : JSON.parse(out)
  }
}

export function holds(live, wanted) {
  if (Array.isArray(wanted))
    return (
      Array.isArray(live) &&
      live.length === wanted.length &&
      wanted.every((item) => live.some((other) => holds(other, item)))
    )
  if (wanted !== null && typeof wanted === 'object')
    return Object.entries(wanted).every(([key, value]) => holds(live?.[key], value))
  return live === wanted
}

function storedRules(api) {
  try {
    return api('GET', `${REPO}/rulesets`)
  } catch (error) {
    if (String(error.stderr).includes(NOT_ON_A_PRIVATE_REPO)) return null
    throw error
  }
}

function samePins(live, wanted) {
  const pins = (rule) =>
    rule.rules
      .filter(({ type }) => type === 'required_status_checks')
      .flatMap(({ parameters }) => parameters.required_status_checks)
      .map(({ context, integration_id: app }) => `${context} ${app ?? 'any'}`)
      .sort()
      .join()
  return pins(live) === pins(wanted)
}

export function ensureRules({ api, dir }) {
  const stored = storedRules(api)
  if (stored === null) return []
  const done = []
  const live = stored.map(({ id }) => api('GET', `${REPO}/rulesets/${id}`))
  for (const branch of ['develop', 'main']) {
    const wanted = JSON.parse(
      readFileSync(join(dir, `.github/settings/ruleset-${branch}.json`), 'utf8'),
    )
    const mine = live.find((rule) => rule.name === wanted.name)
    if (mine && holds(mine, wanted) && samePins(mine, wanted)) continue
    if (mine) api('PUT', `${REPO}/rulesets/${mine.id}`, wanted)
    else api('POST', `${REPO}/rulesets`, wanted)
    done.push(`${mine ? 'corrected' : 'created'} the GitHub rule for ${branch}`)
  }
  const scans = api('GET', REPO).security_and_analysis
  const off = SCANS.filter((name) => scans?.[name]?.status !== 'enabled')
  if (off.length > 0) {
    api('PATCH', REPO, {
      security_and_analysis: Object.fromEntries(
        off.map((name) => [name, { status: 'enabled' }]),
      ),
    })
    done.push(`turned on ${off.join(' and ')}`)
  }
  return done
}
