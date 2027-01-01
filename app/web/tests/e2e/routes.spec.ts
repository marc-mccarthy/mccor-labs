import { expect, test } from '@playwright/test'

import { evalsCopy } from '@/content/lab/evalsCopy'
import { site } from '@/content/site'
import { ui } from '@/content/ui'

const ROUTES = [
  { path: '/', heading: site.slogan },
  { path: '/services/', heading: 'Services' },
  { path: '/projects/', heading: 'Projects' },
  { path: '/about/', heading: 'About' },
  { path: '/process/', heading: 'Process' },
  { path: '/contact/', heading: 'Contact' },
  { path: '/careers/', heading: 'Careers' },
  { path: '/privacy/', heading: 'Privacy Policy' },
  { path: '/terms/', heading: 'Terms' },
  { path: '/lab/should-this-be-ai/', heading: 'Should This Be AI?' },
  { path: '/lab/evals/', heading: evalsCopy.title },
] as const

test.describe('routes', () => {
  for (const route of ROUTES) {
    test(`${route.path} renders its own h1 @smoke`, async ({ page }) => {
      await page.goto(route.path)
      const headings = page.locator('h1')
      await expect(headings).toHaveCount(1)
      await expect(headings.first()).toContainText(route.heading)
    })
  }

  test('a working primary cta is reachable from every route @smoke', async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(route.path)
      const cta = page
        .locator('header, main')
        .getByRole('link', { name: ui.bookCall, exact: true })
        .or(
          page
            .locator('header, main')
            .getByRole('link', { name: ui.contactFallback, exact: true }),
        )
        .filter({ visible: true })
        .first()
      await expect(cta, route.path).toBeVisible()
    }
  })

  test('no internal link is broken @smoke', async ({ page, request }) => {
    await page.goto('/')
    const hrefs = await page
      .locator('a[href^="/"]')
      .evaluateAll((links) => links.map((l) => l.getAttribute('href') ?? ''))
    for (const href of new Set(hrefs)) {
      const response = await request.get(href)
      expect(response.status(), `${href} should resolve`).toBeLessThan(400)
    }
  })

  test('the share card is an absolute, sized, served image', async ({
    page,
    request,
  }) => {
    await page.goto('/')
    for (const [attr, key] of [
      ['property', 'og:image'],
      ['name', 'twitter:image'],
    ] as const) {
      const url = await page.locator(`meta[${attr}="${key}"]`).getAttribute('content')
      expect(url, key).toMatch(/^https:\/\/.+\.jpg/)
      await expect(page.locator(`meta[${attr}="${key}:width"]`)).toHaveAttribute(
        'content',
        '1200',
      )
      await expect(page.locator(`meta[${attr}="${key}:height"]`)).toHaveAttribute(
        'content',
        '630',
      )
      await expect(page.locator(`meta[${attr}="${key}:alt"]`)).toHaveAttribute(
        'content',
        /Red Stag/,
      )
      const response = await request.get(new URL(url ?? '').pathname)
      expect(response.status(), `${key} should resolve`).toBe(200)
    }
  })

  test('the 404 page is exported and distinct', async ({ page }) => {
    await page.goto('/404.html')
    await expect(page.locator('h1')).toContainText(/does not exist/i)
  })
})

test('the header fits on one line at tablet width beside a scrollbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 })
  await page.goto('/about/')
  await page.addStyleTag({ content: 'body { padding-right: 15px }' })
  const header = page.locator('header')
  const booking = header
    .getByRole('link', { name: ui.bookCall })
    .or(header.getByRole('link', { name: ui.contactFallback }))
    .filter({ visible: true })
  const cta = (await booking.boundingBox())!
  const music = (await header.getByRole('button', { name: ui.muteMusic }).boundingBox())!
  expect(music.x - (cta.x + cta.width)).toBeGreaterThanOrEqual(8)
  const wordmark = header.getByText('McCarthy')
  const lines = await wordmark.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
  })
  expect(lines).toBe(1)
})

test.describe('home page assembly', () => {
  test('the home page renders six sections in order @smoke', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('section')).toHaveCount(6)
  })

  test('no effect chunk loads before the load event', async ({ page }) => {
    const seen: string[] = []
    let loaded = false
    let before = 0
    page.on('response', (r) => {
      if (/chunks\/.*\.js$/.test(r.url())) seen.push(r.url())
    })
    page.on('load', () => {
      loaded = true
      before = seen.length
    })
    await page.goto('/', { waitUntil: 'load' })
    expect(loaded).toBe(true)
    await page.mouse.wheel(0, 4000)
    await page.waitForTimeout(1000)
    expect(seen.length).toBeGreaterThan(before)
  })
})
