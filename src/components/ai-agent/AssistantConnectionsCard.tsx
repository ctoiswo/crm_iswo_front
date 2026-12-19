import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Plug } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { aiAgentQueryKeys, fetchAiAgentActivity, type AiAgentConfig } from '@/lib/aiAgentApi'
import { formatRelativeTime } from '@/lib/utils'

type Tone = 'ok' | 'warn' | 'error' | 'off'

const BADGE_CLASS: Record<Tone, string> = {
  ok: 'border-0 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  warn: 'border-0 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  error: 'border-0 bg-red-500/15 text-red-700 dark:text-red-300',
  off: '',
}

function ConnectionTile({
  title,
  tone,
  status,
  children,
  action,
}: {
  title: string
  tone: Tone
  status: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">{title}</p>
        <Badge variant={tone === 'off' ? 'outline' : 'default'} className={BADGE_CLASS[tone]}>
          {status}
        </Badge>
      </div>
      <div className="space-y-0.5 text-xs text-muted-foreground">{children}</div>
      {action && <div className="mt-auto pt-1">{action}</div>}
    </div>
  )
}

/** Estado de la agenda según la configuración y la última «Probar conexión». */
function calendarState(config: AiAgentConfig): { tone: Tone; status: string; lines: string[] } {
  const id = config.calendar.calendar_id
  if (!config.googleConfigured) {
    return { tone: 'off', status: 'Sin configurar', lines: ['Falta la cuenta de Google en el servidor. Escríbele al soporte de ISWO.'] }
  }
  if (!id) return { tone: 'off', status: 'Sin conectar', lines: ['Escribe el ID del calendario en la Agenda.'] }

  const check = config.calendarCheck
  if (!check) return { tone: 'off', status: 'Sin probar', lines: [`Agenda: ${id}.`, 'Toca «Probar conexión» en la Agenda.'] }
  if (!check.ok) {
    return { tone: 'error', status: 'Error', lines: [`Agenda: ${id}.`, check.error ?? 'La última prueba falló.'] }
  }
  const meetWanted = config.calendar.meet_per_appointment !== false
  if (meetWanted && check.meetEnabled && !check.meetOk) {
    return { tone: 'warn', status: 'Falta el Meet', lines: [`Agenda conectada (${id}).`, 'Falta autorizar el Meet propio por cita.'] }
  }
  return {
    tone: 'ok',
    status: 'Conectado',
    lines: [
      `Agenda conectada (${id}).`,
      meetWanted && check.meetOk ? 'Cada cita con su propio Meet.' : 'Usa el lugar o enlace fijo.',
    ],
  }
}

/** Panel «Conexiones del asistente»: lo que necesita para funcionar y qué falta. Solo lectura. */
export function AssistantConnectionsCard({ config }: { config: AiAgentConfig }) {
  const { data: activity } = useQuery({
    queryKey: aiAgentQueryKeys.activity(),
    queryFn: fetchAiAgentActivity,
    refetchInterval: 60_000,
  })
  const cal = calendarState(config)
  const wa = config.whatsapp

  const goToAgenda = () => document.getElementById('agenda')?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Plug className="size-4" />
          Conexiones del asistente
        </CardTitle>
        <CardDescription>Lo que el asistente necesita para funcionar. Toca «Configurar» donde falte algo.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-3">
        <ConnectionTile
          title="Inteligencia artificial"
          tone={config.openaiConfigured ? 'ok' : 'off'}
          status={config.openaiConfigured ? 'Conectado' : 'Sin configurar'}
        >
          {config.openaiConfigured ? (
            <>
              <p>Incluido en tu plan ISWO.</p>
              {activity && <p>Respuestas en los últimos 30 días: {activity.last30.replies.toLocaleString('es-CO')}</p>}
            </>
          ) : (
            <p>Falta la clave de IA en el servidor. Escríbele al soporte de ISWO.</p>
          )}
        </ConnectionTile>

        <ConnectionTile
          title="WhatsApp"
          tone={wa.connected ? 'ok' : 'off'}
          status={wa.connected ? 'Conectado' : 'Sin conectar'}
          action={
            <Button variant="outline" size="sm" asChild>
              <Link to="/settings/integrations">Ver en Integraciones</Link>
            </Button>
          }
        >
          {wa.number && <p>Número {wa.number}</p>}
          {wa.checkedAt && <p>Última prueba: {formatRelativeTime(wa.checkedAt)}</p>}
          {!wa.connected && <p>Conéctalo en Ajustes → Integraciones.</p>}
        </ConnectionTile>

        <ConnectionTile
          title="Google Calendar"
          tone={cal.tone}
          status={cal.status}
          action={
            cal.tone !== 'ok' && config.googleConfigured ? (
              <Button size="sm" onClick={goToAgenda}>
                Configurar
              </Button>
            ) : undefined
          }
        >
          {cal.lines.map((l) => (
            <p key={l} className="break-words">
              {l}
            </p>
          ))}
        </ConnectionTile>
      </CardContent>
    </Card>
  )
}
