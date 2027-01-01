import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ProjectBlock } from './ProjectBlock'
import type { Project } from '@/content/types'
import { ui } from '@/content/ui'

vi.mock('@/components/substance/CodeBlock', () => ({
  CodeBlock: ({
    code,
    lang,
    scrollLabel,
  }: {
    code: string
    lang: string
    scrollLabel: string
  }) => (
    <pre role="region" aria-label={scrollLabel} data-lang={lang}>
      {code}
    </pre>
  ),
}))

const base: Project = {
  slug: 'sample',
  title: 'Sample',
  kind: 'MCP Server',
  detail: 'What the sample does.',
  highlights: ['First thing', 'Second thing'],
}

const install = {
  command: 'claude mcp add --transport http sample https://sample.test/mcp',
  commandNote: 'No key needed.',
  connector: 'https://sample.test/oauth/mcp',
  connectorNote: 'Paste this address.',
}

describe('ProjectBlock', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  })

  it('renders the title, position, kind, detail and every highlight', () => {
    const { container } = render(<ProjectBlock project={base} index={1} />)
    const heading = screen.getByRole('heading', { level: 2, name: 'Sample' })
    expect(heading.nextElementSibling?.textContent).toBe('02 / MCP Server')
    expect(screen.getByText(base.detail)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      base.highlights,
    )
    expect(container.querySelector('#sample')).not.toBeNull()
  })

  it('shows no link, install steps or access label when the project has none', () => {
    const { container } = render(<ProjectBlock project={base} index={0} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
    expect(container.querySelector('.rounded-full')).toBeNull()
  })

  it('labels a project visitors cannot open', () => {
    render(<ProjectBlock project={{ ...base, access: 'Private' }} index={0} />)
    expect(screen.getByText('Private')).toHaveClass('rounded-full', 'self-start')
  })

  it('opens the live app in a new tab from a link that names it', () => {
    render(<ProjectBlock project={{ ...base, link: 'https://sample.test' }} index={0} />)
    const link = screen.getByRole('link', { name: 'Open Sample' })
    expect(link).toHaveAttribute('href', 'https://sample.test')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveClass('self-start')
  })

  it.each([
    {
      heading: ui.projectCommandHeading,
      region: 'Sample Command',
      copy: 'Copy Sample Command',
      value: install.command,
      note: install.commandNote,
      lang: 'bash',
    },
    {
      heading: ui.projectConnectorHeading,
      region: 'Sample Address',
      copy: 'Copy Sample Address',
      value: install.connector,
      note: install.connectorNote,
      lang: 'text',
    },
  ])(
    'shows and copies "$region"',
    async ({ heading, region, copy, value, note, lang }) => {
      const user = userEvent.setup()
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
      render(<ProjectBlock project={{ ...base, install }} index={0} />)
      const step = within(
        screen.getByRole('heading', { level: 3, name: heading }).parentElement!,
      )
      expect(step.getByText(note)).toBeInTheDocument()
      const code = step.getByRole('region', { name: region })
      expect(code).toHaveTextContent(value)
      expect(code).toHaveAttribute('data-lang', lang)
      await user.click(step.getByRole('button', { name: copy }))
      expect(writeText).toHaveBeenCalledExactlyOnceWith(value)
      expect(step.getByRole('status')).toHaveTextContent(ui.contactCopied)
    },
  )
})
