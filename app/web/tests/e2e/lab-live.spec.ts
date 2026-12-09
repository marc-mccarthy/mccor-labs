import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page, type Route } from '@playwright/test'

import {
  fillTemplate,
  labLive,
  presets,
  presetsCopy,
  stepLabel,
  verdictCopy,
} from '@/content/lab/copy'
import { classifyStep } from '@/content/lab/rubric'
import recordedArgueTrace from '@/content/lab/traces/argue-recorded.json' with { type: 'json' }
import recordedRaceTrace from '@/content/lab/traces/race-recorded.json' with { type: 'json' }

const PATH = '/lab/should-this-be-ai/'
const PRESET = presets[0]!
const RACE_TRIGGER = new RegExp(`^(${labLive.raceButton}|${labLive.racing})$`)
const EXAMPLES = [
  { input: 'I was charged twice for the March invoice.', expected: 'billing' },
  { input: 'I cannot log in to my account.', expected: 'account' },
] as const

const LIVE_RACE = { mode: 'live', runsLeft: 49, result: recordedRaceTrace.result }

test.skip(
  process.env.NEXT_PUBLIC_LAB_LIVE !== '1',
  'needs a build and run with NEXT_PUBLIC_LAB_LIVE=1',
)

type Reply = { status: number; body: unknown } | 'hang'

function liveLab(page: Page): Locator {
  return page.getByRole('region', { name: labLive.panelHeading })
}

function raceTrigger(page: Page): Locator {
  return liveLab(page).getByRole('button', { name: RACE_TRIGGER })
}

async function tabTo(page: Page, target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
  for (let i = 0; i < 120; i += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return
    await page.keyboard.press(key)
  }
  throw new Error(`Keyboard focus never reached ${target.toString()}`)
}

async function fulfil(route: Route, reply: Reply) {
  if (reply === 'hang') return
  await route.fulfill({
    status: reply.status,
    contentType: 'application/json',
    body: JSON.stringify(reply.body),
  })
}

async function mockLab(page: Page, kind: 'race' | 'argue', replies: Reply[]) {
  let calls = 0
  await page.route(`**/api/lab/${kind}`, async (route) => {
    expect(route.request().headers()['x-amz-content-sha256']).toMatch(/^[0-9a-f]{64}$/)
    const reply = replies[Math.min(calls, replies.length - 1)]!
    calls += 1
    await fulfil(route, reply)
  })
  return () => calls
}

async function loadPreset(page: Page) {
  await page
    .getByRole('button', {
      name: fillTemplate(presetsCopy.load, { preset: PRESET.title }),
    })
    .click()
}

async function fillExamples(page: Page, count: number) {
  const lab = liveLab(page)
  for (const [index, example] of EXAMPLES.slice(0, count).entries()) {
    await lab
      .getByLabel(labLive.exampleInputLabel(index + 1), { exact: true })
      .fill(example.input)
    await lab
      .getByLabel(labLive.exampleExpectedLabel(index + 1), { exact: true })
      .fill(example.expected)
  }
}

async function openReady(page: Page) {
  await page.goto(PATH)
  await loadPreset(page)
  await fillExamples(page, 2)
}

async function runRace(page: Page) {
  await raceTrigger(page).click()
}

async function expectLiveTable(page: Page) {
  const { model, program } = recordedRaceTrace.result
  const table = liveLab(page).getByRole('table')
  await expect(table).toContainText('of 5 correct')
  for (const lane of [model, program]) {
    await expect(
      table.getByRole('cell', { name: labLive.accuracy(lane.correct, lane.total) }),
    ).toBeVisible()
  }
}

async function expectTargets(page: Page) {
  const targets = liveLab(page).getByRole('button').filter({ visible: true })
  const count = await targets.count()
  expect(count).toBeGreaterThan(0)
  for (let i = 0; i < count; i += 1) {
    const target = targets.nth(i)
    const label = (await target.textContent()) ?? String(i)
    const box = await target.boundingBox()
    expect(box, label).not.toBeNull()
    expect(box!.width, label).toBeGreaterThanOrEqual(44)
    expect(box!.height, label).toBeGreaterThanOrEqual(44)
  }
}

test('live race shows the table, runs left and the status text', async ({ page }) => {
  await mockLab(page, 'race', [{ status: 200, body: LIVE_RACE }])
  await openReady(page)
  await runRace(page)
  await expectLiveTable(page)
  await expect(liveLab(page).getByText(labLive.runsLeft(49))).toBeVisible()
  await expect(page.locator('[data-lab-status]')).toHaveText(
    labLive.announceDone(labLive.raceHeading),
  )
})

test('live race keeps one status region on the page', async ({ page }) => {
  await mockLab(page, 'race', [{ status: 200, body: LIVE_RACE }])
  await openReady(page)
  await runRace(page)
  await expectLiveTable(page)
  await expect(page.locator('[role="status"]')).toHaveCount(1)
})

test('cap shows the recording with no runs-left line', async ({ page }) => {
  await mockLab(page, 'race', [
    {
      status: 200,
      body: {
        mode: 'recorded',
        reason: 'cap',
        recordedAt: recordedRaceTrace.recordedAt,
        runsLeft: 0,
        result: recordedRaceTrace.result,
      },
    },
  ])
  await openReady(page)
  await runRace(page)
  await expect(liveLab(page).getByText('live runs are used up for today')).toBeVisible()
  await expect(liveLab(page).getByText(/live runs left today/)).toHaveCount(0)
})

test('off shows the recording with live runs off', async ({ page }) => {
  await mockLab(page, 'race', [
    {
      status: 200,
      body: {
        mode: 'recorded',
        reason: 'off',
        recordedAt: recordedRaceTrace.recordedAt,
        runsLeft: null,
        result: recordedRaceTrace.result,
      },
    },
  ])
  await openReady(page)
  await runRace(page)
  await expect(liveLab(page).getByText('live runs are off')).toBeVisible()
})

test('blocked shows the safety filter text', async ({ page }) => {
  await mockLab(page, 'race', [
    { status: 200, body: { mode: 'blocked', stage: 'input', runsLeft: 48 } },
  ])
  await openReady(page)
  await runRace(page)
  await expect(liveLab(page).getByText(labLive.blocked)).toBeVisible()
})

test('a 503 shows an alert and Retry runs again from the trigger', async ({ page }) => {
  const calls = await mockLab(page, 'race', [
    { status: 503, body: { reason: 'busy' } },
    { status: 200, body: LIVE_RACE },
  ])
  await openReady(page)
  await runRace(page)
  const alert = liveLab(page).getByRole('alert')
  await expect(alert).toContainText(labLive.errorServer)
  const retry = alert.getByRole('button', { name: labLive.retry })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect(raceTrigger(page)).toBeFocused()
  await expectLiveTable(page)
  expect(calls()).toBe(2)
  await expect(raceTrigger(page)).toBeFocused()
})

test('a run with no answer after 20 seconds shows the timeout text', async ({ page }) => {
  await page.clock.install()
  let sent: () => void = () => undefined
  const requested = new Promise<void>((resolve) => {
    sent = resolve
  })
  await page.route('**/api/lab/race', () => {
    sent()
  })
  await openReady(page)
  await runRace(page)
  await requested
  await page.clock.fastForward(20_000)
  await expect(liveLab(page).getByText(labLive.errorTimeout)).toBeVisible()
})

test('argue live shows the badge, attribution and literal text', async ({ page }) => {
  const text = `${recordedArgueTrace.result.text} <b>bold</b>`
  await mockLab(page, 'argue', [
    {
      status: 200,
      body: { mode: 'live', runsLeft: 9, result: { ...recordedArgueTrace.result, text } },
    },
  ])
  await page.goto(PATH)
  await loadPreset(page)
  const lab = liveLab(page)
  await lab.getByRole('button', { name: labLive.argueButton }).click()
  const verdict = classifyStep(PRESET.steps[0]!.answers).verdict
  const badge = lab.getByText(verdictCopy[verdict].label, { exact: true })
  const shown = lab.getByText(text, { exact: true })
  await expect(badge).toBeVisible()
  await expect(lab.getByText(labLive.argueAttribution)).toBeVisible()
  await expect(shown).toBeVisible()
  await expect(lab.locator('b')).toHaveCount(0)
  expect(
    await badge.evaluate(
      (element, other) =>
        (element.compareDocumentPosition(other!) & Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
      await shown.elementHandle(),
    ),
  ).toBe(true)
})

test('the race trigger explains why it cannot run with one empty example', async ({
  page,
}) => {
  await page.goto(PATH)
  await loadPreset(page)
  await fillExamples(page, 1)
  const trigger = raceTrigger(page)
  await expect(trigger).toHaveAttribute('aria-disabled', 'true')
  await expect(trigger).toHaveAccessibleDescription(labLive.raceNeedsExamples)
})

test('live lab buttons are at least 44 by 44 px on the live and 503 states', async ({
  page,
}) => {
  await mockLab(page, 'race', [
    { status: 200, body: LIVE_RACE },
    { status: 503, body: { reason: 'busy' } },
  ])
  await openReady(page)
  await liveLab(page).getByRole('button', { name: labLive.addExample }).click()
  await expect(
    liveLab(page).getByRole('button', { name: labLive.removeExample(3) }),
  ).toBeVisible()
  await runRace(page)
  await expectLiveTable(page)
  await expectTargets(page)
  await runRace(page)
  await expect(liveLab(page).getByRole('button', { name: labLive.retry })).toBeVisible()
  await expectTargets(page)
})

test('the recorded race and argue runs show with no controls', async ({ page }) => {
  await page.goto(PATH)
  for (const name of [labLive.recordedHeading, labLive.recordedArgueHeading]) {
    const section = page.getByRole('region', { name })
    await expect(section).toBeVisible()
    await expect(section.getByText(labLive.recordedCost)).toBeVisible()
    await expect(section.getByRole('button')).toHaveCount(0)
  }
  await expect(
    page
      .getByRole('region', { name: labLive.recordedArgueHeading })
      .getByText(recordedArgueTrace.result.text),
  ).toBeVisible()
})

test.describe('live lab at 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the live race result has no axe violations', async ({ page }) => {
    await mockLab(page, 'race', [{ status: 200, body: LIVE_RACE }])
    await openReady(page)
    await runRace(page)
    await expectLiveTable(page)
    await page.waitForFunction(
      () => document.querySelector('[data-reveal="pending"]') === null,
    )
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([])
  })
})

test('the live lab works by keyboard and keeps focus on the race trigger', async ({
  page,
}) => {
  let release: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/lab/race', async (route) => {
    await held
    await fulfil(route, { status: 200, body: LIVE_RACE })
  })
  await page.goto(PATH)
  await loadPreset(page)
  const lab = liveLab(page)
  const picker = lab.getByLabel(labLive.stepPicker)
  await tabTo(page, picker)
  await page.keyboard.type(stepLabel(2, PRESET.steps[1]!.name))
  await expect(picker.locator('option:checked')).toHaveText(
    stepLabel(2, PRESET.steps[1]!.name),
  )
  for (const [index, example] of EXAMPLES.entries()) {
    await tabTo(
      page,
      lab.getByLabel(labLive.exampleInputLabel(index + 1), { exact: true }),
    )
    await page.keyboard.type(example.input)
    await tabTo(
      page,
      lab.getByLabel(labLive.exampleExpectedLabel(index + 1), { exact: true }),
    )
    await page.keyboard.type(example.expected)
  }
  const trigger = raceTrigger(page)
  await tabTo(page, trigger)
  await page.keyboard.press('Enter')
  await expect(trigger).toHaveText(labLive.racing)
  await expect(trigger).toBeFocused()
  release()
  await expectLiveTable(page)
  await expect(trigger).toHaveText(labLive.raceButton)
  await expect(trigger).toBeFocused()
})
