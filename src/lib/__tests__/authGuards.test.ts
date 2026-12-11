import { describe, it, expect } from 'vitest'
import { safeReturnPath } from '../authGuards'

describe('safeReturnPath', () => {
  it('acepta rutas internas con su búsqueda', () => {
    expect(safeReturnPath('/email')).toBe('/email')
    expect(safeReturnPath('/opportunities?view=table&selected=91')).toBe('/opportunities?view=table&selected=91')
  })

  it('rechaza otros dominios, el inicio, /login y valores raros', () => {
    for (const v of ['//evil.com', '/\\evil.com', 'https://evil.com', 'email', '/', '/login?redirect=/x', '', undefined, 42]) {
      expect(safeReturnPath(v)).toBeUndefined()
    }
  })
})
