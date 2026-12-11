import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BarChart2, Sparkles, TrendingUp } from 'lucide-react'
import { DashboardSectionNav } from '../DashboardSectionNav'

const items = [
  { id: 'ruta-del-dia', label: 'Ruta del día', icon: Sparkles },
  { id: 'pipeline', label: 'Pipeline', icon: TrendingUp },
  { id: 'bant', label: 'BANT', icon: BarChart2 },
]

describe('DashboardSectionNav', () => {
  it('muestra un botón por sección y lleva a la sección al hacer clic', async () => {
    render(
      <>
        <DashboardSectionNav items={items} />
        {items.map((i) => <section key={i.id} id={i.id}>{i.label}</section>)}
      </>,
    )
    const pipeline = document.getElementById('pipeline')!
    pipeline.scrollIntoView = vi.fn()

    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Ruta del día', 'Pipeline', 'BANT'])
    await userEvent.click(screen.getByRole('button', { name: 'Pipeline' }))
    expect(pipeline.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(screen.getByRole('button', { name: 'Pipeline' })).toHaveAttribute('aria-current', 'true')
  })

  it('con una sola sección no muestra la barra', () => {
    render(<DashboardSectionNav items={items.slice(0, 1)} />)
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
