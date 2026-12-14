import { parseSearchWith } from '@tanstack/react-router'
import { z } from 'zod'

/**
 * Id en la URL. El router convierte `?selected=589` en número (solo `?selected="589"`
 * llega como texto), así que se aceptan ambos y siempre se entrega texto.
 */
export const idSearchParam = z
  .union([z.string(), z.number()])
  .transform(String)
  .optional()

/**
 * Como el parser por defecto del router, pero deja como texto los números que
 * JavaScript alteraría: los ids de campaña de Meta (18 dígitos) se redondeaban.
 */
export const parseSearch = parseSearchWith((value) => {
  const parsed: unknown = JSON.parse(value)
  return typeof parsed === 'number' && String(parsed) !== value ? value : parsed
})
