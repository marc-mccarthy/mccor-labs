import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import HomePage, { metadata } from './page'

vi.mock('@/components/sections/Hero', () => ({
  Hero: () => <div data-testid="hero" />,
}))
vi.mock('@/components/sections/ServicesPreview', () => ({
  ServicesPreview: () => <div data-testid="services" />,
}))
vi.mock('@/components/sections/SystemsScene', () => ({
  SystemsScene: () => <div data-testid="systems" />,
}))
vi.mock('@/components/sections/PipelineSection', () => ({
  PipelineSection: () => <div data-testid="pipeline" />,
}))
vi.mock('@/components/sections/ProcessScroller', () => ({
  ProcessScroller: ({ eyebrow }: { eyebrow: { index: string; label: string } }) => (
    <div data-testid="process">{`${eyebrow.index} ${eyebrow.label}`}</div>
  ),
}))
vi.mock('@/components/sections/CtaBlock', () => ({ CtaBlock: () => <div /> }))

describe('HomePage', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  })

  it('sets an absolute title that skips the layout template', () => {
    expect(metadata.title).toEqual({
      absolute: 'McCarthy Labs · Swift by Instinct. Engineered to the Core.',
    })
    expect(metadata.alternates).toEqual({ canonical: '/' })
  })

  it('places a seam after services and after the pipeline, none above services', () => {
    const { container } = render(<HomePage />)
    const seams = [...container.querySelectorAll('[data-section-seam]')]
    expect(seams).toHaveLength(2)
    const seamAfter = (testId: string) =>
      container.querySelector(`[data-testid="${testId}"]`)?.nextElementSibling
    expect(seamAfter('services')?.querySelector('[data-section-seam]')).not.toBeNull()
    expect(seamAfter('pipeline')?.querySelector('[data-section-seam]')).not.toBeNull()
    expect(seamAfter('hero')).toHaveAttribute('data-testid', 'services')
  })

  it('numbers the engagement section fourth', () => {
    render(<HomePage />)
    expect(screen.getByTestId('process')).toHaveTextContent('04 Engagement')
  })
})
