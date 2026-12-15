import { ok, fail } from "@/lib/api/response"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { wsupabase } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"
import { montarJornada } from "@/lib/jornada/montar"
import type { EventoRow, LeadRow, LogRow, VisitaRow } from "@/lib/jornada/tipos"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const COLUNAS_LEAD =
  "id, nome, telefone, origem, status, observacoes, corretor_id, gestor_responsavel, meta_campaign_id, utm_campaign, referencia_imovel, ref_fechamento, valor_proposta, criado_em, fechado_em, atualizado_em, reativado_em, reativacoes_count"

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
  const leads = (leadsRaw ?? []) as unknown as LeadRow[]
  if (!leads.length) return ok({ jornadas: [], eventosDisponiveis: true })
  const ids = leads.map((l) => l.id)

  const [vis, evs, logs, usr, camp] = await Promise.all([
    wsupabase.from("visitas").select("lead_id, data, horario, referencias, corretor_id").in("lead_id", ids),
    wsupabase.from("lead_jornada_eventos").select("lead_id, tipo, status_anterior, status_novo, responsavel_id, ocorrido_em").in("lead_id", ids).order("ocorrido_em"),
    wsupabase.from("automation_logs").select("lead_id, event_type, event_title, created_at").in("lead_id", ids).in("event_type", ["ia_handoff_humano", "lead_resgatado_atendimento_ia", "lead_reativado_trafego_pago_reativacao_base"]).order("created_at"),
    wsupabase.from("usuarios").select("id, nome"),
    wsupabase.from("meta_campanhas").select("id, nome"),
  ])
  // Tabela de eventos ausente = migration 034 ainda não aplicada: segue com o que dá.
  const eventosDisponiveis = !evs.error

  const porLead = <T extends { lead_id: string | null }>(rows: T[] | null | undefined) => {
    const m = new Map<string, T[]>()
    for (const r of rows ?? []) if (r.lead_id) m.set(r.lead_id, [...(m.get(r.lead_id) ?? []), r])
    return m
  }
  const mVis = porLead(vis.data as unknown as VisitaRow[])
  const mEv = porLead((evs.data ?? []) as unknown as EventoRow[])
  const mLog = porLead(logs.data as unknown as LogRow[])
  const nomes = new Map((usr.data ?? []).map((u: { id: string; nome: string }) => [u.id, u.nome]))
  const camps = new Map((camp.data ?? []).map((c: { id: string; nome: string | null }) => [c.id, c.nome]))

  const jornadas = leads.map((l) =>
    montarJornada(l, mVis.get(l.id) ?? [], mEv.get(l.id) ?? [], mLog.get(l.id) ?? [], {
      nomeUsuario: (id) => (id && nomes.get(id)) || "Sem responsável",
      nomeCampanha: (id) => (id && camps.get(id)) || null,
    }),
  )
  return ok({ jornadas, eventosDisponiveis })
}
