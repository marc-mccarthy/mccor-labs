import { Container } from '@/components/layout/Container'
import { Section } from '@/components/layout/Section'
import { CodeBlock } from '@/components/substance/CodeBlock'
import { Anchor } from '@/components/ui/anchor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CopyButton } from '@/components/ui/copy-button'
import { SectionHeading } from '@/components/ui/section-heading'
import type { Project } from '@/content/types'
import { ui } from '@/content/ui'

interface InstallStepProps {
  heading: string
  value: string
  lang: string
  note: string
  copyLabel: string
  scrollLabel: string
}

function InstallStep({
  heading,
  value,
  lang,
  note,
  copyLabel,
  scrollLabel,
}: InstallStepProps) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <h3 className="text-xl font-semibold text-text">{heading}</h3>
      <p className="max-w-2xl text-muted">{note}</p>
      <div className="w-full">
        <CodeBlock code={value} lang={lang} scrollLabel={scrollLabel} />
      </div>
      <CopyButton
        value={value}
        label={copyLabel}
        copiedLabel={ui.contactCopied}
        failedLabel={ui.contactCopyFailed}
      />
    </div>
  )
}

interface ProjectBlockProps {
  project: Project
  index: number
}

export function ProjectBlock({ project, index }: ProjectBlockProps) {
  const { slug, title, kind, access, detail, highlights, link, install } = project

  return (
    <Section size="compact" className="relative">
      <Anchor id={slug} />
      <Container className="flex flex-col items-stretch gap-6">
        <SectionHeading
          eyebrow={{ index: String(index + 1).padStart(2, '0'), label: kind }}
        >
          {title}
        </SectionHeading>
        {access ? <Badge className="self-start">{access}</Badge> : null}
        <p className="max-w-3xl text-lg text-muted">{detail}</p>
        <ul className="grid gap-2 text-text sm:grid-cols-2">
          {highlights.map((highlight) => (
            <li key={highlight}>{highlight}</li>
          ))}
        </ul>
        {link ? (
          <Button asChild className="self-start">
            <a href={link} target="_blank" rel="noopener noreferrer">
              {ui.projectOpen} {title}
            </a>
          </Button>
        ) : null}
        {install ? (
          <div className="flex max-w-4xl flex-col gap-8">
            <InstallStep
              heading={ui.projectCommandHeading}
              value={install.command}
              lang="bash"
              note={install.commandNote}
              copyLabel={`${ui.projectCopy} ${title} ${ui.projectCommand}`}
              scrollLabel={`${title} ${ui.projectCommand}`}
            />
            <InstallStep
              heading={ui.projectConnectorHeading}
              value={install.connector}
              lang="text"
              note={install.connectorNote}
              copyLabel={`${ui.projectCopy} ${title} ${ui.projectAddress}`}
              scrollLabel={`${title} ${ui.projectAddress}`}
            />
          </div>
        ) : null}
      </Container>
    </Section>
  )
}
