import { useEffect, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Distancia desde arriba (barra fija + margen) a la que una sección cuenta como «actual». */
const ACTIVE_OFFSET = 140

export interface DashboardNavItem {
  id: string
  label: string
  icon: LucideIcon
}

/**
 * Barra fija con un botón por sección del inicio: lleva a la sección y marca
 * la que se está viendo. En celular se desliza de lado.
 */
export function DashboardSectionNav({ items }: { items: DashboardNavItem[] }) {
  const [active, setActive] = useState<string | null>(items[0]?.id ?? null)
  // items llega como arreglo nuevo en cada render: se observa de nuevo solo si cambian las secciones.
  const idsKey = items.map((item) => item.id).join('|')

  useEffect(() => {
    const ids = idsKey.split('|').filter(Boolean)
    if (ids.length === 0) return

    // Activa: la última sección cuyo título ya pasó bajo la barra; al llegar
    // al final de la página, la última (puede ser más baja que la pantalla).
    const update = (event?: Event) => {
      const scroller = event?.target instanceof HTMLElement ? event.target : null
      if (scroller && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) {
        setActive(ids[ids.length - 1])
        return
      }
      let current = ids[0]
      for (const id of ids) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= ACTIVE_OFFSET) current = id
      }
      setActive(current)
    }
    update()
    // El contenido se desplaza dentro de <main>: se escucha en captura.
    document.addEventListener('scroll', update, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', update, { capture: true })
  }, [idsKey])

  // En celular la barra se desliza: deja visible el botón activo.
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const list = listRef.current
    const button = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!list || !button) return
    const left = button.offsetLeft - list.offsetLeft
    if (left < list.scrollLeft || left + button.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo?.({ left: Math.max(0, left - 12), behavior: 'smooth' })
    }
  }, [active])

  if (items.length < 2) return null

  const goTo = (id: string) => {
    setActive(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <nav
      aria-label="Secciones del inicio"
      className="sticky top-0 z-20 -mx-3 border-b bg-background/90 px-3 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:-mx-4 sm:px-4 lg:-mx-6 lg:px-6"
    >
      <ul ref={listRef} className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map(({ id, label, icon: Icon }) => (
          <li key={id} className="shrink-0">
            <button
              type="button"
              onClick={() => goTo(id)}
              aria-current={active === id ? 'true' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
                active === id
                  ? 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-foreground'
                  : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
