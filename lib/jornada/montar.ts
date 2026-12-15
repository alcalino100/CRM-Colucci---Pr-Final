import type {
  EtapaJornada, EventoRow, JornadaCliente, LeadRow, LogRow, QualificacaoIA, VisitaRow,
} from "./tipos"

const TZ = "America/Sao_Paulo"
const fmtData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ })
const fmtHora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

export function diasEntre(a: string, b: string): number {
  return Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000))
}

/**
 * Lê o bloco "[QUALIFICAÇÃO IA — data] …" que a IA grava em leads.observacoes
 * no handoff (ver blocoQualificacao). Devolve o MAIS RECENTE ou null.
 */
export function extrairQualificacao(obs: string | null | undefined): { data: string; q: QualificacaoIA } | null {
  if (!obs) return null
  const partes = obs.split(/\[QUALIFICAÇÃO IA — /).slice(1)
  if (!partes.length) return null
  const bloco = partes[partes.length - 1]
  const data = bloco.slice(0, bloco.indexOf("]")).trim()
  const linhas = bloco.split("\n").slice(1)
  const q: QualificacaoIA = {}
  const lista = (s: string) => s.split(";").map((x) => x.trim()).filter(Boolean)
  for (const l of linhas) {
    if (l.startsWith("[")) break // próximo bloco/carimbo
    let m: RegExpMatchArray | null
    if ((m = l.match(/^Imóvel de interesse:\s*(.+)$/))) q.interesse = m[1].trim()
    else if (l.startsWith("Valor:")) {
      const g = (rot: string) => l.match(new RegExp(`${rot}:\\s*([^|]+)`))?.[1]?.trim()
      const v = (x?: string) => (x && x !== "—" ? x : undefined)
      q.valor = v(g("Valor")); q.regiao = v(g("Região")); q.tipo = v(g("Tipo"))
    } else if (l.startsWith("Pagamento:")) {
      const g = (rot: string) => l.match(new RegExp(`${rot}:\\s*([^|]+)`))?.[1]?.trim()
      const v = (x?: string) => (x && x !== "—" ? x : undefined)
      q.pagamento = v(g("Pagamento")); q.prazo = v(g("Prazo"))
    } else if ((m = l.match(/^Pontos positivos:\s*(.+)$/))) q.positivos = lista(m[1])
    else if ((m = l.match(/^Pontos negativos\/pendências:\s*(.+)$/))) q.negativos = lista(m[1])
    else if ((m = l.match(/^Resumo:\s*(.+)$/))) q.resumo = m[1].trim()
  }
  return { data, q }
}

function chipsQualificacao(q: QualificacaoIA) {
  const c: { rotulo: string; valor: string }[] = []
  if (q.interesse) c.push({ rotulo: "Interesse", valor: q.interesse })
  if (q.valor) c.push({ rotulo: "Faixa de valor", valor: q.valor })
  if (q.regiao) c.push({ rotulo: "Região", valor: q.regiao })
  if (q.tipo) c.push({ rotulo: "Tipo", valor: q.tipo })
  if (q.pagamento) c.push({ rotulo: "Pagamento", valor: q.pagamento })
  if (q.prazo) c.push({ rotulo: "Prazo", valor: q.prazo })
  if (q.negativos?.length) c.push({ rotulo: "Objeções", valor: q.negativos.join("; ") })
  return c
}

export interface ContextoMontagem {
  nomeUsuario: (id: string | null | undefined) => string
  nomeCampanha: (id: string | null | undefined) => string | null
}

const ETAPAS_IA = new Set(["atendimento_ia"])

/** Monta a jornada de UM lead fechado a partir das fontes já carregadas. */
export function montarJornada(
  lead: LeadRow,
  visitas: VisitaRow[],
  eventos: EventoRow[],
  logs: LogRow[],
  ctx: ContextoMontagem,
): JornadaCliente {
  const corretor = ctx.nomeUsuario(lead.corretor_id)
  const campanha = ctx.nomeCampanha(lead.meta_campaign_id) ?? lead.utm_campaign ?? null
  const fechadoEm = lead.fechado_em ?? lead.atualizado_em
  const etapas: EtapaJornada[] = []

  // 1) Entrada
  const entradaDet = [{ rotulo: "Corretor", valor: corretor }]
  if (campanha) entradaDet.unshift({ rotulo: "Campanha", valor: campanha })
  if (lead.referencia_imovel) entradaDet.push({ rotulo: "Imóvel", valor: lead.referencia_imovel })
  etapas.push({
    tipo: "entrada",
    quando: lead.criado_em,
    titulo: campanha ? "Entrou na campanha" : "Entrou como lead",
    descricao: campanha
      ? `Chegou pela campanha “${campanha}” e foi atendido pelo corretor ${corretor}.`
      : `Cadastrado via ${lead.origem || "origem não informada"} para o corretor ${corretor}.`,
    detalhes: entradaDet,
  })

  // 2) Reativação de base
  const logsReat = logs.filter((l) => /reativ/.test(l.event_type))
  const reatEm = lead.reativado_em ?? logsReat[0]?.created_at ?? null
  if (reatEm) {
    etapas.push({
      tipo: "reativacao",
      quando: reatEm,
      titulo: "Reativação de base",
      descricao: "O cliente estava parado e voltou ao funil pela reativação de base.",
      detalhes: lead.reativacoes_count ? [{ rotulo: "Reativações", valor: String(lead.reativacoes_count) }] : [],
    })
  }

  // 3) IA (entrada em atendimento_ia, ou handoff registrado pela IA, ou bloco de qualificação)
  const evIA = eventos.find((e) => e.status_novo && ETAPAS_IA.has(e.status_novo))
  const handoff = logs.find((l) => l.event_type === "ia_handoff_humano")
  const qual = extrairQualificacao(lead.observacoes)
  const passouPelaIA = Boolean(evIA || handoff || qual)
  if (passouPelaIA) {
    const quando = evIA?.ocorrido_em ?? handoff?.created_at ?? lead.criado_em
    etapas.push({
      tipo: "ia",
      quando,
      titulo: "IA atendeu",
      descricao: qual?.q.resumo ?? (qual ? "A IA qualificou o interesse do cliente." : "A IA fez o primeiro atendimento."),
      detalhes: qual ? chipsQualificacao(qual.q) : [],
    })
  }

  // 4) Conversa humana: primeira entrada em atendimento_humano (ou handoff da IA)
  const evHum = eventos.find((e) => e.status_novo === "atendimento_humano")
  const quandoHum = evHum?.ocorrido_em ?? handoff?.created_at
  if (quandoHum) {
    const quem = ctx.nomeUsuario(evHum?.responsavel_id ?? lead.corretor_id)
    etapas.push({
      tipo: "humano",
      quando: quandoHum,
      titulo: `${quem} assumiu a conversa`,
      descricao: passouPelaIA ? "A IA entregou o cliente já qualificado para atendimento humano." : "Atendimento humano direto, sem passagem pela IA.",
      detalhes: [{ rotulo: "Responsável", valor: quem }],
    })
  }

  // 5) Visitas
  for (const v of [...visitas].sort((a, b) => a.data.localeCompare(b.data))) {
    const hora = (v.horario ?? "").slice(0, 5)
    etapas.push({
      tipo: "visita",
      quando: `${v.data}T${hora || "12:00"}:00-03:00`,
      titulo: "Visita",
      descricao: `Visita marcada para ${fmtData(`${v.data}T12:00:00-03:00`)}${hora ? ` às ${hora}` : ""}.`,
      detalhes: v.referencias ? [{ rotulo: "Imóvel", valor: v.referencias }] : [],
    })
  }

  // 6) Fechamento
  const ref = lead.ref_fechamento || lead.referencia_imovel || "—"
  etapas.push({
    tipo: "fechamento",
    quando: fechadoEm,
    titulo: "Fechamento",
    descricao: lead.valor_proposta ? `Venda fechada por ${brl(lead.valor_proposta)}.` : "Venda fechada (valor não informado).",
    detalhes: [
      { rotulo: "Valor", valor: lead.valor_proposta ? brl(lead.valor_proposta) : "—" },
      { rotulo: "Imóvel", valor: ref },
    ],
  })

  etapas.sort((a, b) => new Date(a.quando).getTime() - new Date(b.quando).getTime())

  const dias = diasEntre(lead.criado_em, fechadoEm)
  const partes = [`${lead.nome} entrou em ${fmtData(lead.criado_em)}${campanha ? ` na campanha “${campanha}”` : ""} do corretor ${corretor}`]
  if (reatEm) partes.push("passou pela reativação de base")
  if (passouPelaIA) partes.push(qual?.q.resumo ? `foi atendido pela IA (${qual.q.resumo})` : "foi atendido pela IA")
  if (quandoHum) partes.push(`${ctx.nomeUsuario(evHum?.responsavel_id ?? lead.corretor_id)} conversou com o cliente`)
  if (visitas.length) partes.push(`visita para ${fmtData(`${visitas[0].data}T12:00:00-03:00`)}`)
  const resumo = `${partes.join(", ")}. Em ${fmtData(fechadoEm)} houve o fechamento${lead.valor_proposta ? ` no valor de ${brl(lead.valor_proposta)}` : ""} no imóvel ref. ${ref}, após ${dias} ${dias === 1 ? "dia" : "dias"}.`

  return {
    leadId: lead.id, nome: lead.nome, telefone: lead.telefone,
    corretorId: lead.corretor_id, corretorNome: corretor, campanha,
    origem: lead.origem || "—", imovelRef: ref, valor: lead.valor_proposta,
    fechadoEm, entradaEm: lead.criado_em, diasCiclo: dias, passouPelaIA, etapas, resumo,
  }
}

export { fmtData, fmtHora }
