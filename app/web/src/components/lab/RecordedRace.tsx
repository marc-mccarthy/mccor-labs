import { Container } from '@/components/layout/Container'
import { Section } from '@/components/layout/Section'
import { labLive } from '@/content/lab/copy'
import { recordedRaceTrace } from '@/lib/labTraces'

import { RaceLane } from './RaceLane'

export function RecordedRace() {
  return (
    <Section aria-labelledby="lab-recorded-heading">
      <Container>
        <h2 id="lab-recorded-heading" className="mb-4 font-display text-2xl">
          {labLive.recordedHeading}
        </h2>
        <RaceLane
          state={{
            status: 'recorded',
            reason: 'preview',
            recordedAt: recordedRaceTrace.recordedAt,
            result: recordedRaceTrace.result,
            runsLeft: null,
          }}
        />
      </Container>
    </Section>
  )
}
