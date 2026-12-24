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

  it('says the current domain is operated by the LLC and names no other trading name', () => {
    render(<Footer />)
    expect(
      screen.getByText(/mccorlabs\.com is operated by McCarthy Labs LLC\./),
    ).toBeInTheDocument()
    expect(screen.queryByText(/McCor Labs/)).not.toBeInTheDocument()
  })

  it('shows the business phone as a call link', () => {
    render(<Footer />)
    const phone = screen.getByRole('link', { name: '+1 (612) 405-7144' })
    expect(phone).toHaveAttribute('href', 'tel:+16124057144')
  })
})
