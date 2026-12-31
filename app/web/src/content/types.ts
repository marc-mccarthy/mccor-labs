export interface NavItem {
  label: string
  href: string
}

export interface Capability {
  slug: string
  title: string
  summary: string
  substance: { kind: 'code' | 'diagram' | 'terminal'; ref: string }
}

export interface Service {
  slug: string
  title: string
  summary: string
  detail: string
  outcome: string
  deliverables: readonly string[]
  capabilities?: readonly Capability[]
}

export interface ProjectInstall {
  command: string
  commandNote: string
  connector: string
  connectorNote: string
}

export interface Project {
  slug: string
  title: string
  kind: 'MCP Server' | 'Web App' | 'Website'
  access?: 'Private' | 'Client Site'
  detail: string
  highlights: readonly string[]
  link?: string
  install?: ProjectInstall
}

export interface Role {
  slug: string
  title: string
  level: string
  summary: string
  youWillDo: readonly string[]
  weAreLookingFor: readonly string[]
  applySubject: string
}

export interface TeamMember {
  slug: string
  name: string
  role: string
  bio: string
  email: string
  mediaSlot: string | null
  links?: readonly { label: string; href: string }[]
}

export interface ProcessStage {
  index: number
  title: string
  summary: string
  duration: string
}

export type LegalBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h3'; text: string }
  | { kind: 'ul'; items: readonly string[] }

export interface LegalSection {
  heading: string
  blocks: readonly LegalBlock[]
}

export interface LegalDocument {
  title: string
  description: string
  updated: string
  sections: readonly LegalSection[]
}
