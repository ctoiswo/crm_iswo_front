import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/auth'
import { Send, Trash2, Check, CheckCheck, AlertCircle, MessageSquareText, FileText, Download, ArrowLeft, Bot, BotOff, X, Minus, Plus, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { differenceInCalendarDays, format, isToday, isYesterday } from 'date-fns'
import { es } from 'date-fns/locale'
import { cn, normalizePhoneForWhatsAppDial } from '@/lib/utils'
import { toast } from 'sonner'
import api, { formatRailsError } from '@/lib/api'
import { queryKeys } from '@/lib/queryClient'
import { fetchWhatsappTemplates } from '@/lib/whatsappTemplatesApi'
import {
  ERROR_CATEGORIES,
  ERROR_CATEGORY_LABELS,
  rateAiAgentRun,
  RATING_LABELS,
  SEVERITY_LABELS,
  type AiRunRating,
  type ErrorSeverity,
  type MessageAiRun,
} from '@/lib/aiAgentApi'

/** WhatsApp cierra la ventana de servicio 24h después del último mensaje del contacto. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000

export type ThreadMessage = {
  id: string
  content: string
  timestamp: string
  isOutgoing: boolean
  /** Proveedor: whatsapp_cloud (openwa solo en mensajes históricos) */
  provider?: string
  status: 'pending' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
  errorMessage?: string
  mediaUrl?: string
  /** Solo en mensajes de plantilla (content viene vacío: el texto real que
   * aprobó Meta no se guarda en el CRM) — para mostrar algo en vez de una
   * burbuja en blanco. */
  templateName?: string
  templateParams?: string[]
  /** Lo envió el asistente IA o una automatización (no una persona). */
  automated?: boolean
  /** Respuesta del asistente IA: se puede calificar (RFC-001 v2 §17). */
  aiRun?: MessageAiRun
}

const RATING_STYLES: Record<AiRunRating, { icon: typeof Check; active: string }> = {
  correct: { icon: Check, active: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' },
  partial: { icon: Minus, active: 'bg-amber-500/20 text-amber-700 dark:text-amber-300' },
  incorrect: { icon: X, active: 'bg-destructive/15 text-destructive' },
}

/**
 * Calificación del asesor a una respuesta del asistente (RFC-001 v2 §17).
 * Parcial o incorrecta piden una nota corta: qué debió responder. Esas
 * respuestas van a la cola de revisión en Ajustes → Asistente IA.
 */
function AiRating({
  run,
  canRate,
  messagesKey,
}: {
  run: MessageAiRun
  canRate: boolean
  messagesKey: readonly unknown[]
}) {
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<AiRunRating | null>(null)
  const [note, setNote] = useState('')
  // Categoría y severidad del error (RFC §17), solo para parcial o incorrecta.
  const [category, setCategory] = useState('')
  const [severity, setSeverity] = useState<ErrorSeverity | ''>('')
  const mutation = useMutation({
    mutationFn: ({ rating, note: n }: { rating: AiRunRating | null; note?: string }) =>
      rateAiAgentRun(run.id, rating, n, category ? { category, severity: severity || undefined } : undefined),
    onSuccess: () => {
      setPending(null)
      setNote('')
      setCategory('')
      setSeverity('')
      void queryClient.invalidateQueries({ queryKey: messagesKey })
    },
    onError: (err) => toast.error(formatRailsError(err) || 'No se pudo guardar la calificación'),
  })

  if (!canRate && !run.rating) return null
  // Sin calificar: aparece al pasar el mouse por la burbuja (en pantallas táctiles, siempre).
  const quiet = !run.rating && !pending

  const choose = (rating: AiRunRating) => {
    if (run.rating === rating) return mutation.mutate({ rating: null })
    if (rating === 'correct') return mutation.mutate({ rating })
    setPending(rating)
    setNote(run.rating === rating ? run.ratingNote ?? '' : '')
    setCategory(run.errorCategory ?? '')
    setSeverity(run.errorSeverity ?? '')
  }

  return (
    <div
      className={cn(
        'mt-1.5 border-t border-black/10 pt-1.5 dark:border-white/10',
        quiet && 'hidden group-focus-within:block group-hover:block [@media(hover:none)]:block',
      )}
    >
      <div className="flex flex-wrap items-center justify-end gap-1">
        <span className="mr-1 text-[10px] text-muted-foreground">
          {run.rating ? `Calificada: ${RATING_LABELS[run.rating].toLowerCase()}` : '¿Respuesta correcta?'}
        </span>
        {canRate &&
          (Object.keys(RATING_STYLES) as AiRunRating[]).map((rating) => {
            const { icon: Icon, active } = RATING_STYLES[rating]
            const selected = run.rating === rating || pending === rating
            return (
              <button
                key={rating}
                type="button"
                title={selected && run.rating === rating ? 'Quitar calificación' : RATING_LABELS[rating]}
                aria-label={RATING_LABELS[rating]}
                aria-pressed={selected}
                disabled={mutation.isPending}
                onClick={() => choose(rating)}
                className={cn(
                  'flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-black/10 dark:hover:bg-white/10',
                  selected && active
                )}
              >
                <Icon className="size-3" />
              </button>
            )
          })}
      </div>
      {run.errorCategory && !pending && (
        <p className="mt-1 text-right text-[10px] text-muted-foreground">
          {ERROR_CATEGORY_LABELS[run.errorCategory] ?? run.errorCategory}
          {run.errorSeverity && ` · severidad ${SEVERITY_LABELS[run.errorSeverity].toLowerCase()}`}
        </p>
      )}
      {run.ratingNote && !pending && (
        <p className="mt-1 text-right text-[11px] italic text-muted-foreground">«{run.ratingNote}»</p>
      )}
      {pending && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <select
            aria-label="Tipo de error"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setSeverity(ERROR_CATEGORIES.find((c) => c.key === e.target.value)?.severity ?? '')
            }}
            className="h-7 min-w-0 flex-1 rounded-md border bg-background px-1.5 text-xs"
          >
            <option value="">Tipo de error (opcional)</option>
            {ERROR_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          {category && (
            <select
              aria-label="Severidad"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as ErrorSeverity)}
              className="h-7 rounded-md border bg-background px-1.5 text-xs"
            >
              {(Object.keys(SEVERITY_LABELS) as ErrorSeverity[]).map((sv) => (
                <option key={sv} value={sv}>
                  Severidad {SEVERITY_LABELS[sv].toLowerCase()}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {pending && (
        <form
          className="mt-1.5 flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            mutation.mutate({ rating: pending, note })
          }}
        >
          <Input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="¿Qué debió responder? (opcional)"
            className="h-7 text-xs"
            maxLength={1000}
          />
          <Button type="submit" size="sm" className="h-7 px-2 text-xs" disabled={mutation.isPending}>
            Guardar
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setPending(null)}>
            Cancelar
          </Button>
        </form>
      )}
    </div>
  )
}

type MediaKind = 'image' | 'audio' | 'video' | 'file'

function inferMediaKind(url: string): MediaKind {
  const ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) return 'image'
  if (['mp3', 'ogg', 'opus', 'm4a', 'wav', 'aac'].includes(ext)) return 'audio'
  if (['mp4', 'webm', 'mov'].includes(ext)) return 'video'
  return 'file'
}

const URL_RE = /(https?:\/\/[^\s]+)/g

/** Texto del mensaje con los enlaces clicables (como en WhatsApp). */
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((part, i) => {
        if (i % 2 === 0) return part
        // Un punto o paréntesis al final suele ser de la frase, no del enlace.
        const [, href, trailing] = part.match(/^(.*?)([.,;:!?)]*)$/) ?? [part, part, '']
        return (
          <span key={i}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-[#027eb5] hover:underline dark:text-[#53bdeb]"
            >
              {href}
            </a>
            {trailing}
          </span>
        )
      })}
    </>
  )
}

/** Separador de día: «Hoy», «Ayer», el día de la semana o la fecha. */
function dayLabel(date: Date): string {
  if (isToday(date)) return 'Hoy'
  if (isYesterday(date)) return 'Ayer'
  if (differenceInCalendarDays(new Date(), date) < 7) {
    const day = format(date, 'EEEE', { locale: es })
    return day.charAt(0).toUpperCase() + day.slice(1)
  }
  return format(date, "d 'de' MMMM yyyy", { locale: es })
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

/** Fondo del chat: puntos suaves sobre el color de WhatsApp (claro y oscuro). */
const WALLPAPER_STYLE = {
  backgroundImage:
    'radial-gradient(rgba(127,127,127,0.10) 1px, transparent 1px), radial-gradient(rgba(127,127,127,0.07) 1px, transparent 1px)',
  backgroundSize: '22px 22px, 34px 34px',
  backgroundPosition: '0 0, 11px 17px',
}

function MediaPreview({ url }: { url: string }) {
  const kind = inferMediaKind(url)

  if (kind === 'image') {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="mb-1.5 block">
        <img src={url} alt="Imagen adjunta" className="max-h-64 w-auto rounded-md object-cover" />
      </a>
    )
  }
  if (kind === 'audio') {
    return (
      <audio controls className="mb-1.5 h-9 max-w-full">
        <source src={url} />
      </audio>
    )
  }
  if (kind === 'video') {
    return <video controls className="mb-1.5 max-h-64 w-auto rounded-md" src={url} />
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mb-1.5 flex items-center gap-1.5 text-sm underline underline-offset-2"
    >
      <FileText className="size-4 shrink-0" />
      <span className="truncate">Documento adjunto</span>
      <Download className="size-3.5 shrink-0" />
    </a>
  )
}

interface WhatsAppThreadProps {
  /** Hilo dentro de una oportunidad (OpportunitySlideOver) — comportamiento original. */
  opportunityId?: string
  /** Hilo standalone por contacto (bandeja de entrada /whatsapp), sin oportunidad. */
  contactId?: string
  contactName: string
  contactPhone: string
  messages: ThreadMessage[]
  /** true mientras se carga el hilo por primera vez (o al cambiar de conversación) —
   * muestra un skeleton en vez de "No hay mensajes aún" para evitar el parpadeo. */
  isLoading?: boolean
  /** false para viewer: oculta el input de envío (la policy ya lo bloquea en backend). */
  canSend?: boolean
  /** Borrar hilo completo — solo disponible en modo oportunidad (no hay endpoint standalone). */
  canDelete?: boolean
  /** Si se pasa, muestra una flecha "volver" (solo visible en mobile, lg:hidden) que
   * llama esto — en /whatsapp vuelve a la lista de conversaciones sin reseleccionar. */
  onBack?: () => void
  /** Tras «Eliminar conversación» (p. ej. volver a la lista en la bandeja). */
  onDeleted?: () => void
  /** Estado del asistente en este chat (solo bandeja). Si se pasa onToggleAutomation, muestra el botón. */
  automationPaused?: boolean
  onToggleAutomation?: () => void
  /** El asistente está encendido en general; si no, el botón dice «Asistente apagado». */
  assistantActive?: boolean
  /** Piloto activo y este número no está en la lista: el asistente no le responde. */
  assistantExcluded?: boolean
  /** Clases extra del contenedor (p. ej. sin borde dentro de la bandeja). */
  className?: string
}

export function WhatsAppThread({
  opportunityId,
  contactId,
  contactName,
  contactPhone,
  messages,
  isLoading = false,
  canSend: canSendProp = true,
  canDelete = Boolean(opportunityId),
  onBack,
  onDeleted,
  automationPaused = false,
  onToggleAutomation,
  assistantActive = false,
  assistantExcluded = false,
  className,
}: WhatsAppThreadProps) {
  const queryClient = useQueryClient()
  const canManageIntegrations = useAuthStore((s) => s.isAdmin() || s.isManager())
  // Calificar respuestas del asistente: admin, manager y consultor (el visor solo lee).
  const canRateAi = useAuthStore((s) => s.user?.role !== 'viewer')
  const [draft, setDraft] = useState('')
  const sendUrl = opportunityId
    ? `/opportunities/${opportunityId}/whatsapp_messages`
    : `/whatsapp_conversations/${contactId}/send_message`
  const messagesKey = opportunityId
    ? queryKeys.opportunities.messages(opportunityId)
    : queryKeys.whatsappConversations.messages(contactId ?? '')
  /** Si el contacto no tiene teléfono en CRM, el usuario puede escribir el destino aquí. */
  const [manualTo, setManualTo] = useState('')

  const toNumber = useMemo(() => {
    const raw = manualTo.trim() || contactPhone.trim()
    return normalizePhoneForWhatsAppDial(raw)
  }, [contactPhone, manualTo])

  const canSend = canSendProp && toNumber.replace(/\D/g, '').length >= 10

  /** Último mensaje entrante — si pasaron >24h (o nunca escribió), Meta rechaza texto libre. */
  const lastInboundAt = useMemo(() => {
    const inbound = messages.filter((m) => !m.isOutgoing)
    if (inbound.length === 0) return null
    return inbound.reduce<string>((latest, m) => (m.timestamp > latest ? m.timestamp : latest), inbound[0].timestamp)
  }, [messages])
  const serviceWindowOpen = !!lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < SERVICE_WINDOW_MS

  // Plantillas: se abren con el «+» junto al campo de texto. Solo se abren
  // solas si hacen falta (fuera de la ventana de 24h, sin plantilla no se
  // puede escribir), y únicamente cuando el hilo ya cargó: antes de cargar no
  // hay mensajes y parecería que la ventana está cerrada. Lo que elija el
  // usuario se respeta hasta cambiar de conversación.
  const [templateChoice, setTemplateChoice] = useState<boolean | null>(null)
  useEffect(() => setTemplateChoice(null), [contactId, opportunityId])
  const templatePanelOpen = templateChoice ?? (!isLoading && !serviceWindowOpen)

  const [templateId, setTemplateId] = useState('')
  const [templateVars, setTemplateVars] = useState<string[]>([])

  const { data: templates = [] } = useQuery({
    queryKey: queryKeys.whatsappTemplates.all,
    queryFn: () => fetchWhatsappTemplates(true),
    staleTime: 5 * 60 * 1000,
  })
  const selectedTemplate = templates.find((t) => t.id === templateId) ?? null

  const authIssueMessage = messages
    .filter((m) => m.status === 'failed' && m.isOutgoing)
    .reduce<string | null>((found, m) => {
      if (found) return found
      const err = m.errorMessage ?? ''
      if (
        err.includes('Authenticate') ||
        err.includes('Authentication Error') ||
        err.includes('invalid username') ||
        err.includes('rechazó la API Key') ||
        err.includes('Credenciales') ||
        err.includes('credentials')
      ) {
        return err
      }
      return null
    }, null)

  const clearMutation = useMutation({
    mutationFn: async () => {
      await api.delete(
        opportunityId
          ? `/opportunities/${opportunityId}/whatsapp_messages`
          : `/whatsapp_conversations/${contactId}/messages`,
      )
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: messagesKey })
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsappConversations.all })
      toast.success('Conversación eliminada')
      onDeleted?.()
    },
    onError: (e: unknown) => toast.error(formatRailsError(e)),
  })

  const sendMutation = useMutation({
    mutationFn: async (body: string) => {
      const res = await api.post(sendUrl, { to_number: toNumber, body })
      return res.data
    },
    // Optimista: el mensaje se pinta al toque, antes de que responda el backend.
    // El envío real es asíncrono (WhatsappDeliveryJob en background) — el estado
    // final (sent/delivered/failed) llega solo con el próximo poll del hilo.
    onMutate: async (body: string) => {
      await queryClient.cancelQueries({ queryKey: messagesKey })
      const previous = queryClient.getQueryData<ThreadMessage[]>(messagesKey)
      const optimisticMessage: ThreadMessage = {
        id: `optimistic-${Date.now()}`,
        content: body,
        timestamp: new Date().toISOString(),
        isOutgoing: true,
        status: 'pending',
      }
      queryClient.setQueryData<ThreadMessage[]>(messagesKey, (old) => [...(old ?? []), optimisticMessage])
      setDraft('')
      return { previous }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: messagesKey })
    },
    onError: (e: unknown, _body, context) => {
      if (context?.previous) queryClient.setQueryData(messagesKey, context.previous)
      toast.error(formatRailsError(e))
    },
  })

  const sendTemplateMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{
        data?: { attributes?: { status?: string; error_message?: string | null } }
      }>(sendUrl, {
        to_number: toNumber,
        whatsapp_template_id: templateId,
        template_params: templateVars,
      })
      return res.data
    },
    onSuccess: (payload) => {
      const attrs = payload?.data?.attributes
      if (attrs?.status === 'failed') {
        toast.error(attrs.error_message?.trim() || 'Meta rechazó la plantilla. Revisa el nombre y el idioma.')
      } else {
        toast.success('Plantilla enviada — ya puedes seguir la conversación con texto libre')
      }
      setTemplateId('')
      setTemplateVars([])
      void queryClient.invalidateQueries({ queryKey: messagesKey })
    },
    onError: (e: unknown) => toast.error(formatRailsError(e)),
  })

  const handleSend = () => {
    const text = draft.trim()
    if (!text || !canSend) return
    sendMutation.mutate(text)
  }

  // Auto-scroll al último mensaje: al cambiar de conversación, al recibir uno
  // nuevo por poll, o al enviar uno propio. El contenedor es un div nativo
  // con overflow-y-auto (no ScrollArea de Radix) — su manejo interno del
  // scrollbar custom pisaba el scrollTop seteado a mano, así que el mensaje
  // nuevo llegaba pero había que bajar la barra manualmente para verlo.
  // El doble requestAnimationFrame espera a que el layout del mensaje nuevo
  // (y las imágenes/adjuntos, si los hay) ya esté pintado antes de mover el
  // scroll, para no quedarse corto.
  const viewportRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [contactId, opportunityId, messages.length])

  const handleSelectTemplate = (id: string) => {
    setTemplateId(id)
    const tpl = templates.find((t) => t.id === id)
    setTemplateVars(tpl ? tpl.variableLabels.map(() => '') : [])
  }

  const canSendTemplate = canSend && !!selectedTemplate && templateVars.every((v) => v.trim())

  const getStatusIcon = (status: ThreadMessage['status'], outgoing: boolean) => {
    if (!outgoing) return null
    switch (status) {
      case 'pending':
      case 'queued':
        return <Clock className="size-3" aria-label="Enviando" />
      case 'delivered':
        return <CheckCheck className="size-3.5" aria-label="Entregado" />
      case 'read':
        return <CheckCheck className="size-3.5 text-[#53bdeb]" aria-label="Leído" />
      case 'failed':
        return <AlertCircle className="size-3 text-destructive" aria-label="No se envió" />
      default:
        return <Check className="size-3.5" aria-label="Enviado" />
    }
  }

  const headerAction =
    'h-8 gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10'

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-hidden border-0 sm:rounded-lg sm:border', className)}>
      {authIssueMessage && (
        <div className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <div className="flex gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                Error de credenciales al enviar mensajes.
              </p>
              {canManageIntegrations ? (
                <p>
                  Revisa las credenciales en{' '}
                  <Link
                    to="/settings/integrations"
                    className="font-medium underline underline-offset-2 text-primary"
                  >
                    Ajustes → Integraciones
                  </Link>
                  {': '}
                  {authIssueMessage.trim().slice(0, 160)}
                </p>
              ) : (
                <p>Contacta al administrador para corregir las credenciales del proveedor de mensajería.</p>
              )}
            </div>
          </div>
        </div>
      )}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted px-2 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              className="shrink-0 lg:hidden"
              type="button"
              onClick={onBack}
              aria-label="Volver a conversaciones"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <div
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
          >
            {initials(contactName)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight text-foreground">{contactName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {contactPhone.trim() ? contactPhone : 'Sin teléfono en contacto'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onToggleAutomation && !assistantActive && (
            <span
              className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
              title="El asistente IA está apagado para toda la empresa (Ajustes → Asistente IA)."
            >
              <BotOff className="h-4 w-4" />
              Asistente apagado
            </span>
          )}
          {onToggleAutomation && assistantActive && assistantExcluded && (
            <span
              className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
              title="El asistente solo responde a los números del piloto (Ajustes → Asistente IA). Este chat lo atiende tu equipo."
            >
              <BotOff className="h-4 w-4" />
              Fuera del piloto
            </span>
          )}
          {onToggleAutomation && assistantActive && !assistantExcluded && (
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                headerAction,
                automationPaused
                  ? 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300',
              )}
              type="button"
              onClick={onToggleAutomation}
              title={
                automationPaused
                  ? 'El asistente no responde en este chat. Tócalo para que vuelva a responder.'
                  : 'El asistente responde en este chat. Tócalo para atenderlo tú.'
              }
            >
              {automationPaused ? <BotOff className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              <span className="hidden sm:inline">{automationPaused ? 'Asistente en pausa' : 'Asistente activo'}</span>
            </Button>
          )}
          {canDelete && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  type="button"
                  disabled={clearMutation.isPending || messages.length === 0}
                  title="Eliminar conversación"
                  aria-label="Eliminar conversación"
                >
                  <Trash2 className="h-5 w-5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Eliminar toda la conversación?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Se eliminarán del CRM los {messages.length} mensajes de este hilo (en el celular del cliente
                    no se borran). Esta acción no se puede deshacer.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => clearMutation.mutate()}
                  >
                    Eliminar
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      <div
        ref={viewportRef}
        className="min-h-0 flex-1 overflow-y-auto bg-[#efeae2] px-3 py-2 dark:bg-[#0b141a] sm:px-[5%]"
        style={WALLPAPER_STYLE}
      >
        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-10 w-2/3 rounded-lg" />
            <Skeleton className="ml-auto h-10 w-1/2 rounded-lg" />
            <Skeleton className="h-14 w-3/4 rounded-lg" />
          </div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay mensajes aún</p>
        ) : (
          messages.map((msg, index) => {
            const date = new Date(msg.timestamp)
            const prev = messages[index - 1]
            const showDate = !prev || format(date, 'yyyy-MM-dd') !== format(new Date(prev.timestamp), 'yyyy-MM-dd')
            // Como en WhatsApp: la «colita» solo en el primero de varios seguidos del mismo lado.
            const firstOfGroup = showDate || prev.isOutgoing !== msg.isOutgoing
            const meta = (
              <span className="relative top-1 float-right ml-2.5 mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px] leading-4 text-[#667781] dark:text-white/60">
                {msg.isOutgoing && msg.automated && (
                  <span className="flex items-center gap-0.5" title="Enviado automáticamente">
                    <Bot className="size-3" />
                    IA ·
                  </span>
                )}
                {format(date, 'HH:mm')}
                {getStatusIcon(msg.status, msg.isOutgoing)}
              </span>
            )

            return (
              <div key={msg.id}>
                {showDate && (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-lg bg-white px-3 py-1 text-xs text-[#54656f] shadow-sm dark:bg-[#182229] dark:text-[#8696a0]">
                      {dayLabel(date)}
                    </span>
                  </div>
                )}
                <div className={cn('flex', msg.isOutgoing ? 'justify-end' : 'justify-start', firstOfGroup ? 'mt-2' : 'mt-0.5')}>
                  <div
                    className={cn(
                      'group max-w-[85%] rounded-lg px-2.5 py-1.5 text-[14.2px] leading-[1.38] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] sm:max-w-[65%]',
                      msg.isOutgoing
                        ? 'bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]'
                        : 'bg-white text-[#111b21] dark:bg-[#202c33] dark:text-[#e9edef]',
                      firstOfGroup && (msg.isOutgoing ? 'rounded-tr-none' : 'rounded-tl-none'),
                    )}
                  >
                    {msg.mediaUrl && <MediaPreview url={msg.mediaUrl} />}
                    {msg.content ? (
                      <p className="whitespace-pre-wrap break-words">
                        <Linkified text={msg.content} />
                        {meta}
                      </p>
                    ) : (
                      <>
                        {msg.templateName && (
                          <p className="flex items-center gap-1.5 italic opacity-80">
                            <MessageSquareText className="size-3.5 shrink-0" />
                            Plantilla: {msg.templateName}
                            {msg.templateParams && msg.templateParams.length > 0
                              ? ` (${msg.templateParams.join(', ')})`
                              : ''}
                          </p>
                        )}
                        <div className="flow-root">{meta}</div>
                      </>
                    )}
                    {msg.isOutgoing && msg.status === 'failed' && msg.errorMessage ? (
                      <p className="mt-1 break-words text-[11px] text-red-700 dark:text-red-300" title={msg.errorMessage}>
                        {msg.errorMessage}
                      </p>
                    ) : null}
                    {msg.aiRun && (
                      <AiRating run={msg.aiRun} canRate={canRateAi} messagesKey={messagesKey} />
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {canSendProp && !contactPhone.trim() && (
        <div className="shrink-0 border-t border-border/60 px-4 py-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="wa-dest">
            Destino (E.164 o móvil CO)
          </label>
          <Input
            id="wa-dest"
            value={manualTo}
            onChange={(e) => setManualTo(e.target.value)}
            placeholder="+573001234567 o 3001234567"
            className="mt-1"
            disabled={sendMutation.isPending}
          />
        </div>
      )}

      {canSendProp && templates.length > 0 && templatePanelOpen && (
        <div className="shrink-0 space-y-2 border-t bg-muted px-3 py-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MessageSquareText className="size-3.5 shrink-0" />
            {serviceWindowOpen
              ? 'Enviar plantilla'
              : 'Pasaron más de 24 h desde su último mensaje: inicia con una plantilla'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={templateId} onValueChange={handleSelectTemplate}>
              <SelectTrigger className="h-8 min-w-[160px] flex-1 bg-background text-xs">
                <SelectValue placeholder="Elegir plantilla…" />
              </SelectTrigger>
              <SelectContent>
                {templates.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedTemplate?.variableLabels.map((label, i) => (
              <Input
                key={i}
                value={templateVars[i] ?? ''}
                onChange={(e) =>
                  setTemplateVars((vars) => vars.map((v, idx) => (idx === i ? e.target.value : v)))
                }
                placeholder={label}
                className="h-8 min-w-[120px] flex-1 bg-background text-xs"
              />
            ))}
            <Button
              size="sm"
              variant="secondary"
              className="h-8 shrink-0"
              disabled={!canSendTemplate || sendTemplateMutation.isPending}
              onClick={() => sendTemplateMutation.mutate()}
            >
              {sendTemplateMutation.isPending ? 'Enviando…' : 'Enviar plantilla'}
            </Button>
          </div>
        </div>
      )}

      {canSendProp && (
        <div className="flex shrink-0 items-center gap-1.5 border-t bg-muted px-2 py-2 sm:gap-2 sm:px-3">
          {templates.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              type="button"
              className="shrink-0 rounded-full text-muted-foreground"
              onClick={() => setTemplateChoice(!templatePanelOpen)}
              aria-expanded={templatePanelOpen}
              aria-label="Plantillas"
              title="Plantillas"
            >
              <Plus className={cn('size-6 transition-transform', templatePanelOpen && 'rotate-45')} />
            </Button>
          )}
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={
              canSend ? 'Escribe un mensaje' : 'Indica un número válido arriba o en el contacto'
            }
            className="h-10 flex-1 rounded-lg border-0 bg-background shadow-none focus-visible:ring-1"
            disabled={!canSend}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
          />
          <Button
            size="icon"
            type="button"
            className="size-10 shrink-0 rounded-full bg-[#00a884] text-white hover:bg-[#008f72]"
            disabled={!canSend || !draft.trim()}
            onClick={handleSend}
            aria-label="Enviar mensaje"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  )
}
