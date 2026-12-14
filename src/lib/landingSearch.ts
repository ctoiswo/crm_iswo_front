import { z } from 'zod'
import { getTenantFromHostname } from '@/lib/landingUrls'

/**
 * Valor que llega en el enlace de un anuncio. El router convierte `2026` en número, y un
 * valor inesperado (p. ej. repetido) se descarta: nunca debe impedir que abra la landing.
 */
const adParam = z
  .union([z.string(), z.number(), z.boolean()])
  .transform(String)
  .optional()
  .catch(undefined)

export const landingUtmSearchSchema = z.object({
  utm_source:   adParam,
  utm_medium:   adParam,
  utm_campaign: adParam,
  utm_term:     adParam,
  utm_content:  adParam,
  /** Fallback en localhost plano: ?tenant=micasita */
  tenant:       adParam,
})

export type LandingUtmSearch = z.infer<typeof landingUtmSearchSchema>

/** Resuelve tenant para API pública: subdominio > ?tenant= */
export function resolvePublicLandingTenant(tenantParam?: string): string {
  return tenantParam?.trim().toLowerCase() || getTenantFromHostname()
}
