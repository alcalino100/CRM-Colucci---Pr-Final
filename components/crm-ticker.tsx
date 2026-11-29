"use client"

import { useLeads } from "@/lib/leads-store"

// Faixa de números do dia (estática): dados do store já carregado, custo zero de queries.
export function CrmTicker() {
  let itens: { n: number; rotulo: string }[] = []
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const { leads } = useLeads()
    const hoje = new Date().toISOString().slice(0, 10)
    itens = [
      { n: leads.filter((l) => (l.criadoEm ?? "").slice(0, 10) === hoje).length, rotulo: "novos hoje" },
      { n: leads.filter((l) => l.status === "em_atendimento").length, rotulo: "em atendimento" },
      { n: leads.filter((l) => l.status === "atendimento_humano").length, rotulo: "aguardando corretor" },
      { n: leads.filter((l) => l.status === "em_automacao").length, rotulo: "na automação" },
    ]
  } catch {
    itens = []
  }
  if (!itens.length) return null
  return (
    <div className="border-b border-border bg-card" role="status" aria-label="Resumo do dia">
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 text-xs text-muted-foreground lg:px-6">
        {itens.map((i) => (
          <li key={i.rotulo}>
            <span className="text-[13px] font-medium tabular-nums text-foreground">{i.n}</span> {i.rotulo}
          </li>
        ))}
      </ul>
    </div>
  )
}
