// Funil da Patricia: automação → IA → follow-up → aguardando atendimento → visita → negociação → fechamento.
// Funções puras (sem banco) para montar o resumo de cada lead e as contagens do funil.

export const ETAPAS_FUNIL = [
  { chave: "automacao", rotulo: "Entrou na automação" },
  { chave: "ia", rotulo: "Atendimento da IA" },
  { chave: "followup", rotulo: "Follow-up" },
  { chave: "aguardando", rotulo: "Aguardando atendimento" },
  { chave: "visita", rotulo: "Visita agendada" },
  { chave: "negociacao", rotulo: "Negociação" },
  { chave: "fechado", rotulo: "Fechamento" },
] as const

export type ChaveFunil = (typeof ETAPAS_FUNIL)[number]["chave"]
export const CHAVES_FUNIL: ChaveFunil[] = ETAPAS_FUNIL.map((e) => e.chave)

/** Primeira etapa implícita pela etapa ATUAL do lead (do atendimento humano em diante a ordem é obrigatória). */
const IDX_POR_STATUS: Record<string, number> = {
  atendimento_humano: 3,
  "visita agendada": 4,
  negociando: 5,
  fechado: 6,
}

export type SinaisFluxo = Partial<Record<ChaveFunil, string | null>>

export interface LeadResumo {
  id: string
  nome: string
  telefone: string
  origem: string | null
  status: string
  corretor_id: string | null
  criado_em: string
  valor_proposta: number | null
  referencia_imovel: string | null
  ref_fechamento: string | null
  fechado_em: string | null
  negociando_em: string | null
}

export interface LeadFluxo {
  leadId: string
  nome: string
  telefone: string
  origem: string
  corretorNome: string
  status: string
  criadoEm: string
  /** Data da entrada na automação (primeiro sinal do fluxo). */
  entradaFluxoEm: string
  datas: Record<ChaveFunil, string | null>
  alcancou: Record<ChaveFunil, boolean>
  /** Última etapa do funil que o lead alcançou. */
  etapaAtual: ChaveFunil
  situacao: "andamento" | "fechado" | "perdido"
  valor: number | null
  imovelRef: string
}

const menor = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => Boolean(x)).sort()[0] ?? null

export function resumirLead(lead: LeadResumo, sinais: SinaisFluxo, nomeCorretor: string): LeadFluxo {
  const datas = Object.fromEntries(CHAVES_FUNIL.map((c) => [c, sinais[c] ?? null])) as Record<ChaveFunil, string | null>
  if (lead.status === "fechado") datas.fechado = lead.fechado_em ?? datas.fechado ?? lead.criado_em
  else datas.fechado = null
  datas.negociacao = menor(sinais.negociacao, lead.negociando_em)

  const idxStatus = IDX_POR_STATUS[lead.status] ?? -1
  const alcancou = Object.fromEntries(
    CHAVES_FUNIL.map((c, i) => [c, datas[c] != null || (i >= 3 && i <= idxStatus)]),
  ) as Record<ChaveFunil, boolean>
  alcancou.automacao = true // todo lead aqui entrou no fluxo (é o critério de entrada)

  let etapaAtual: ChaveFunil = "automacao"
  CHAVES_FUNIL.forEach((c) => { if (alcancou[c]) etapaAtual = c })

  const entradaFluxoEm = datas.automacao ?? menor(...CHAVES_FUNIL.map((c) => datas[c])) ?? lead.criado_em
  return {
    leadId: lead.id, nome: lead.nome, telefone: lead.telefone, origem: lead.origem || "—",
    corretorNome: nomeCorretor, status: lead.status, criadoEm: lead.criado_em,
    entradaFluxoEm, datas, alcancou, etapaAtual,
    situacao: lead.status === "fechado" ? "fechado" : lead.status === "perdido" ? "perdido" : "andamento",
    valor: lead.valor_proposta, imovelRef: lead.ref_fechamento || lead.referencia_imovel || "—",
  }
}

export interface LinhaFunil {
  chave: ChaveFunil
  rotulo: string
  total: number
  /** % em relação a quem entrou no fluxo. */
  pctDoInicio: number
  /** % em relação à etapa anterior. */
  pctDaAnterior: number
  /** Tempo médio (ms) desde a entrada no fluxo até esta etapa, só de quem tem a data. null se ninguém tem. */
  mediaMs: number | null
}

export function contarFunil(leads: LeadFluxo[]): LinhaFunil[] {
  const base = leads.length
  let anterior = base
  return ETAPAS_FUNIL.map(({ chave, rotulo }) => {
    const com = leads.filter((l) => l.alcancou[chave])
    const tempos = com
      .filter((l) => l.datas[chave])
      .map((l) => new Date(l.datas[chave]!).getTime() - new Date(l.entradaFluxoEm).getTime())
      .filter((t) => t >= 0)
    const linha: LinhaFunil = {
      chave, rotulo, total: com.length,
      pctDoInicio: base ? Math.round((com.length / base) * 100) : 0,
      pctDaAnterior: anterior ? Math.min(100, Math.round((com.length / anterior) * 100)) : 0,
      mediaMs: tempos.length ? tempos.reduce((s, t) => s + t, 0) / tempos.length : null,
    }
    anterior = com.length
    return linha
  })
}
