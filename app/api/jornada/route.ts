import { ok, fail } from "@/lib/api/response"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { wsupabase } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"
import { normalizePhone } from "@/lib/labels"
import { lerTodasAsPaginas } from "@/lib/leads-store/paginar"
import { montarJornada, unirLeads } from "@/lib/jornada/montar"
import { carregarFluxo, lotes } from "@/lib/jornada/carregar"
import { contarFunil } from "@/lib/jornada/funil"
import type { EventoRow, LeadRow, LogRow, VisitaRow } from "@/lib/jornada/tipos"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const COLUNAS_LEAD =
  "id, nome, telefone, origem, status, observacoes, corretor_id, gestor_responsavel, meta_campaign_id, utm_campaign, referencia_imovel, ref_fechamento, valor_proposta, criado_em, fechado_em, negociando_em, atualizado_em, reativado_em, reativacoes_count"

/**
 * Funil da Patricia (só gestores).
 *  - GET /api/jornada            → todos os leads que entraram no fluxo + contagem do funil.
 *  - GET /api/jornada?lead=<id>  → linha do tempo completa de um lead.
 */
export async function GET(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)

  const leadId = new URL(request.url).searchParams.get("lead")
  try {
    if (leadId) return await detalhe(leadId)
    const fluxo = await carregarFluxo()
    const leads = fluxo.leads.sort((a, b) => b.entradaFluxoEm.localeCompare(a.entradaFluxoEm))
    return ok({ leads, funil: contarFunil(leads), respostasIA: fluxo.respostasIA, historicoDisponivel: fluxo.historicoDisponivel })
  } catch (e) {
    logger.error("jornada: erro", { error: e instanceof Error ? e.message : String(e) })
    return fail("Não foi possível carregar o funil.", 500)
  }
}

async function detalhe(id: string) {
  const { data: lr, error } = await wsupabase.from("leads").select(COLUNAS_LEAD).eq("id", id).maybeSingle()
  if (error || !lr) return fail("Lead não encontrado.", 404)
  const lead = lr as unknown as LeadRow

  // Outros cadastros do MESMO telefone (lead que sumiu e foi recadastrado, formatos diferentes de número).
  const tels = await lerTodasAsPaginas<{ id: string; telefone: string }>((de, ate) =>
    wsupabase.from("leads").select("id, telefone").order("id").range(de, ate) as unknown as PromiseLike<{ data: { id: string; telefone: string }[] | null; error: unknown }>,
  )
  const chave = normalizePhone(lead.telefone)
  const idsIrmaos = chave.length >= 8 ? (tels ?? []).filter((t) => t.id !== id && normalizePhone(t.telefone) === chave).map((t) => t.id) : []
  const irmaos: LeadRow[] = []
  for (const lote of lotes(idsIrmaos, 100)) {
    const { data } = await wsupabase.from("leads").select(COLUNAS_LEAD).in("id", lote)
    irmaos.push(...((data ?? []) as unknown as LeadRow[]))
  }
  const grupo = [id, ...idsIrmaos]

  const [vis, evs, logs, jobs, convs, usr, camp] = await Promise.all([
    wsupabase.from("visitas").select("lead_id, data, horario, referencias, corretor_id").in("lead_id", grupo),
    wsupabase.from("lead_jornada_eventos").select("lead_id, tipo, status_anterior, status_novo, responsavel_id, ocorrido_em").in("lead_id", grupo).order("ocorrido_em"),
    wsupabase.from("automation_logs").select("lead_id, event_type, event_title, created_at").in("lead_id", grupo)
      .in("event_type", ["ia_handoff_humano", "lead_resgatado_atendimento_ia", "lead_reativado_trafego_pago_reativacao_base", "ia_pausada_mensagem_manual", "lead_moved_automacao", "lead_moved_followup"]).order("created_at"),
    wsupabase.from("automation_jobs").select("lead_id, sent_at, scheduled_at").in("lead_id", grupo),
    wsupabase.from("conversations_ia").select("id, contact_id, started_at").in("contact_id", grupo),
    wsupabase.from("usuarios").select("id, nome"),
    wsupabase.from("meta_campanhas").select("id, nome"),
  ])

  const datasJob = (jobs.data ?? []).map((j: { sent_at: string | null; scheduled_at: string | null }) => j.sent_at ?? j.scheduled_at).filter(Boolean) as string[]
  const convRows = (convs.data ?? []) as { id: string; started_at: string | null }[]
  const datasConv = convRows.map((c) => c.started_at).filter(Boolean) as string[]
  let respostasIA = 0
  if (convRows.length) {
    const m = await lerTodasAsPaginas<{ id: string }>((de, ate) =>
      wsupabase.from("messages_ia").select("id").in("conversation_id", convRows.map((c) => c.id)).eq("role", "assistant").order("id").range(de, ate) as unknown as PromiseLike<{ data: { id: string }[] | null; error: unknown }>,
    )
    respostasIA = m?.length ?? 0
  }

  const nomes = new Map((usr.data ?? []).map((u: { id: string; nome: string }) => [u.id, u.nome]))
  const camps = new Map((camp.data ?? []).map((c: { id: string; nome: string | null }) => [c.id, c.nome]))
  const ord = <T,>(xs: T[], k: (x: T) => string) => [...xs].sort((a, b) => k(a).localeCompare(k(b)))

  const jornada = montarJornada(
    unirLeads(lead, irmaos),
    (vis.data ?? []) as unknown as VisitaRow[],
    ord((evs.data ?? []) as unknown as EventoRow[], (e) => e.ocorrido_em),
    ord((logs.data ?? []) as unknown as LogRow[], (l) => l.created_at),
    {
      nomeUsuario: (uid) => (uid && nomes.get(uid)) || "Sem responsável",
      nomeCampanha: (cid) => (cid && camps.get(cid)) || null,
    },
    {
      respostasIA,
      unificouCadastros: irmaos.length > 0,
      primeiraAutomacaoEm: datasJob.sort()[0] ?? null,
      conversaIAEm: datasConv.sort()[0] ?? null,
    },
  )
  return ok({ jornada })
}
