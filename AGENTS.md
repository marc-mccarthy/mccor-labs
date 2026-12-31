# McCor Labs

Created: 2026-10-05 · Last updated: 2026-12-31

## Commands

- `pnpm install`: install. Its `prepare` script installs the git hooks.
- `pnpm test`: the unit tests for the site and the API, once. `pnpm -F web test:run` and `pnpm -F api test:run` run one of them. `pnpm test:watch` watches the site's. `pnpm test:coverage` reports coverage for both.
- `pnpm -F web exec vitest run <file>`: one test file. Use `-F api` for an API test.
- `pnpm -F web exec vitest related <files> --run`: unit tests for changed files.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`: the static checks for the site and the API.
- `pnpm check`: the format check, lint, typecheck and unit tests in one run. The push hook runs it.
- `pnpm gate`: every check, in a clean copy of the pushed commit; posts the result on GitHub. `/merge-to-main` runs it.
- `pnpm test:e2e`: the end-to-end suite. `pnpm -F web test:e2e:smoke` and `pnpm -F web test:a11y` run parts of it.
- `pnpm test:mutate`: mutation testing for the site and the API.
- `bash scripts/<name>.test.sh`: one shell test. `bash infra/tests/publish-guard.test.sh` tests the publish guard.
- `node --test scripts/`: the tests for the gate, the guard scripts and the production check. `node --test infra/modules/static_site/tests/viewer_request.test.ts` tests the CloudFront viewer function; `pnpm test` runs both. `node --test scripts/<name>.test.mjs` runs one.
- `pnpm deploy:local`: run the site on this machine, with the dev settings.
- `pnpm logs:dev`, `pnpm logs:prod`: tail the five Lambda logs of that copy, from the last 10 minutes on.
- `pnpm smoke:dev`, `pnpm smoke:prod`: check the live site of that copy; changes nothing. `bash scripts/smoke.test.sh` tests the script.
- `pnpm rollback:dev`, `pnpm rollback:prod`: start a deploy of the merge before the newest one on that branch. `bash scripts/rollback.sh <branch> <sha>` names the commit.
- `pnpm build`: build the site with the prod settings; `APP_ENV=dev` picks the dev settings.

## Conventions

- This repo keeps no code comments. Add none (`//`, `/* */`, `#`, `<!-- -->`, JSDoc) and delete the ones you come across. Exempt: tool directives (shebang lines, `@vitest-environment`, `eslint-disable`, `use client`) and package.json `"//"` keys. Commented-out code: ask first. No lint rule backs this; review-only.
- Color values come only from the `@theme` block in `app/web/src/styles/globals.css`. Read it. Never type a hex, rgb(), hsl() or oklch() value from memory. Shaders take color through uniforms fed from those tokens. If no token fits, stop and report the gap; do not invent a color or pick the nearest.
- No text baked into images or SVG.
- Antigravity (Gemini): never edit `.git` and never run git. Never call ask_question or wait for input; decide, then end the reply with `Ruling: <decision> (cost if wrong: <cost>)`.

## Gotchas

- `pnpm -F web test` and `pnpm -F api test` start vitest in watch mode and do not exit. Use `pnpm test` or the `test:run` scripts.
- `pnpm deploy:dev` and `pnpm deploy:prod` apply the stack from this machine with admin keys and no plan guard. Normal deploys run in CI.
- A 1Password field that holds a short value such as `1` would blank every match in command output, so each `op run` whose output is read passes `--no-masking`.
