import { NextResponse } from "next/server"
import { z } from "zod"
import { exigirRelacoesPublicas, negarAcesso } from "@/lib/auth/sessao"
import { parseBody } from "@/lib/api/validate"
import { instanciaPermitidaParaRole } from "@/lib/roles"
import { normalizePhone } from "@/lib/labels"
import { db } from "@/lib/ai/inbox-common"
import { agenteParaInstancia } from "@/lib/ai/inbox-resolution"
import { getRules } from "@/lib/ai/rules"
import { ehCanalOficial, phoneNumberIdDoCanal } from "@/lib/whatsapp-oficial/config"
import { repositorioSupabase } from "@/lib/assistente/repositorio-supabase"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const Corpo = z.object({ instanceName: z.string().min(1).max(80), telefone: z.string().min(8).max(20) })

/**
 * "Ativar IA para este contato": coloca o número na lista de números atendidos do agente da instância
 * (e do Assistente Virtual quando o canal oficial está nesse modo). Sem isso a IA só atende leads aptos.
 */
export async function POST(request: Request) {
  const auth = exigirRelacoesPublicas(request)
  if (!auth.ok) return negarAcesso(auth)
  const parsed = await parseBody(request, Corpo)
  if (!parsed.success) return parsed.response
  const { instanceName } = parsed.data
  if (!instanciaPermitidaParaRole(auth.sessao.role, instanceName)) return NextResponse.json({ ok: false, erro: "Seu perfil só acessa o canal oficial de Relações Públicas." }, { status: 403 })
  const numero = parsed.data.telefone.replace(/\D/g, "")
  if (numero.length < 10) return NextResponse.json({ ok: false, erro: "Telefone inválido." }, { status: 400 })

  try {
    if (ehCanalOficial(instanceName)) {
      const { data: canal } = await db().from("whatsapp_oficial_canais").select("modo").eq("phone_number_id", phoneNumberIdDoCanal(instanceName)).maybeSingle()
      if (canal?.modo === "assistente") {
        const cfg = await repositorioSupabase.obterConfig()
        const ja = (cfg.numerosTeste ?? []).some((n: string) => normalizePhone(n) === normalizePhone(numero))
        if (!ja) await repositorioSupabase.salvarConfig({ numerosTeste: [...(cfg.numerosTeste ?? []), numero] })
        return NextResponse.json({ ok: true, onde: "assistente" })
      }
    }
    const agente = await agenteParaInstancia(instanceName)
    if (!agente) return NextResponse.json({ ok: false, erro: "Nenhum agente de IA ativo está vinculado a este canal. Vincule em Agentes de IA › Bot Settings." }, { status: 422 })
    const bruto = typeof agente.config === "string" ? (() => { try { return JSON.parse(agente.config as string) } catch { return {} } })() : (agente.config ?? {})
    const cfg = bruto as Record<string, any>
    const regras = getRules(cfg)
    if (!regras.target.numeroTeste.some((n) => normalizePhone(String(n)) === normalizePhone(numero))) {
      cfg.rules = { ...(cfg.rules ?? {}), target: { ...(cfg.rules?.target ?? {}), numeroTeste: [...regras.target.numeroTeste, numero] } }
      const { error } = await db().from("ai_agents").update({ config: cfg, updated_at: new Date().toISOString() }).eq("id", agente.id)
      ;(await import("@/lib/ai/inbox-resolution")).limparCacheAgentes()
      if (error) return NextResponse.json({ ok: false, erro: "Não consegui salvar." }, { status: 500 })
    }
    return NextResponse.json({ ok: true, onde: "agente", agente: agente.name })
  } catch {
    return NextResponse.json({ ok: false, erro: "Erro ao ativar a IA para este contato." }, { status: 500 })
  }
}
