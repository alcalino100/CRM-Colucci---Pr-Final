// Resgate manual (gestor em qualquer instância; corretor só na própria): busca na Evolution o que a instância recebeu e não chegou ao CRM e cria os leads que faltaram.
// Usa o mesmo caminho do webhook (idempotente por mensagem_id) e NÃO aciona a IA: são conversas já em andamento.
import { NextResponse } from "next/server"
import { exigirSessao, negarAcesso } from "@/lib/auth/sessao"
import { isGestorNivel, isSomenteLeitura } from "@/lib/roles"
import type { Role } from "@/lib/mock-data"
import { resgatarMensagens } from "@/lib/whatsapp/resgate-mensagens"
import { reiniciarInstancia } from "@/lib/whatsapp/webhook-config"
import { reconciliarLeadsDeAnuncio } from "@/lib/whatsapp/reconciliar-leads"
import { wsupabase } from "@/lib/whatsapp/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(request: Request) {
  const auth = exigirSessao(request)
  if (!auth.ok) return negarAcesso(auth)

  const body = (await request.json().catch(() => null)) as { instanceName?: string; horas?: number; reiniciar?: boolean } | null
  const instanceName = body?.instanceName?.trim()
  if (!instanceName) return NextResponse.json({ error: "Instância não informada." }, { status: 400 })
  const horas = Math.min(Math.max(Number(body?.horas) || 72, 1), 168)

  const { data: inst } = await wsupabase.from("whatsapp_instancias").select("instance_name, corretor_id").eq("instance_name", instanceName).maybeSingle()
  if (!inst) return NextResponse.json({ error: "Instância não encontrada." }, { status: 404 })
  const role = auth.sessao.role as Role
  if (isSomenteLeitura(role)) return NextResponse.json({ error: "Perfil somente leitura." }, { status: 403 })
  if (!isGestorNivel(role) && inst.corretor_id !== auth.sessao.id) {
    return NextResponse.json({ error: "Você só pode resgatar mensagens do seu próprio WhatsApp." }, { status: 403 })
  }

  const reiniciada = body?.reiniciar ? await reiniciarInstancia(instanceName) : false
  if (reiniciada) await new Promise((r) => setTimeout(r, 3000))

  const resgate = await resgatarMensagens(instanceName, new Date(Date.now() - horas * 3600_000))
  const reconciliacao = await reconciliarLeadsDeAnuncio().catch(() => null)
  return NextResponse.json({ ok: !resgate.erro, reiniciada, horas, resgate, reconciliacao })
}
