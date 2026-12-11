import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { OpportunityOtherContacts } from '../OpportunityOtherContacts'
import type { Opportunity } from '@/types'

const removeOpportunityContact = vi.fn()
const makeOpportunityContactPrimary = vi.fn()
vi.mock('@/lib/opportunityApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/opportunityApi')>()
  return {
    ...actual,
    removeOpportunityContact: (...a: unknown[]) => removeOpportunityContact(...a),
    makeOpportunityContactPrimary: (...a: unknown[]) => makeOpportunityContactPrimary(...a),
    addOpportunityContact: vi.fn(),
    upsertOpportunityInQueryCache: vi.fn(),
  }
})

const opp = {
  id: '91',
  contact_id: '1',
  contact_name: 'Oswaldo Vargas',
  other_contacts: [
    {
      id: '2', name: 'Paola Gómez', jobTitle: 'Gerente HSEQ', companyName: 'Listos S.A.S.',
      email: 'paola@listos.co', phone: '+573001112233', documentId: '52123456', city: null, origin: 'merge',
    },
  ],
} as unknown as Opportunity

const renderIt = (canEdit: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OpportunityOtherContacts opportunity={opp} canEdit={canEdit} />
    </QueryClientProvider>,
  )

describe('OpportunityOtherContacts', () => {
  beforeEach(() => {
    removeOpportunityContact.mockReset().mockResolvedValue({ ...opp, other_contacts: [] })
    makeOpportunityContactPrimary.mockReset().mockResolvedValue({ ...opp, contact_name: 'Paola Gómez' })
  })

  it('muestra los datos de cada contacto (nombre, cargo, empresa, correo, teléfono, documento)', () => {
    renderIt(false)
    for (const text of ['Paola Gómez', 'Gerente HSEQ', 'Listos S.A.S.', 'paola@listos.co', '+573001112233', '52123456', 'Fusionado']) {
      expect(screen.getByText(text)).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull()
  })

  it('con permiso: hacer principal y quitar (con confirmación)', async () => {
    const user = userEvent.setup()
    window.confirm = vi.fn(() => true)
    renderIt(true)

    await user.click(screen.getByRole('button', { name: /Hacer principal/ }))
    await waitFor(() => expect(makeOpportunityContactPrimary).toHaveBeenCalledWith('91', '2'))

    await user.click(screen.getByRole('button', { name: /Quitar/ }))
    await waitFor(() => expect(removeOpportunityContact).toHaveBeenCalledWith('91', '2'))
  })

  it('sin otros contactos ni permiso no muestra nada', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <OpportunityOtherContacts opportunity={{ ...opp, other_contacts: [] }} canEdit={false} />
      </QueryClientProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
