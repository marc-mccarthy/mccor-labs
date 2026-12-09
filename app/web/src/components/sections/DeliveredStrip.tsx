import { Container } from '@/components/layout/Container'
import { Section } from '@/components/layout/Section'
import { Stagger } from '@/components/motion/Stagger'
import { Reveal } from '@/components/motion/Reveal'
import { proof } from '@/content/proof'
import type { ProofPoint } from '@/content/types'
import { ui } from '@/content/ui'

function PointLabel({ point, index }: { point: ProofPoint; index: number }) {
  if (point.building) {
    return (
      <span className="font-mono text-sm tracking-wider text-accent uppercase">
        {ui.nowBuilding}
      </span>
    )
  }
  return (
    <span aria-hidden="true" className="font-mono text-sm text-accent">
      {String(index + 1).padStart(2, '0')}
    </span>
  )
}

export function DeliveredStrip() {
  return (
    <Section size="compact" className="relative border-y border-border">
      <span
        aria-hidden="true"
        data-signal-sweep
        className="pointer-events-none absolute inset-x-0 -top-px block"
      />
      <Container>
        <Reveal variant="mask">
          <h2 className="font-mono text-sm leading-tight font-semibold tracking-wider text-muted uppercase">
            {ui.deliveredHeading}
          </h2>
        </Reveal>
        <div className="mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          <Stagger>
            {proof.map((point, index) => (
              <div
                key={point.title}
                className="flex flex-col gap-3 border-t border-border pt-6"
              >
                <PointLabel point={point} index={index} />
                <h3 className="font-mono text-xl text-text">{point.title}</h3>
                <p className="text-muted">{point.detail}</p>
              </div>
            ))}
          </Stagger>
        </div>
      </Container>
    </Section>
  )
}
