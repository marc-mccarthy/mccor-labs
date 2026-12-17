import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { type Browser, chromium, firefox, webkit } from '@playwright/test'
import {
  CLIENTS,
  type Engine,
  type Scheme,
  framePage,
  reportPage,
  rewriteAssets,
  shotName,
} from './preview-page'
import { type Person, readTeam, readTokens, requireToken } from './signature'

const WEB = join(import.meta.dirname, '..', '..')
const ASSET_BASE = 'https://mccorlabs.com/sig/framed'
const ASSET_DIR = join(WEB, 'public', 'sig', 'framed')
const OUT_DIR = join(WEB, '.signature-preview')
const SCHEMES: readonly Scheme[] = ['light', 'dark']
const ENGINES = { chromium, webkit, firefox }

async function shoot(browser: Browser, html: string, pagePath: string, png: string) {
  writeFileSync(pagePath, html)
  const page = await browser.newPage({ deviceScaleFactor: 2 })
  await page.goto(pathToFileURL(pagePath).href)
  await page.waitForLoadState('networkidle')
  await page.locator('#frame').screenshot({ path: png })
  await page.close()
}

function readSignature(person: Person): string {
  const raw = readFileSync(join(ASSET_DIR, `${person.slug}.html`), 'utf8')
  return rewriteAssets(raw, ASSET_BASE, ASSET_DIR)
}

async function shootEngine(engine: Engine, people: Person[]): Promise<void> {
  const clients = CLIENTS.filter((client) => client.engine === engine)
  if (clients.length === 0) return
  const browser = await ENGINES[engine].launch()
  for (const person of people) {
    const signature = readSignature(person)
    for (const client of clients)
      for (const scheme of SCHEMES)
        await shoot(
          browser,
          framePage(signature, client, scheme),
          join(OUT_DIR, 'pages', `${person.slug}-${client.slug}-${scheme}.html`),
          join(OUT_DIR, shotName(person.slug, client, scheme)),
        )
  }
  await browser.close()
}

async function main(): Promise<void> {
  const people = readTeam(process.env)
  const tokens = readTokens(
    readFileSync(join(WEB, 'src', 'styles', 'globals.css'), 'utf8'),
  )
  const palette = {
    page: requireToken(tokens, 'text'),
    ink: requireToken(tokens, 'base'),
    muted: requireToken(tokens, 'border-strong'),
  }
  rmSync(OUT_DIR, { recursive: true, force: true })
  mkdirSync(join(OUT_DIR, 'pages'), { recursive: true })
  for (const engine of Object.keys(ENGINES) as Engine[]) await shootEngine(engine, people)
  const report = join(OUT_DIR, 'index.html')
  writeFileSync(report, reportPage(people, palette))
  console.log(`report: ${report}`)
  execFileSync('open', [report])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
