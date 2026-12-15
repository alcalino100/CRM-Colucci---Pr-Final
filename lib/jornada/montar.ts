import { STATUS_LABEL } from "@/lib/labels"
import type { LeadStatus } from "@/lib/mock-data"
import type {
  EtapaJornada, EventoRow, JornadaCliente, LeadRow, LogRow, QualificacaoIA, VisitaRow,
} from "./tipos"

const TZ = "America/Sao_Paulo"
const fmtData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ })
const fmtHora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })

/** Estimativa conservadora de quanto tempo uma atendente gastaria por resposta que a IA enviou. */
export const MINUTOS_POR_RESPOSTA_IA = 3

/** "45 s", "12 min", "3 h 20 min", "5 dias". */
export function fmtTempo(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return "menos de 1 min"
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h${min % 60 ? ` ${min % 60} min` : ""}`
  const d = Math.round(ms / 86_400_000)
  return `${d} ${d === 1 ? "dia" : "dias"}`
}

/** Minutos → "2 h 30 min" / "45 min". */
export function fmtMinutos(min: number): string {
  if (min < 1) return "0 min"
  return fmtTempo(min * 60_000)
}

/**
 * Une cadastros do MESMO telefone (ex.: lead sumiu do CRM e foi recadastrado): a jornada parte do
 * cadastro mais antigo e junta campanha, reativação e observações de todos. `principal` é o fechado.
 */
export function unirLeads(principal: LeadRow, outros: LeadRow[]): LeadRow {
  if (!outros.length) return principal
  const todos = [...outros, principal].sort((a, b) => a.criado_em.localeCompare(b.criado_em))
  const primeiro = todos[0]
  return {
    ...principal,
    criado_em: primeiro.criado_em,
    meta_campaign_id: todos.find((l) => l.meta_campaign_id)?.meta_campaign_id ?? null,
    utm_campaign: todos.find((l) => l.utm_campaign)?.utm_campaign ?? null,
    referencia_imovel: principal.referencia_imovel || primeiro.referencia_imovel,
    observacoes: todos.map((l) => l.observacoes ?? "").filter(Boolean).join("\n"),
    negociando_em: todos.map((l) => l.negociando_em).filter(Boolean).sort()[0] ?? null,
    reativado_em: todos.map((l) => l.reativado_em).filter(Boolean).sort()[0] ?? null,
    reativacoes_count: todos.reduce((n, l) => n + (l.reativacoes_count ?? 0), 0),
  }
}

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

const menor = (...xs: (string | null | undefined)[]) => xs.filter((x): x is string => Boolean(x)).sort()[0] ?? null
const primeiroEvento = (eventos: EventoRow[], ...status: string[]) =>
  eventos.find((e) => e.status_novo && status.includes(e.status_novo))
const primeiroLog = (logs: LogRow[], ...tipos: string[]) => logs.find((l) => tipos.includes(l.event_type))

/**
 * Entrou no fluxo da Patricia? (automação → atendimento IA → follow-up → aguardando atendimento).
 * Basta UM sinal em qualquer cadastro do cliente: job de automação, conversa da IA, log de movimentação
 * do fluxo, ou passagem por essas etapas no histórico. Mensagem manual isolada NÃO conta.
 */
export function entrouNoFluxo(s: { automacaoEm: string | null; iaEm: string | null; followupEm: string | null; aguardandoEm: string | null; passouPelaIA: boolean }): boolean {
  return Boolean(s.automacaoEm || s.iaEm || s.followupEm || s.aguardandoEm || s.passouPelaIA)
}

export interface ExtraMontagem {
  respostasIA?: number
  unificouCadastros?: boolean
  /** Primeira mensagem/job de automação do cliente (qualquer cadastro). */
  primeiraAutomacaoEm?: string | null
  /** Início da primeira conversa da IA com o cliente. */
  conversaIAEm?: string | null
  /** Quando o lead entrou em "negociando". */
  negociandoEm?: string | null
  /** ISO do "agora" (testes); padrão: relógio atual. Usado como fim da jornada de quem ainda não fechou. */
  agora?: string
}

/** Monta a jornada de UM lead fechado a partir das fontes já carregadas. */
export function montarJornada(
  lead: LeadRow,
  visitas: VisitaRow[],
  eventos: EventoRow[],
  logs: LogRow[],
  ctx: ContextoMontagem,
  extra: ExtraMontagem = {},
): JornadaCliente {
  const corretor = ctx.nomeUsuario(lead.corretor_id)
  const campanha = ctx.nomeCampanha(lead.meta_campaign_id) ?? lead.utm_campaign ?? null
  const fechado = lead.status === "fechado"
  const fechadoEm = fechado ? (lead.fechado_em ?? lead.atualizado_em) : null
  const fim = fechadoEm ?? extra.agora ?? new Date().toISOString()
  const etapas: EtapaJornada[] = []

  // Entrada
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

  // Reativação de base
  const reatEm = lead.reativado_em ?? logs.find((l) => /reativ/.test(l.event_type))?.created_at ?? null
  if (reatEm) {
    etapas.push({
      tipo: "reativacao",
      quando: reatEm,
      titulo: "Reativação de base",
      descricao: "O cliente estava parado e voltou ao funil pela reativação de base.",
      detalhes: lead.reativacoes_count ? [{ rotulo: "Reativações", valor: String(lead.reativacoes_count) }] : [],
    })
  }

  // 1) Automação
  const automacaoEm = menor(
    extra.primeiraAutomacaoEm,
    primeiroLog(logs, "lead_moved_automacao")?.created_at,
    primeiroEvento(eventos, "em_automacao")?.ocorrido_em,
  )
  if (automacaoEm) {
    etapas.push({
      tipo: "automacao",
      quando: automacaoEm,
      titulo: "Entrou na automação",
      descricao: "O cliente entrou no fluxo automático e recebeu a primeira mensagem.",
      detalhes: [],
    })
  }

  // 2) Atendimento da IA
  const handoff = primeiroLog(logs, "ia_handoff_humano")
  const qual = extrairQualificacao(lead.observacoes)
  const respostasIA = extra.respostasIA ?? 0
  const iaEm = menor(
    primeiroEvento(eventos, "atendimento_ia")?.ocorrido_em,
    extra.conversaIAEm,
    primeiroLog(logs, "lead_resgatado_atendimento_ia")?.created_at,
  )
  const passouPelaIA = Boolean(iaEm || handoff || qual || respostasIA > 0)
  if (passouPelaIA) {
    etapas.push({
      tipo: "ia",
      quando: iaEm ?? handoff?.created_at ?? automacaoEm ?? lead.criado_em,
      titulo: "IA atendeu",
      descricao: qual?.q.resumo ?? (qual ? "A IA qualificou o interesse do cliente." : "A IA fez o primeiro atendimento."),
      detalhes: qual ? chipsQualificacao(qual.q) : [],
    })
  }

  // 3) Follow-up
  const followupEm = menor(primeiroLog(logs, "lead_moved_followup")?.created_at, primeiroEvento(eventos, "em_followup")?.ocorrido_em)
  if (followupEm) {
    etapas.push({
      tipo: "followup",
      quando: followupEm,
      titulo: "Follow-up",
      descricao: "O cliente não respondeu a tempo e entrou na régua de follow-up.",
      detalhes: [],
    })
  }

  // 4) Aguardando atendimento (Patricia ou corretor)
  const evAguardando = primeiroEvento(eventos, "atendimento_humano")
  const aguardandoEm = menor(evAguardando?.ocorrido_em, handoff?.created_at)
  const dono = ctx.nomeUsuario(evAguardando?.responsavel_id ?? lead.corretor_id)
  if (aguardandoEm) {
    etapas.push({
      tipo: "aguardando",
      quando: aguardandoEm,
      titulo: "Aguardando atendimento",
      descricao: passouPelaIA ? `A IA entregou o cliente já qualificado e ele aguardou ${dono}.` : `O cliente ficou aguardando atendimento de ${dono}.`,
      detalhes: [{ rotulo: "Responsável", valor: dono }],
    })
  }

  // 5) Humano assumiu (primeira mensagem manual depois da fila; sem fila, a primeira mensagem manual)
  const pausas = logs.filter((l) => l.event_type === "ia_pausada_mensagem_manual").map((l) => l.created_at).sort()
  const assumiuEm = (aguardandoEm ? pausas.find((t) => t >= aguardandoEm) : pausas[0]) ?? null
  if (assumiuEm) {
    etapas.push({
      tipo: "humano",
      quando: assumiuEm,
      titulo: `${dono} assumiu a conversa`,
      descricao: "Atendimento humano em andamento.",
      detalhes: [{ rotulo: "Responsável", valor: dono }],
    })
  }

  // 6) Visitas
  for (const v of [...visitas].sort((a, b) => a.data.localeCompare(b.data))) {
    const hora = (v.horario ?? "").slice(0, 5)
    etapas.push({
      tipo: "visita",
      quando: `${v.data}T${hora || "12:00"}:00-03:00`,
      titulo: "Visita agendada",
      descricao: `Visita marcada para ${fmtData(`${v.data}T12:00:00-03:00`)}${hora ? ` às ${hora}` : ""}.`,
      detalhes: v.referencias ? [{ rotulo: "Imóvel", valor: v.referencias }] : [],
    })
  }

  // 7) Negociação
  const negociandoEm = menor(extra.negociandoEm, lead.negociando_em, primeiroEvento(eventos, "negociando")?.ocorrido_em)
  if (negociandoEm && new Date(negociandoEm) <= new Date(fim)) {
    etapas.push({
      tipo: "negociacao",
      quando: negociandoEm,
      titulo: "Negociação",
      descricao: "Proposta em negociação com o cliente.",
      detalhes: lead.valor_proposta ? [{ rotulo: "Proposta", valor: brl(lead.valor_proposta) }] : [],
    })
  }

  // 8) Fechamento
  const ref = lead.ref_fechamento || lead.referencia_imovel || "—"
  if (fechado && fechadoEm) {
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
  }

  etapas.sort((a, b) => new Date(a.quando).getTime() - new Date(b.quando).getTime())
  etapas.forEach((e, i) => {
    if (i > 0) e.desdeAnterior = fmtTempo(Math.max(0, new Date(e.quando).getTime() - new Date(etapas[i - 1].quando).getTime()))
  })
  const primeiroAtend = etapas.find((e) => e.tipo === "ia" || e.tipo === "aguardando" || e.tipo === "humano")

  const dias = diasEntre(lead.criado_em, fim)
  const partes = [`${lead.nome} entrou em ${fmtData(lead.criado_em)}${campanha ? ` na campanha “${campanha}”` : ""} do corretor ${corretor}`]
  if (reatEm) partes.push("passou pela reativação de base")
  if (automacaoEm) partes.push("entrou na automação")
  if (passouPelaIA) partes.push(qual?.q.resumo ? `foi atendido pela IA (${qual.q.resumo})` : "foi atendido pela IA")
  if (followupEm) partes.push("recebeu follow-up")
  if (aguardandoEm || assumiuEm) partes.push(`${dono} atendeu o cliente`)
  if (visitas.length) partes.push(`visita para ${fmtData(`${visitas[0].data}T12:00:00-03:00`)}`)
  const situacao = STATUS_LABEL[lead.status as LeadStatus] ?? lead.status
  const resumo = fechado && fechadoEm
    ? `${partes.join(", ")}. Em ${fmtData(fechadoEm)} houve o fechamento${lead.valor_proposta ? ` no valor de ${brl(lead.valor_proposta)}` : ""} no imóvel ref. ${ref}, após ${dias} ${dias === 1 ? "dia" : "dias"}.`
    : `${partes.join(", ")}. Situação atual: ${situacao}, há ${dias} ${dias === 1 ? "dia" : "dias"} no CRM.`

  return {
    leadId: lead.id, nome: lead.nome, telefone: lead.telefone,
    corretorId: lead.corretor_id, corretorNome: corretor, campanha,
    origem: lead.origem || "—", imovelRef: ref, valor: lead.valor_proposta,
    fechadoEm, fechado, situacao, entradaEm: lead.criado_em, diasCiclo: dias,
    tempoTotalMs: Math.max(0, new Date(fim).getTime() - new Date(lead.criado_em).getTime()),
    primeiroAtendimentoMs: primeiroAtend ? Math.max(0, new Date(primeiroAtend.quando).getTime() - new Date(lead.criado_em).getTime()) : null,
    respostasIA, minutosEconomizados: respostasIA * MINUTOS_POR_RESPOSTA_IA,
    unificouCadastros: extra.unificouCadastros ?? false,
    noFluxo: entrouNoFluxo({ automacaoEm, iaEm, followupEm, aguardandoEm, passouPelaIA }),
    passouPelaIA, etapas, resumo,
  }
}

export { fmtData, fmtHora }
