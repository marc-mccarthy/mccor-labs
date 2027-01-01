import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import ProjectsPage, { metadata } from './page'
import { projects } from '@/content/projects'
import type { Project } from '@/content/types'

vi.mock('@/components/sections/ProjectBlock', () => ({
  ProjectBlock: ({ project, index }: { project: Project; index: number }) => (
    <div data-testid="project">{`${String(index)} ${project.slug}`}</div>
  ),
}))
vi.mock('@/components/sections/CtaBlock', () => ({
  CtaBlock: () => <div data-testid="cta" />,
}))

const DESCRIPTION = 'Apps and MCP servers we have built, and how to use them.'

describe('ProjectsPage', () => {
  it('describes itself to search engines', () => {
    expect(metadata.title).toBe('Projects')
    expect(metadata.description).toBe(DESCRIPTION)
    expect(metadata.alternates).toEqual({ canonical: '/projects/' })
  })

  it('renders its header, every project in order, then the call to action', () => {
    render(<ProjectsPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Projects' })).toBeVisible()
    expect(screen.getByText(DESCRIPTION)).toBeVisible()
    const blocks = screen.getAllByTestId('project')
    expect(blocks.map((block) => block.textContent)).toEqual(
      projects.map((project, index) => `${String(index)} ${project.slug}`),
    )
    expect(blocks.at(-1)?.nextElementSibling).toBe(screen.getByTestId('cta'))
  })
})
