import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Briefcase,
  Building2,
  Crown,
  IdCard,
  Loader2,
  Mail,
  Phone,
  Search,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatRailsError } from '@/lib/api'
import { fetchContactsList } from '@/lib/contactApi'
import {
  addOpportunityContact,
  makeOpportunityContactPrimary,
  removeOpportunityContact,
  upsertOpportunityInQueryCache,
} from '@/lib/opportunityApi'
import { invalidateContactsQueries, queryKeys } from '@/lib/queryClient'
import type { Opportunity, OpportunityOtherContact } from '@/types'

const ORIGIN_LABEL: Record<string, string> = {
  merge: 'Fusionado',
  restore: 'Recuperado de una fusión',
}

interface Props {
  opportunity: Opportunity
  canEdit: boolean
}

/**
 * «Otros contactos» de la oportunidad, además del principal: p. ej. varias
 * personas de la misma empresa o los contactos que se fusionaron en ella.
 * Cada uno conserva sus datos (nombre, cargo, correo, teléfono, documento).
 * Quitar uno solo lo desvincula: el contacto sigue en el CRM.
 */
export function OpportunityOtherContacts({ opportunity, canEdit }: Props) {
  const queryClient = useQueryClient()
  const others = opportunity.other_contacts ?? []
  const [adding, setAdding] = useState(false)

  const onSaved = async (updated: Opportunity, message: string) => {
    upsertOpportunityInQueryCache(queryClient, updated)
    toast.success(message)
    await queryClient.invalidateQueries({ queryKey: queryKeys.opportunities.all })
    await invalidateContactsQueries(queryClient)
  }

  const add = useMutation({
    mutationFn: (contactId: string) => addOpportunityContact(opportunity.id, contactId),
    onSuccess: (updated) => {
      setAdding(false)
      return onSaved(updated, 'Contacto agregado a la oportunidad')
    },
    onError: (err) => toast.error(formatRailsError(err, 'No se pudo agregar el contacto')),
  })
  const remove = useMutation({
    mutationFn: (contactId: string) => removeOpportunityContact(opportunity.id, contactId),
    onSuccess: (updated) => onSaved(updated, 'Contacto quitado de la oportunidad (sigue en Contactos)'),
    onError: (err) => toast.error(formatRailsError(err, 'No se pudo quitar el contacto')),
  })
  const makePrimary = useMutation({
    mutationFn: (contactId: string) => makeOpportunityContactPrimary(opportunity.id, contactId),
    onSuccess: (updated) => onSaved(updated, `Contacto principal: ${updated.contact_name}`),
    onError: (err) => toast.error(formatRailsError(err, 'No se pudo cambiar el contacto principal')),
  })
  const busy = add.isPending || remove.isPending || makePrimary.isPending

  if (others.length === 0 && !canEdit) return null

  return (
    <section aria-label="Otros contactos" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <Users className="size-3.5" />
          Otros contactos {others.length > 0 && `(${others.length})`}
        </h4>
        {canEdit && !adding && (
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => setAdding(true)}>
            <UserPlus className="size-3.5" />
            Agregar
          </Button>
        )}
      </div>

      {adding && (
        <ContactPicker
          excludeIds={[opportunity.contact_id, ...others.map((c) => c.id)].filter(Boolean) as string[]}
          disabled={add.isPending}
          onPick={(id) => add.mutate(id)}
          onCancel={() => setAdding(false)}
        />
      )}

      {others.length === 0 && !adding ? (
        <p className="text-xs text-muted-foreground">
          Agrega otras personas de la empresa (por ejemplo, quien decide o quien paga).
        </p>
      ) : (
        <ul className="space-y-2">
          {others.map((c) => (
            <OtherContactCard
              key={c.id}
              contact={c}
              canEdit={canEdit}
              busy={busy}
              onMakePrimary={() => makePrimary.mutate(c.id)}
              onRemove={() => {
                if (window.confirm(`¿Quitar a ${c.name} de esta oportunidad? El contacto sigue en Contactos.`)) {
                  remove.mutate(c.id)
                }
              }}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function OtherContactCard({
  contact: c,
  canEdit,
  busy,
  onMakePrimary,
  onRemove,
}: {
  contact: OpportunityOtherContact
  canEdit: boolean
  busy: boolean
  onMakePrimary: () => void
  onRemove: () => void
}) {
  const origin = ORIGIN_LABEL[c.origin]
  return (
    <li className="rounded-lg border bg-muted/20 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-sm font-medium">{c.name}</p>
          {c.jobTitle && (
            <p className="flex items-center gap-1 text-muted-foreground">
              <Briefcase className="size-3 shrink-0" />
              <span className="truncate">{c.jobTitle}</span>
            </p>
          )}
          {c.companyName && (
            <p className="flex items-center gap-1 text-muted-foreground">
              <Building2 className="size-3 shrink-0" />
              <span className="truncate">{c.companyName}</span>
            </p>
          )}
        </div>
        {origin && (
          <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">{origin}</span>
        )}
      </div>
      <div className="mt-2 flex flex-col gap-1">
        {c.phone && (
          <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
            <Phone className="size-3.5 shrink-0" />
            {c.phone}
          </a>
        )}
        {c.email && (
          <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 break-all text-primary hover:underline">
            <Mail className="size-3.5 shrink-0" />
            {c.email}
          </a>
        )}
        {c.documentId && (
          <p className="inline-flex items-center gap-1.5 text-muted-foreground">
            <IdCard className="size-3.5 shrink-0" />
            {c.documentId}
          </p>
        )}
      </div>
      {canEdit && (
        <div className="mt-2 flex flex-wrap justify-end gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" disabled={busy} onClick={onMakePrimary}>
            <Crown className="size-3.5" />
            Hacer principal
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-destructive"
            disabled={busy}
            onClick={onRemove}
          >
            <UserMinus className="size-3.5" />
            Quitar
          </Button>
        </div>
      )}
    </li>
  )
}

/** Busca un contacto existente por nombre, correo, celular o empresa. */
function ContactPicker({
  excludeIds,
  disabled,
  onPick,
  onCancel,
}: {
  excludeIds: string[]
  disabled: boolean
  onPick: (contactId: string) => void
  onCancel: () => void
}) {
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])

  const { data, isFetching } = useQuery({
    queryKey: [...queryKeys.contacts.all, 'picker', debounced],
    queryFn: () => fetchContactsList({ q: debounced, items: 8 }),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  })
  const results = (data?.contacts ?? []).filter((c) => !excludeIds.includes(c.id))

  return (
    <div className="space-y-2 rounded-lg border p-2">
      <div className="relative">
        <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
          placeholder="Buscar contacto por nombre, correo, celular o empresa…"
          aria-label="Buscar contacto"
          className="h-8 pl-7 text-xs"
        />
      </div>
      {debounced.length >= 2 && (
        <ul className="max-h-48 overflow-y-auto text-xs">
          {isFetching && results.length === 0 ? (
            <li className="flex items-center gap-2 px-2 py-1.5 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Buscando…
            </li>
          ) : results.length === 0 ? (
            <li className="px-2 py-1.5 text-muted-foreground">Sin resultados. Créalo primero en Contactos.</li>
          ) : (
            results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(c.id)}
                  className="w-full rounded px-2 py-1.5 text-left hover:bg-muted disabled:opacity-50"
                >
                  <span className="font-medium">{c.fullName}</span>
                  <span className="block truncate text-muted-foreground">
                    {[c.position, c.email, c.phone].filter((v) => v && v !== '-').join(' · ')}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
