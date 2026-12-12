import { z } from 'zod'

/**
 * Id en la URL. El router convierte `?selected=589` en número (solo `?selected="589"`
 * llega como texto), así que se aceptan ambos y siempre se entrega texto.
 */
export const idSearchParam = z
  .union([z.string(), z.number()])
  .transform(String)
  .optional()
