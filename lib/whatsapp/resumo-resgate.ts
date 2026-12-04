// Texto do resultado do resgate manual (compartilhado pelo monitor e pelo card "Meu WhatsApp").
type RespostaResgate = {
  reiniciada?: boolean
  resgate?: { erro?: string; encontradas?: number; novas?: number; processadas?: number; ultimaNaEvolution?: string | null }
  reconciliacao?: { leadsCriados?: number } | null
}

function quando(iso?: string | null): string {
  if (!iso) return "nenhuma"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "nenhuma" : d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
}

export function resumoResgate(json: RespostaResgate | null): string {
  const r = json?.resgate
  if (!r) return "Não foi possível resgatar as mensagens."
  if (r.erro) return `Resgate não concluído: ${r.erro}.`
  const criados = json?.reconciliacao?.leadsCriados ?? 0
  const base = `Resgate concluído: ${r.encontradas ?? 0} mensagens nas últimas 72h, ${r.novas ?? 0} novas no CRM${criados ? `, ${criados} lead(s) criado(s)` : ""}.`
  if ((r.novas ?? 0) === 0) return `${base} Última mensagem que a Evolution tem: ${quando(r.ultimaNaEvolution)}.`
  return base
}
