import { defaultParseSearch } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { idSearchParam } from '@/lib/searchParams'

const schema = z.object({ selected: idSearchParam })
const parse = (url: string) => schema.parse(defaultParseSearch(url))

describe('idSearchParam', () => {
  it('acepta el id sin comillas (enlace escrito o compartido)', () => {
    expect(parse('?selected=589')).toEqual({ selected: '589' })
  })

  it('acepta el id entre comillas (enlace generado por el router)', () => {
    expect(parse('?selected=%22589%22')).toEqual({ selected: '589' })
  })

  it('sigue siendo opcional', () => {
    expect(parse('').selected).toBeUndefined()
  })
})
