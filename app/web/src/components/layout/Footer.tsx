import Link from 'next/link'

import { Container } from './Container'
import { UNDERLINE } from './underline'
import { footerNav } from '@/content/nav'
import { site } from '@/content/site'
import { ui } from '@/content/ui'

export function Footer() {
  return (
    <footer className="relative mt-12 border-t border-border">
      <span
        aria-hidden="true"
        data-footer-signal=""
        className="pointer-events-none absolute inset-x-0 -top-px hidden h-px origin-left bg-brand"
      />
      <Container className="flex flex-col gap-8 py-12 sm:flex-row sm:justify-between">
        <div>
          <p className="font-semibold text-text">{site.name}</p>
          <p className="mt-2 max-w-sm text-sm text-muted">{site.tagline}</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-2">
          {footerNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`press justify-self-start text-sm text-muted hover:text-text ${UNDERLINE}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </Container>
      <Container className="border-t border-border py-6">
        <p className="text-xs text-muted">
          © {new Date().getFullYear()} {site.legalName}. {ui.footerRights}{' '}
          {ui.footerOperator} {ui.footerPhone}:{' '}
          <a href={site.contactPhoneHref} className={`hover:text-text ${UNDERLINE}`}>
            {site.contactPhone}
          </a>
        </p>
      </Container>
    </footer>
  )
}
