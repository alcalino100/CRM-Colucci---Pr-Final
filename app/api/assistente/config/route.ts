import { z } from "zod"
import { exigirGestor } from "@/lib/auth/sessao"
import { fail, ok } from "@/lib/api/response"
import { parseBody } from "@/lib/api/validate"
import { CAPACIDADES, normalizarCapacidades } from "@/lib/assistente/capacidades"
import { CONFIG_PADRAO } from "@/lib/assistente/repositorio"
import { resolverClaude } from "@/lib/assistente/ia-claude"
import { obterProvider } from "@/lib/assistente/provider-factory"
import { repositorioSupabase, tabelaAusente } from "@/lib/assistente/repositorio-supabase"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { providerFromModel } from "@/lib/ai/generateResponse"
import { logger } from "@/lib/logger"
import { instanceDoCanal, ehCanalOficial, phoneNumberIdDoCanal } from "@/lib/whatsapp-oficial/config"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const digitos = (s: string) => s.replace(/\D/g, "")

const Corpo = z.object({
  ativo: z.boolean().optional(),
  instancias: z.array(z.string().min(1).max(80)).max(30).optional(),
  numerosTeste: z.array(z.string().max(20).transform(digitos).refine((d) => d.length >= 10 && d.length <= 13, "Número inválido")).max(20).optional(),
  capacidades: z.object(Object.fromEntries(CAPACIDADES.map((c) => [c.id, z.boolean()])) as Record<string, z.ZodBoolean>).partial().optional(),
  usarIa: z.boolean().optional(),
  aiAgentId: z.string().max(80).optional(),
})

async function opcoes() {
  const out = { instancias: [] as string[], canaisOficiais: [] as { instanceName: string; nome: string; modo: string; ativo: boolean }[], agentesClaude: [] as { id: string; nome: string }[] }
  try {
    const admin = getSupabaseAdmin() as any
    const { data: inst } = await admin.from("whatsapp_instancias").select("instance_name").limit(100)
    out.instancias = (inst ?? []).map((i: { instance_name: string }) => i.instance_name).filter(Boolean)
    const { data: canais } = await admin.from("whatsapp_oficial_canais").select("nome, phone_number_id, modo, ativo").limit(20)
    out.canaisOficiais = (canais ?? []).map((c: { nome: string; phone_number_id: string; modo: string | null; ativo: boolean | null }) => ({ instanceName: instanceDoCanal(c.phone_number_id), nome: c.nome, modo: c.modo ?? "manual", ativo: c.ativo !== false }))
    const { data: ag } = await admin.from("ai_agents").select("id,name,model_name").limit(50)
    out.agentesClaude = (ag ?? []).filter((a: { model_name?: string }) => providerFromModel(a.model_name) === "claude").map((a: { id: string; name: string }) => ({ id: a.id, nome: a.name }))
  } catch { /* opções são auxiliares */ }
  return out
}

/**
 * Quem recebe a mensagem no canal oficial é decidido pelo "modo" do canal (manual | assistente | ia).
 * Marcar o canal aqui liga o modo "assistente"; desmarcar volta para "manual". Canais em modo "ia" não são tocados.
 */
async function sincronizarModoDosCanaisOficiais(instancias: string[]) {
  try {
    const admin = getSupabaseAdmin() as any
    const { data: canais } = await admin.from("whatsapp_oficial_canais").select("phone_number_id, modo")
    for (const c of (canais ?? []) as { phone_number_id: string; modo: string | null }[]) {
      const marcado = instancias.some((i) => ehCanalOficial(i) && phoneNumberIdDoCanal(i) === c.phone_number_id)
      const modo = c.modo ?? "manual"
      if (marcado && modo === "manual") await admin.from("whatsapp_oficial_canais").update({ modo: "assistente" }).eq("phone_number_id", c.phone_number_id)
      else if (!marcado && modo === "assistente") await admin.from("whatsapp_oficial_canais").update({ modo: "manual" }).eq("phone_number_id", c.phone_number_id)
    }
  } catch (e) {
    logger.error("assistente: não consegui sincronizar o modo dos canais oficiais", { error: e instanceof Error ? e.message : String(e) })
  }
}

async function estado(aiAgentId?: string) {
  const res = await resolverClaude(aiAgentId)
  return { provedor: obterProvider().nome, audio: process.env.OPENAI_API_KEY ? "whisper" : process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY ? "gemini" : null, iaDisponivel: !!res, iaOrigem: res?.cred.origem ?? null, iaModelo: res?.cred.modeloAgente ?? null, iaAgente: res?.persona?.nome ?? null, ...(await opcoes()) }
}

export async function GET(req: Request) {
  const auth = exigirGestor(req)
  if (!auth.ok) return fail(auth.erro, auth.status)
  if (!process.env.SUPABASE_SECRET_KEY) return ok({ fonte: "demonstracao", config: CONFIG_PADRAO, provedor: obterProvider().nome, iaDisponivel: false, iaOrigem: null, instancias: [], agentesClaude: [] })
  try {
    const config = await repositorioSupabase.obterConfig()
    return ok({ fonte: "banco", config, ...(await estado(config.aiAgentId)) })
  } catch (e) {
    if (!tabelaAusente(e)) logger.error("assistente: erro ao ler config", { error: e instanceof Error ? e.message : String(e) })
    return ok({ fonte: "demonstracao", config: CONFIG_PADRAO, ...(await estado()) })
  }
}

export async function PUT(req: Request) {
  const auth = exigirGestor(req)
  if (!auth.ok) return fail(auth.erro, auth.status)
  const parsed = await parseBody(req, Corpo)
  if (!parsed.success) return parsed.response
  if (!process.env.SUPABASE_SECRET_KEY) return fail("Servidor sem SUPABASE_SECRET_KEY configurada.", 500)
  try {
    const atual = await repositorioSupabase.obterConfig()
    const { capacidades, ...resto } = parsed.data
    const config = await repositorioSupabase.salvarConfig({ ...resto, ...(capacidades ? { capacidades: normalizarCapacidades({ ...atual.capacidades, ...capacidades }) } : {}) })
    if (parsed.data.instancias) await sincronizarModoDosCanaisOficiais(parsed.data.instancias)
    return ok({ fonte: "banco", config })
  } catch (e) {
    if (tabelaAusente(e)) return fail("As tabelas do assistente ainda não existem. Aplique a migration 20261119120000_assistente_virtual.sql no Supabase.", 503)
    logger.error("assistente: erro ao salvar config", { error: e instanceof Error ? e.message : String(e) })
    return fail("Não foi possível salvar.", 500)
  }
}
