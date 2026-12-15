import { Badge } from '@/components/ui/badge'
import { cn, formatRelativeTime } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'
import { ClaimLeadButton } from './ClaimLeadButton'
import type { ConversationRow } from '@/lib/whatsappInboxApi'

function initials(name: string | null): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return '?'
  const parts = trimmed.split(/\s+/)
  return (parts[0]?.[0] ?? '').concat(parts[1]?.[0] ?? '').toUpperCase() || trimmed[0]!.toUpperCase()
}

export function ConversationListItem({
  conversation,
  active,
  onClick,
}: {
  conversation: ConversationRow
  active: boolean
  onClick: () => void
}) {
  const role = useAuthStore((s) => s.user?.role)
  // «Tomar lead»: solo admin/manager; los consultores no ven chats sin dueño (decisión 10/12/2026).
  const canClaim = (role === 'admin' || role === 'manager') && conversation.bucket === 'unassigned'
  const name = conversation.contactName?.trim() || conversation.contactPhone || 'Sin nombre'
  const preview = conversation.lastMessageDirection === 'out' ? `Tú: ${conversation.lastMessageBody ?? ''}` : conversation.lastMessageBody ?? ''
  const unread = conversation.unreadCount > 0

  return (
    // div en vez de <button>: contiene el botón "Tomar lead" y anidar
    // <button> dentro de <button> es HTML inválido.
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
      aria-label={unread ? `${name}, ${conversation.unreadCount} mensaje(s) sin leer` : name}
      className={cn(
        'relative flex w-full cursor-pointer items-center gap-3 border-b border-border/50 px-3 py-2.5 text-left transition-colors hover:bg-muted/60',
        active && 'bg-muted',
      )}
    >
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
        {initials(conversation.contactName)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className={cn('truncate text-[15px] text-foreground', unread ? 'font-semibold' : 'font-medium')}>{name}</p>
          <span className={cn('shrink-0 text-xs', unread ? 'font-semibold text-primary' : 'text-muted-foreground')}>
            {formatRelativeTime(conversation.lastMessageAt)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className={cn('truncate text-[13px]', unread ? 'font-medium text-foreground' : 'text-muted-foreground')}>
            {preview || 'Sin mensajes'}
          </p>
          {unread ? (
            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
              {conversation.unreadCount}
            </span>
          ) : (
            conversation.opportunityStage && (
              <Badge variant="outline" className="h-4 max-w-28 shrink-0 truncate px-1.5 text-[10px] font-normal text-muted-foreground">
                {conversation.opportunityStage}
              </Badge>
            )
          )}
        </div>
        {conversation.bucket === 'unassigned' && (
          <Badge variant="outline" className="mt-1 h-4 border-amber-300 px-1.5 text-[10px] text-amber-600">
            Sin asignar
          </Badge>
        )}
        {canClaim && (
          <div className="mt-2">
            <ClaimLeadButton contactId={conversation.contactId} />
          </div>
        )}
      </div>
    </div>
  )
}
