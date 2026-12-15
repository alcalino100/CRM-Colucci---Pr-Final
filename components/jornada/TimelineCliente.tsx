"use client"

import { Megaphone, RefreshCw, Bot, UserRound, CalendarCheck, Trophy, Workflow, Repeat, Hourglass, Handshake } from "lucide-react"
import type { EtapaJornada, TipoEtapaJornada } from "@/lib/jornada/tipos"
import { fmtData, fmtHora } from "@/lib/jornada/montar"
import { cn } from "@/lib/utils"

const VISUAL: Record<TipoEtapaJornada, { icon: typeof Bot; cor: string }> = {
  entrada: { icon: Megaphone, cor: "bg-sky-100 text-sky-700 ring-sky-200" },
  reativacao: { icon: RefreshCw, cor: "bg-violet-100 text-violet-700 ring-violet-200" },
  automacao: { icon: Workflow, cor: "bg-blue-100 text-blue-700 ring-blue-200" },
  followup: { icon: Repeat, cor: "bg-orange-100 text-orange-700 ring-orange-200" },
  aguardando: { icon: Hourglass, cor: "bg-rose-100 text-rose-700 ring-rose-200" },
  negociacao: { icon: Handshake, cor: "bg-cyan-100 text-cyan-700 ring-cyan-200" },
  ia: { icon: Bot, cor: "bg-teal-100 text-teal-700 ring-teal-200" },
  humano: { icon: UserRound, cor: "bg-amber-100 text-amber-700 ring-amber-200" },
  visita: { icon: CalendarCheck, cor: "bg-indigo-100 text-indigo-700 ring-indigo-200" },
  fechamento: { icon: Trophy, cor: "bg-emerald-100 text-emerald-700 ring-emerald-200" },
}

export function TimelineCliente({ etapas }: { etapas: EtapaJornada[] }) {
  return (
    <ol className="flex flex-col">
      {etapas.map((e, i) => {
        const { icon: Icon, cor } = VISUAL[e.tipo]
        const ultima = i === etapas.length - 1
        return (
          <li key={`${e.tipo}-${e.quando}-${i}`} className="grid grid-cols-[84px_36px_1fr] gap-3 sm:grid-cols-[100px_36px_1fr]">
            <div className="pt-2 text-right text-xs text-muted-foreground">
              <p className="text-sm font-semibold text-foreground">{fmtData(e.quando)}</p>
              {e.tipo !== "reativacao" && <p>{fmtHora(e.quando)}</p>}
              {e.desdeAnterior && <p className="mt-1 inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/70">+{e.desdeAnterior}</p>}
            </div>
            <div className="flex flex-col items-center">
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full ring-1", cor)}><Icon className="size-4" /></span>
              {!ultima && <span className="my-1 w-px flex-1 bg-border" />}
            </div>
            <div className={cn("mb-4 min-w-0 rounded-xl border border-border bg-card p-3.5", e.tipo === "fechamento" && "border-emerald-300 bg-emerald-50/50")}>
              <h4 className="text-sm font-semibold">{e.titulo}</h4>
              <p className="mt-0.5 text-sm text-muted-foreground text-pretty">{e.descricao}</p>
              {e.detalhes.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {e.detalhes.map((d) => (
                    <span key={d.rotulo} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
                      <span className="text-muted-foreground">{d.rotulo}:</span> {d.valor}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
