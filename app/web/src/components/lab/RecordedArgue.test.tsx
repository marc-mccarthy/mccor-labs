import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { labLive } from '@/content/lab/copy'
import { recordedArgueTrace } from '@/lib/labTraces'
import { RecordedArgue } from './RecordedArgue'

describe('RecordedArgue', () => {
  it('shows the heading', () => {
    render(<RecordedArgue />)
    expect(
      screen.getByRole('heading', { level: 2, name: labLive.recordedArgueHeading }),
    ).toBeInTheDocument()
  })

  it('shows the recorded step summary', () => {
    render(<RecordedArgue />)
    expect(
      screen.getByText(labLive.recordedArgueFor(recordedArgueTrace.request.stepSummary)),
    ).toBeInTheDocument()
  })

  it('shows the recorded argue text', () => {
    render(<RecordedArgue />)
    expect(screen.getByText(recordedArgueTrace.result.text)).toBeInTheDocument()
  })

  it('shows the recorded cost', () => {
    render(<RecordedArgue />)
    expect(screen.getByText(labLive.recordedCost, { exact: false })).toBeInTheDocument()
  })

  it('shows no button and no input', () => {
    render(<RecordedArgue />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.queryAllByRole('textbox')).toHaveLength(0)
  })

  it('labels the run with the trace date', () => {
    render(<RecordedArgue />)
    expect(
      screen.getByText(labLive.recordedPreview('Dec 9, 2026, 10:15 AM UTC')),
    ).toBeInTheDocument()
  })
})
