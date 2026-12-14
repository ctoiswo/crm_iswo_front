import { defaultStringifySearch } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { landingUtmSearchSchema } from '@/lib/landingSearch'
import { parseSearch } from '@/lib/searchParams'

const parse = (url: string) => landingUtmSearchSchema.parse(parseSearch(url))

describe('landingUtmSearchSchema', () => {
  it('acepta valores numéricos', () => {
    expect(parse('?utm_source=meta&utm_campaign=2026')).toMatchObject({
      utm_source: 'meta',
      utm_campaign: '2026',
    })
  })

  it('conserva completo el id de campaña de Meta, también al reescribir la URL', () => {
    const id = '120212345678901234'
    const first = parse(`?utm_campaign=${id}`)
    expect(first.utm_campaign).toBe(id)
    expect(parse(defaultStringifySearch(first)).utm_campaign).toBe(id)
  })

  it('un parámetro repetido no impide abrir la landing', () => {
    expect(parse('?utm_source=a&utm_source=b&utm_medium=cpc')).toMatchObject({ utm_medium: 'cpc' })
  })
})
