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

  it('says McCor Labs and the current domain are operated by the LLC', () => {
    render(<Footer />)
    expect(
      screen.getByText(
        /McCor Labs and mccorlabs\.com are operated by McCarthy Labs LLC\./,
      ),
    ).toBeInTheDocument()
  })
})
