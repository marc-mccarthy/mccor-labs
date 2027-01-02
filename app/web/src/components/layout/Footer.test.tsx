import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Footer } from './Footer'

describe('Footer', () => {
  it('names the legal entity in the copyright line', () => {
    render(<Footer />)
    expect(
      screen.getByText(/© \d{4} McCarthy Labs LLC\. All rights reserved\./),
    ).toBeInTheDocument()
  })

  it('leads with the business name and ties it and the domain to the LLC', () => {
    render(<Footer />)
    expect(screen.getByText('McCor Labs')).toBeInTheDocument()
    expect(
      screen.getByText(
        /McCarthy Labs LLC does business as McCor Labs and operates mccorlabs\.com\./,
      ),
    ).toBeInTheDocument()
  })

  it('shows the business phone as a call link', () => {
    render(<Footer />)
    const phone = screen.getByRole('link', { name: '+1 (612) 405-7144' })
    expect(phone).toHaveAttribute('href', 'tel:+16124057144')
  })
})
