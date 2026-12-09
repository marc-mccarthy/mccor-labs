import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DeliveredStrip } from './DeliveredStrip'
import { proof } from '@/content/proof'
import { ui } from '@/content/ui'

function mockMatchMedia(reduced: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduced && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('DeliveredStrip', () => {
  it('renders every proof point title and detail', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    for (const point of proof) {
      expect(
        screen.getByRole('heading', { level: 3, name: point.title }),
      ).toBeInTheDocument()
      expect(screen.getByText(point.detail)).toBeInTheDocument()
    }
  })

  it('renders an h2 label above the proof points', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument()
  })

  it('keeps the label as a plain mono h2 without the section heading rule', () => {
    mockMatchMedia(true)
    render(<DeliveredStrip />)
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading).toHaveClass(
      'font-mono',
      'text-sm',
      'tracking-wider',
      'text-muted',
      'uppercase',
    )
    expect(heading).not.toHaveClass('text-display-sm')
    expect(heading.parentElement).not.toHaveClass('border-b')
  })

  it('sets the proof points in the mono face', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    for (const point of proof) {
      expect(screen.getByText(point.title)).toHaveClass('font-mono')
    }
  })

  it('renders each proof point inside Stagger', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    for (const point of proof) {
      expect(screen.getByText(point.title).closest('[data-reveal]')).not.toBeNull()
    }
  })

  it('draws one decorative signal sweep', () => {
    mockMatchMedia(false)
    const { container } = render(<DeliveredStrip />)
    const sweeps = container.querySelectorAll('[data-signal-sweep]')
    expect(sweeps).toHaveLength(1)
    expect(sweeps[0]).toHaveAttribute('aria-hidden', 'true')
  })

  it('numbers the delivered points with accent indices hidden from assistive tech', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    const delivered = proof.filter((point) => !point.building)
    for (const index of delivered.map((_, i) => String(i + 1).padStart(2, '0'))) {
      const label = screen.getByText(index)
      expect(label).toHaveClass('font-mono', 'text-accent')
      expect(label).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('labels the in-progress point as now building, readable by assistive tech', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    const label = screen.getByText(ui.nowBuilding)
    expect(label).toHaveClass('font-mono', 'text-accent')
    expect(label).not.toHaveAttribute('aria-hidden')
  })

  it('lifts the claims to text-xl text-text', () => {
    mockMatchMedia(false)
    render(<DeliveredStrip />)
    for (const point of proof) {
      expect(screen.getByText(point.title)).toHaveClass('text-xl', 'text-text')
    }
  })
})
