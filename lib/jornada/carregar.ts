import { wsupabase } from "@/lib/whatsapp/server"
import { lerTodasAsPaginas } from "@/lib/leads-store/paginar"
import { logger } from "@/lib/logger"
import { normalizePhone } from "@/lib/labels"
import { resumirLead, type LeadFluxo, type LeadResumo, type SinaisFluxo } from "./funil"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const lotes = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

type Pag<T> = PromiseLike<{ data: T[] | null; error: unknown }>
const todas = <T,>(f: (de: number, ate: number) => unknown) => lerTodasAsPaginas<T>((de, ate) => f(de, ate) as Pag<T>)

const COLUNAS_RESUMO =
  "id, nome, telefone, origem, status, corretor_id, criado_em, valor_proposta, referencia_imovel, ref_fechamento, fechado_em, negociando_em"

export interface Fluxo {
  leads: LeadFluxo[]
  /** Respostas da IA somadas em todos os leads do fluxo (para a estimativa de tempo economizado). */
  respostasIA: number
  historicoDisponivel: boolean
}

/**
 * Lê TODOS os leads que entraram no fluxo da Patricia: job de automação, conversa da IA, log de
 * movimentação do fluxo ou passagem pelas etapas do fluxo no histórico (`lead_jornada_eventos`).
 */
export async function carregarFluxo(): Promise<Fluxo> {
  const sinais = new Map<string, SinaisFluxo>()
  const set = (id: string, c: keyof SinaisFluxo, v: string | null | undefined) => {
    const s = sinais.get(id) ?? {}
    if (v && (!s[c] || v < s[c]!)) s[c] = v
    sinais.set(id, s)
  }

  const [jobs, convs, logs, evs] = await Promise.all([
    todas<{ lead_id: string; sent_at: string | null; scheduled_at: string | null }>((de, ate) =>
      wsupabase.from("automation_jobs").select("lead_id, sent_at, scheduled_at").order("id").range(de, ate)),
    todas<{ id: string; contact_id: string | null; started_at: string | null }>((de, ate) =>
      wsupabase.from("conversations_ia").select("id, contact_id, started_at").order("id").range(de, ate)),
    todas<{ lead_id: string | null; event_type: string; created_at: string }>((de, ate) =>
      wsupabase.from("automation_logs").select("lead_id, event_type, created_at")
        .in("event_type", ["lead_moved_automacao", "lead_moved_followup", "ia_handoff_humano", "lead_resgatado_atendimento_ia"])
        .order("created_at").order("id").range(de, ate)),
    todas<{ lead_id: string; status_novo: string | null; ocorrido_em: string }>((de, ate) =>
      wsupabase.from("lead_jornada_eventos").select("lead_id, status_novo, ocorrido_em")
        .in("status_novo", ["em_automacao", "atendimento_ia", "em_followup", "atendimento_humano"])
        .order("ocorrido_em").order("id").range(de, ate)),
  ])

  for (const j of jobs ?? []) if (j.lead_id) set(j.lead_id, "automacao", j.sent_at ?? j.scheduled_at ?? "9999")
  const convPorLead = new Map<string, string[]>()
  for (const c of convs ?? []) {
    if (c.contact_id && UUID.test(c.contact_id)) {
      set(c.contact_id, "ia", c.started_at ?? "9999")
      convPorLead.set(c.contact_id, [...(convPorLead.get(c.contact_id) ?? []), c.id])
    }
  }
  for (const l of logs ?? []) {
    if (!l.lead_id) continue
    if (l.event_type === "lead_moved_automacao") set(l.lead_id, "automacao", l.created_at)
    else if (l.event_type === "lead_moved_followup") set(l.lead_id, "followup", l.created_at)
    else if (l.event_type === "ia_handoff_humano") { set(l.lead_id, "aguardando", l.created_at); set(l.lead_id, "ia", l.created_at) }
    else set(l.lead_id, "ia", l.created_at)
  }
  for (const e of evs ?? []) {
    const c = ({ em_automacao: "automacao", atendimento_ia: "ia", em_followup: "followup", atendimento_humano: "aguardando" } as const)[e.status_novo as "em_automacao"]
    if (c) set(e.lead_id, c, e.ocorrido_em)
  }

  // Leads do fluxo + dados leves (sem observações, que são grandes).
  const ids = [...sinais.keys()].filter((id) => UUID.test(id))
  const idsFluxo = new Set(ids)
  const rows = new Map<string, LeadResumo>()
  for (const lote of lotes(ids, 100)) {
    const { data } = await wsupabase.from("leads").select(COLUNAS_RESUMO).in("id", lote)
    for (const l of (data ?? []) as unknown as LeadResumo[]) rows.set(l.id, l)
  }
  // Quem fechou/negociou/agendou visita pode ter sido RECADASTRADO (telefone igual, outro lead).
  // Traz esses cadastros avançados para o mesmo cliente herdar o avanço.
  const avancados = await todas<LeadResumo>((de, ate) =>
    wsupabase.from("leads").select(COLUNAS_RESUMO).in("status", ["fechado", "negociando", "visita agendada"]).order("id").range(de, ate))
  for (const l of avancados ?? []) if (!rows.has(l.id)) rows.set(l.id, l)

  const visitas = await todas<{ lead_id: string; data: string; horario: string | null }>((de, ate) =>
    wsupabase.from("visitas").select("lead_id, data, horario").order("id").range(de, ate))
  for (const v of visitas ?? []) set(v.lead_id, "visita", `${v.data}T${(v.horario ?? "12:00").slice(0, 5)}:00-03:00`)

  const { data: usr } = await wsupabase.from("usuarios").select("id, nome")
  const nomes = new Map((usr ?? []).map((u: { id: string; nome: string }) => [u.id, u.nome]))

  // Um cliente = um telefone. Agrupa cadastros, une os sinais e usa o cadastro mais avançado como atual.
  const grupos = new Map<string, LeadResumo[]>()
  for (const l of rows.values()) {
    const k = normalizePhone(l.telefone)
    const chave = k.length >= 8 ? k : l.id
    grupos.set(chave, [...(grupos.get(chave) ?? []), l])
  }
  const RANK: Record<string, number> = { fechado: 3, negociando: 2, "visita agendada": 1 }
  const leads: LeadFluxo[] = []
  for (const membros of grupos.values()) {
    if (!membros.some((m) => idsFluxo.has(m.id))) continue
    const rep = [...membros].sort((a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0) || b.criado_em.localeCompare(a.criado_em))[0]
    const uniao: SinaisFluxo = {}
    for (const m of membros) {
      const sm = sinais.get(m.id) ?? {}
      for (const c of Object.keys(sm) as (keyof SinaisFluxo)[]) {
        const v = sm[c]
        if (v && (!uniao[c] || v < uniao[c]!)) uniao[c] = v
      }
    }
    if (uniao.automacao === "9999") uniao.automacao = membros.map((m) => m.criado_em).sort()[0]
    if (uniao.ia === "9999") uniao.ia = null
    leads.push(resumirLead({ ...rep, criado_em: membros.map((m) => m.criado_em).sort()[0] }, uniao, (rep.corretor_id && nomes.get(rep.corretor_id)) || "Sem responsável"))
  }

  // Respostas da IA (estimativa de tempo economizado).
  let respostasIA = 0
  try {
    const idsConv = ids.flatMap((id) => convPorLead.get(id) ?? [])
    for (const lc of lotes(idsConv, 80)) {
      const m = await todas<{ id: string }>((de, ate) =>
        wsupabase.from("messages_ia").select("id").in("conversation_id", lc).eq("role", "assistant").order("id").range(de, ate))
      respostasIA += m?.length ?? 0
    }
  } catch (e) {
    logger.warn("jornada: não foi possível contar respostas da IA", { error: e instanceof Error ? e.message : String(e) })
  }

  return { leads, respostasIA, historicoDisponivel: evs !== null }
}
