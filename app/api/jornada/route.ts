import { ok, fail } from "@/lib/api/response"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { wsupabase } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"
import { normalizePhone } from "@/lib/labels"
import { lerTodasAsPaginas } from "@/lib/leads-store/paginar"
import { montarJornada, unirLeads } from "@/lib/jornada/montar"
import type { EventoRow, LeadRow, LogRow, VisitaRow } from "@/lib/jornada/tipos"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const COLUNAS_LEAD =
  "id, nome, telefone, origem, status, observacoes, corretor_id, gestor_responsavel, meta_campaign_id, utm_campaign, referencia_imovel, ref_fechamento, valor_proposta, criado_em, fechado_em, negociando_em, atualizado_em, reativado_em, reativacoes_count"

const lotes = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

/** Jornada de cada cliente que comprou (status "fechado"), mais recentes primeiro. Só gestores. */
export async function GET(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)

  const limite = Math.min(Math.max(Number(new URL(request.url).searchParams.get("limite")) || 200, 1), 500)

  const { data: leadsRaw, error } = await wsupabase
    .from("leads")
    .select(COLUNAS_LEAD)
    .eq("status", "fechado")
    .order("fechado_em", { ascending: false, nullsFirst: false })
    .limit(limite)
  if (error) {
    logger.error("jornada: erro ao ler leads", { error: error.message })
    return fail("Não foi possível carregar os clientes.", 500)
  }
  const fechados = (leadsRaw ?? []) as unknown as LeadRow[]
  if (!fechados.length) return ok({ jornadas: [], eventosDisponiveis: true })

  // Outros cadastros do MESMO telefone (lead que sumiu e foi recadastrado, formatos diferentes de número).
  const todosTel = await lerTodasAsPaginas<{ id: string; telefone: string }>((de, ate) =>
    wsupabase.from("leads").select("id, telefone").order("id").range(de, ate) as unknown as PromiseLike<{ data: { id: string; telefone: string }[] | null; error: unknown }>,
  )
  const porTelefone = new Map<string, string[]>()
  for (const t of todosTel ?? []) {
    const k = normalizePhone(t.telefone)
    if (k.length >= 8) porTelefone.set(k, [...(porTelefone.get(k) ?? []), t.id])
  }
  const idsFechados = new Set(fechados.map((l) => l.id))
  const idsExtras = new Set<string>()
  for (const l of fechados) for (const id of porTelefone.get(normalizePhone(l.telefone)) ?? []) if (!idsFechados.has(id)) idsExtras.add(id)
  const extras: LeadRow[] = []
  for (const lote of lotes([...idsExtras], 100)) {
    const { data } = await wsupabase.from("leads").select(COLUNAS_LEAD).in("id", lote)
    extras.push(...((data ?? []) as unknown as LeadRow[]))
  }
  const extrasPorId = new Map(extras.map((l) => [l.id, l]))

  const ids = [...idsFechados, ...idsExtras]
  const lerPorLotes = async <T,>(fn: (lote: string[]) => PromiseLike<{ data: unknown; error: unknown }>) => {
    const out: T[] = []
    let falhou = false
    for (const lote of lotes(ids, 100)) {
      const r = await fn(lote)
      if (r.error) falhou = true
      out.push(...((r.data ?? []) as T[]))
    }
    return { rows: out, falhou }
  }

  const [vis, evs, logs] = await Promise.all([
    lerPorLotes<VisitaRow>((l) => wsupabase.from("visitas").select("lead_id, data, horario, referencias, corretor_id").in("lead_id", l)),
    lerPorLotes<EventoRow>((l) => wsupabase.from("lead_jornada_eventos").select("lead_id, tipo, status_anterior, status_novo, responsavel_id, ocorrido_em").in("lead_id", l).order("ocorrido_em")),
    lerPorLotes<LogRow>((l) => wsupabase.from("automation_logs").select("lead_id, event_type, event_title, created_at").in("lead_id", l).in("event_type", ["ia_handoff_humano", "lead_resgatado_atendimento_ia", "lead_reativado_trafego_pago_reativacao_base", "ia_pausada_mensagem_manual", "lead_moved_automacao", "lead_moved_followup"]).order("created_at")),
  ])
  const eventosDisponiveis = !evs.falhou

  // Primeiro job de automação com envio e início da conversa da IA, por lead.
  const primeiraAutomacao = new Map<string, string>()
  const conversaIA = new Map<string, string>()
  const menorData = (m: Map<string, string>, k: string, v: string | null | undefined) => {
    if (v && (!m.get(k) || v < m.get(k)!)) m.set(k, v)
  }
  try {
    const jobs = await lerPorLotes<{ lead_id: string; sent_at: string | null; scheduled_at: string | null }>((l) =>
      wsupabase.from("automation_jobs").select("lead_id, sent_at, scheduled_at").in("lead_id", l),
    )
    for (const j of jobs.rows) menorData(primeiraAutomacao, j.lead_id, j.sent_at ?? j.scheduled_at)
  } catch (e) {
    logger.warn("jornada: não foi possível ler jobs de automação", { error: e instanceof Error ? e.message : String(e) })
  }

  // Respostas da IA por lead (conversas da IA usam o id do lead como contact_id).
  const respostasIA = new Map<string, number>()
  try {
    for (const lote of lotes(ids, 100)) {
      const { data: convs } = await wsupabase.from("conversations_ia").select("id, contact_id, started_at").in("contact_id", lote)
      for (const c of (convs ?? []) as { contact_id: string | null; started_at: string | null }[]) if (c.contact_id) menorData(conversaIA, c.contact_id, c.started_at)
      const convDe = new Map((convs ?? []).map((c: { id: string; contact_id: string | null }) => [c.id, c.contact_id]))
      for (const lc of lotes([...convDe.keys()], 80)) {
        const msgs = await lerTodasAsPaginas<{ conversation_id: string }>((de, ate) =>
          wsupabase.from("messages_ia").select("conversation_id").in("conversation_id", lc).eq("role", "assistant").order("id").range(de, ate) as unknown as PromiseLike<{ data: { conversation_id: string }[] | null; error: unknown }>,
        )
        for (const m of msgs ?? []) {
          const lead = convDe.get(m.conversation_id)
          if (lead) respostasIA.set(lead, (respostasIA.get(lead) ?? 0) + 1)
        }
      }
    }
  } catch (e) {
    logger.warn("jornada: não foi possível contar respostas da IA", { error: e instanceof Error ? e.message : String(e) })
  }

  const [usr, camp] = await Promise.all([
    wsupabase.from("usuarios").select("id, nome"),
    wsupabase.from("meta_campanhas").select("id, nome"),
  ])
  const nomes = new Map((usr.data ?? []).map((u: { id: string; nome: string }) => [u.id, u.nome]))
  const camps = new Map((camp.data ?? []).map((c: { id: string; nome: string | null }) => [c.id, c.nome]))

  const agrupar = <T extends { lead_id: string | null }>(rows: T[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) if (r.lead_id) m.set(r.lead_id, [...(m.get(r.lead_id) ?? []), r])
    return m
  }
  const mVis = agrupar(vis.rows), mEv = agrupar(evs.rows), mLog = agrupar(logs.rows)

  const jornadas = fechados.map((l) => {
    const irmaos = (porTelefone.get(normalizePhone(l.telefone)) ?? []).filter((id) => id !== l.id).map((id) => extrasPorId.get(id) ?? fechados.find((f) => f.id === id)).filter(Boolean) as LeadRow[]
    const grupo = [l.id, ...irmaos.map((i) => i.id)]
    const juntar = <T,>(m: Map<string, T[]>) => grupo.flatMap((id) => m.get(id) ?? [])
    return montarJornada(
      unirLeads(l, irmaos),
      juntar(mVis),
      juntar(mEv).sort((a, b) => a.ocorrido_em.localeCompare(b.ocorrido_em)),
      juntar(mLog).sort((a, b) => a.created_at.localeCompare(b.created_at)),
      {
        nomeUsuario: (id) => (id && nomes.get(id)) || "Sem responsável",
        nomeCampanha: (id) => (id && camps.get(id)) || null,
      },
      {
        respostasIA: grupo.reduce((n, id) => n + (respostasIA.get(id) ?? 0), 0),
        unificouCadastros: irmaos.length > 0,
        primeiraAutomacaoEm: grupo.map((id) => primeiraAutomacao.get(id)).filter(Boolean).sort()[0] ?? null,
        conversaIAEm: grupo.map((id) => conversaIA.get(id)).filter(Boolean).sort()[0] ?? null,
      },
    )
  })
  // Cada jornada traz `noFluxo`; a tela mostra por padrão só quem passou pelo fluxo da Patricia.
  const noFluxo = jornadas.filter((j) => j.noFluxo)
  return ok({ jornadas, totalNoFluxo: noFluxo.length, totalFechados: jornadas.length, eventosDisponiveis })
}
