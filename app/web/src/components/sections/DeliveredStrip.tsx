import { Container } from '@/components/layout/Container'
import { Section } from '@/components/layout/Section'
import { Stagger } from '@/components/motion/Stagger'
import { Reveal } from '@/components/motion/Reveal'
import { proof } from '@/content/proof'
import type { ProofPoint } from '@/content/types'
import { ui } from '@/content/ui'

const delivered = proof.filter((point) => !point.building)
const building = proof.filter((point) => point.building)

function GroupHeading({ text, className = '' }: { text: string; className?: string }) {
  return (
    <Reveal variant="mask" className={className}>
      <h2 className="font-mono text-sm leading-tight font-semibold tracking-wider text-muted uppercase">
        {text}
      </h2>
    </Reveal>
  )
}

function PointCard({ point, index }: { point: ProofPoint; index?: number }) {
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-6">
      {index === undefined ? null : (
        <span aria-hidden="true" className="font-mono text-sm text-accent">
          {String(index + 1).padStart(2, '0')}
        </span>
      )}
      <h3 className="font-mono text-xl text-text">{point.title}</h3>
      <p className="text-muted">{point.detail}</p>
    </div>
  )
}

const GRID_CLASS = 'mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3'

export function DeliveredStrip() {
  return (
    <Section size="compact" className="relative border-y border-border">
      <span
        aria-hidden="true"
        data-signal-sweep
        className="pointer-events-none absolute inset-x-0 -top-px block"
      />
      <Container>
        <GroupHeading text={ui.deliveredHeading} />
        <div className={GRID_CLASS}>
          <Stagger>
            {delivered.map((point, index) => (
              <PointCard key={point.title} point={point} index={index} />
            ))}
          </Stagger>
        </div>
        {building.length > 0 ? (
          <>
            <GroupHeading text={ui.nowBuilding} className="mt-16" />
            <div className={GRID_CLASS}>
              <Stagger>
                {building.map((point) => (
                  <PointCard key={point.title} point={point} />
                ))}
              </Stagger>
            </div>
          </>
        ) : null}
      </Container>
    </Section>
  )
}
