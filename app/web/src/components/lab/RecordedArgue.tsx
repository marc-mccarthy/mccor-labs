import { Container } from '@/components/layout/Container'
import { Section } from '@/components/layout/Section'
import { Card } from '@/components/ui/card'
import { labLive } from '@/content/lab/copy'
import { recordedArgueTrace } from '@/lib/labTraces'

import { ArgueResultSection } from './ArgueLane'

export function RecordedArgue() {
  return (
    <Section aria-labelledby="lab-recorded-argue-heading">
      <Container>
        <h2 id="lab-recorded-argue-heading" className="mb-4 font-display text-2xl">
          {labLive.recordedArgueHeading}
        </h2>
        <Card className="space-y-4">
          <ArgueResultSection
            state={{
              status: 'recorded',
              reason: 'preview',
              recordedAt: recordedArgueTrace.recordedAt,
              result: recordedArgueTrace.result,
              runsLeft: null,
            }}
            recordedSummary={recordedArgueTrace.request.stepSummary}
          />
        </Card>
      </Container>
    </Section>
  )
}
