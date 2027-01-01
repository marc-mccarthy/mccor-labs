import type { Metadata } from 'next'
import { CtaBlock } from '@/components/sections/CtaBlock'
import { PageHeader } from '@/components/sections/PageHeader'
import { ProjectBlock } from '@/components/sections/ProjectBlock'
import { projects } from '@/content/projects'
import { pageSeo } from '@/lib/seo'

export const metadata: Metadata = {
  title: 'Projects',
  description: 'Apps and MCP servers we have built, and how to use them.',
  ...pageSeo('/projects/'),
}

export default function ProjectsPage() {
  return (
    <>
      <PageHeader
        title="Projects"
        description="Apps and MCP servers we have built, and how to use them."
      />
      {projects.map((project, index) => (
        <ProjectBlock key={project.slug} project={project} index={index} />
      ))}
      <CtaBlock />
    </>
  )
}
