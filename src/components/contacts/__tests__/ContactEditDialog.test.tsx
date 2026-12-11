import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ContactEditDialog, type ContactEditInitialData } from '../ContactEditDialog'

const updateContact = vi.fn()
vi.mock('@/lib/contactApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/contactApi')>()
  return {
    ...actual,
    updateContact: (...args: unknown[]) => updateContact(...args),
    upsertContactInQueryCache: vi.fn(),
  }
})
vi.mock('@/lib/queryClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/queryClient')>()
  return { ...actual, invalidateContactSegmentMetrics: vi.fn() }
})

const initial = (): ContactEditInitialData => ({
  kind: 'person',
  firstName: 'Oswaldo',
  lastName: 'Vargas',
  email: 'oswaldo@example.com',
  phone: '+573115625367',
  company: 'Temporal S.A.S',
  position: 'Coordinador SST',
  city: 'Bogotá',
})

function renderDialog(data: ContactEditInitialData) {
  const client = new QueryClient()
  const ui = (d: ContactEditInitialData) => (
    <QueryClientProvider client={client}>
      <ContactEditDialog contactId="91" initialData={d} open onOpenChange={() => {}} />
    </QueryClientProvider>
  )
  const view = render(ui(data))
  return { ...view, rerenderWith: (d: ContactEditInitialData) => view.rerender(ui(d)) }
}

describe('ContactEditDialog', () => {
  beforeEach(() => {
    updateContact.mockReset()
    updateContact.mockResolvedValue({ id: '91' })
  })

  it('no pierde lo escrito si el panel de atrás se actualiza antes de guardar', async () => {
    const user = userEvent.setup()
    const { rerenderWith } = renderDialog(initial())
    const company = screen.getByLabelText('Empresa donde trabaja')
    await user.clear(company)
    await user.type(company, 'Staffing Temporal S.A.S')

    // Volver a la pestaña refresca los datos: llega un initialData nuevo (mismos valores).
    rerenderWith(initial())
    expect(screen.getByLabelText('Empresa donde trabaja')).toHaveValue('Staffing Temporal S.A.S')

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(updateContact).toHaveBeenCalled())
    expect(updateContact.mock.calls[0][1]).toMatchObject({ company: 'Staffing Temporal S.A.S' })
  })

  it('al vaciar un campo lo borra (envía null, no lo omite)', async () => {
    const user = userEvent.setup()
    renderDialog(initial())
    await user.clear(screen.getByLabelText('Cargo'))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(updateContact).toHaveBeenCalled())
    expect(updateContact.mock.calls[0][1]).toMatchObject({ position: null })
  })
})
