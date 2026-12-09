import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FOUNDATION_MODEL_ID, LAMBDA, MODEL_ID, PROFILE_REGIONS } from './config'

const moduleDir = fileURLToPath(
  new URL('../../../infra/modules/lab_api/', import.meta.url),
)

function source(file: string): string {
  return readFileSync(`${moduleDir}${file}`, 'utf8')
}

function block(file: string, header: string): string {
  const text = source(file)
  const start = text.indexOf(`${header} {`)
  if (start === -1) throw new Error(`${header} not found in ${file}`)
  const end = text.indexOf('\n}\n', start)
  if (end === -1) throw new Error(`${header} has no closing brace in ${file}`)
  return text.slice(start, end)
}

function attribute(body: string, name: string): string {
  const match = new RegExp(`^\\s*${name}\\s*=\\s*(.+)$`, 'm').exec(body)
  if (!match?.[1]) throw new Error(`${name} not found`)
  return match[1].trim()
}

function variableDefault(name: string): unknown {
  return JSON.parse(attribute(block('variables.tf', `variable "${name}"`), 'default'))
}

function labFunction(name: string): number {
  return Number(attribute(block('lab.tf', 'resource "aws_lambda_function" "lab"'), name))
}

describe('lab infra drift', () => {
  it('pins the same inference profile as config.ts', () => {
    expect(variableDefault('lab_model_id')).toBe(MODEL_ID)
  })

  it('pins the same foundation model as config.ts', () => {
    expect(variableDefault('lab_foundation_model_id')).toBe(FOUNDATION_MODEL_ID)
  })

  it('lists the same profile regions as config.ts', () => {
    expect(variableDefault('lab_profile_regions')).toEqual(PROFILE_REGIONS)
  })

  it('sizes the lab Lambda memory as config.ts does', () => {
    expect(labFunction('memory_size')).toBe(LAMBDA.memoryMb)
  })

  it('sets the lab Lambda timeout as config.ts does', () => {
    expect(labFunction('timeout')).toBe(LAMBDA.timeoutS)
  })
})
