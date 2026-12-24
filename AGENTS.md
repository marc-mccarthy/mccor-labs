# McCarthy Labs

Created: 2026-10-05 · Last updated: 2026-12-24

The mccorlabs.com website: a static Next.js site with a small Lambda API behind it, hosted on AWS through Terraform, with DNS on Cloudflare. Every agent reads this file; `CLAUDE.md` imports it. Detail lives in [README.md](README.md) and `docs/`.

## Stack

- Site: Next.js 16 static export, TypeScript, in `app/web`.
- API: TypeScript Lambda handlers on Node 26 (`nodejs26.x`, arm64), bundled with esbuild, in `app/api`.
- Infra: Terraform 1.16.1 on AWS in `infra/`; `tflint` and `trivy` check it. Versions are pinned in `.mise.toml`.
- Node 26 is pinned in `.node-version`; pnpm is pinned by `packageManager` in `package.json`.
- Tests: vitest for unit tests, Playwright for end-to-end, StrykerJS for mutation testing, `terraform test` for infra.
- Settings: 1Password, read with `op run` from `app.prod.env` and `app.dev.env`, which hold only `op://` lines.

## Layout

- `app/web/`: the site. Source in `src/` (`app`, `components`, `content`, `lib`, `styles`), brand media in `public/media/brand/`.
- `app/api/`: the Lambda handlers (`src/`), the lab evals (`evals/`) and the build script (`scripts/build.mjs`).
- `infra/`: the main Terraform stack, `bootstrap/`, `modules/`, and `deploy.sh` for a laptop deploy.
- `scripts/`: shell helpers for CI and local runs, each with a `*.test.sh` beside it.
- `.github/workflows/ci.yml`: the whole pipeline. `eval.yml` runs the lab evals.
- `TODO.md`: open work, with the live lab design and plan below the list. Plans are in `docs/plans/`.

## Commands

- `pnpm deploy:local`: run the site on this machine.
- `pnpm build`: build the site with the prod settings; `APP_ENV=dev` picks the dev settings.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`: the static checks for the site and the API.
- `pnpm -F web exec vitest related <files> --run`: unit tests for changed files.
- `pnpm test:e2e`: the end-to-end suite. `test:e2e:smoke` and `test:a11y` are in `app/web`.
- `pnpm test:mutate`: mutation testing for the site and the API.
- `pnpm deploy:dev`, `pnpm deploy:prod`: apply the stack from this machine with admin keys and no plan guard. Normal deploys run in CI.

## Gotchas

- Two environments from one Terraform root ([README](README.md#environments)): a merge to `develop` deploys dev.mccorlabs.com, and a merge to `main` deploys mccorlabs.com. Tests run once, on the pull request into `develop`.
- This repo keeps no code comments. Add none (`//`, `/* */`, `#`, `<!-- -->`, JSDoc) and delete the ones you come across. Exempt: tool directives (shebang lines, `@vitest-environment`, `eslint-disable`, `use client`) and package.json `"//"` keys. Commented-out code: ask first. No lint rule backs this; review-only.
- Color values come only from the `@theme` block in `app/web/src/styles/globals.css`. Read it. Never type a hex, rgb(), hsl() or oklch() value from memory. Shaders take color through uniforms fed from those tokens. If no token fits, stop and report the gap; do not invent a color or pick the nearest.
- No text baked into images or SVG.
- Brand media under `app/web/public/` is tracked, so a clean checkout has it.
- A 1Password field that holds a short value such as `1` would blank every match in command output, so each `op run` whose output is read passes `--no-masking`.

## Antigravity (Gemini)

- Never edit `.git`. Never run git.
- Never call ask_question or wait for input. Decide, then end the reply with `Ruling: <decision> (cost if wrong: <cost>)`.
