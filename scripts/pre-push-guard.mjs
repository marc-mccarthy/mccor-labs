import { readFileSync } from 'node:fs'

const PROTECTED = ['main', 'develop']

export function refusedBranch(stdin) {
  return stdin
    .split('\n')
    .map((line) => line.trim().split(/\s+/)[2] ?? '')
    .filter((ref) => ref.startsWith('refs/heads/'))
    .map((ref) => ref.slice('refs/heads/'.length))
    .find((branch) => PROTECTED.includes(branch))
}

if (import.meta.main) {
  const branch = refusedBranch(readFileSync(0, 'utf8'))
  if (branch) {
    console.error(
      `pre-push-guard.mjs: refusing a push to ${branch}; open a pull request instead`,
    )
    process.exit(1)
  }
}
