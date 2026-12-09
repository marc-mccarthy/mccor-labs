import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { labLive } from '@/content/lab/copy'
import { recordedRaceTrace } from '@/lib/labTraces'
import { RecordedRace } from './RecordedRace'

const { model, program } = recordedRaceTrace.result

describe('RecordedRace', () => {
  it('shows the heading', () => {
    render(<RecordedRace />)
    expect(
      screen.getByRole('heading', { level: 2, name: labLive.recordedHeading }),
    ).toBeInTheDocument()
  })

  it('shows the trace accuracy for both lanes in the table', () => {
    render(<RecordedRace />)
    expect(
      screen.getByRole('cell', { name: labLive.accuracy(model.correct, model.total) }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('cell', {
        name: labLive.accuracy(program.correct, program.total),
      }),
    ).toBeInTheDocument()
  })

  it('shows the recorded cost', () => {
    render(<RecordedRace />)
    expect(screen.getByText(labLive.recordedCost, { exact: false })).toBeInTheDocument()
  })

  it('shows no button', () => {
    render(<RecordedRace />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('labels the run with the trace date', () => {
    render(<RecordedRace />)
    expect(
      screen.getByText(labLive.recordedPreview('Dec 9, 2026, 10:15 AM UTC')),
    ).toBeInTheDocument()
  })
})
