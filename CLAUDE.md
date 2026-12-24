@AGENTS.md

# McCarthy Labs

Next.js 16 static export (app/web), Terraform (infra/), brand media (app/web/public/media/brand/). Antigravity (agy) is a second agent for assets and diff review.

Two environments from one Terraform root ([README](README.md#environments)): a merge to `develop` deploys dev.mccorlabs.com; a merge to `main` deploys mccorlabs.com.

## Code

- This repo keeps no code comments: delete the ones you come across. Exempt: tool directives (`@vitest-environment`, `eslint-disable`, `use client`) and package.json `"//"` keys. Commented-out code: ask first. No lint rule backs this; review-only.
- Tests for changed files: `pnpm -F web exec vitest related <files> --run`. The e2e scripts are `test:e2e`, `test:e2e:smoke` and `test:a11y`; CI runs them on pull requests.
- Open work is listed in the root `TODO.md`, with the live lab design and plan below the list.

## Media

Brand media under app/web/public/ is tracked, so a clean checkout has it.
