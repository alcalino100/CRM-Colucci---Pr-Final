import { NextResponse } from "next/server"
import { z } from "zod"
import { exigirRelacoesPublicas, negarAcesso } from "@/lib/auth/sessao"
import { parseBody } from "@/lib/api/validate"
import { instanciaPermitidaParaRole } from "@/lib/roles"
import { wsupabase } from "@/lib/whatsapp/server"
import { db } from "@/lib/ai/inbox-common"
import { isTelefoneBloqueado } from "@/lib/telefones-bloqueados"
import { enviarModeloOficial, listarModelos } from "@/lib/whatsapp-oficial/client"
import { ehCanalOficial, phoneNumberIdDoCanal } from "@/lib/whatsapp-oficial/config"
import { registrarEnvioOficial } from "@/lib/whatsapp-oficial/envio"
import { LIMITE_DISPARO, normalizarTelefoneBr } from "@/lib/whatsapp-oficial/disparo"
import { renderizarModelo } from "@/lib/whatsapp-oficial/modelo"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

const Corpo = z.object({
  instanceName: z.string().min(1).max(80),
  modelo: z.object({ nome: z.string().min(1).max(200), idioma: z.string().min(2).max(10) }),
  destinatarios: z.array(z.object({ telefone: z.string().max(20), variaveis: z.array(z.string().max(200)).max(10) })).min(1).max(LIMITE_DISPARO),
  confirmar: z.boolean().default(false),
})

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Disparo de um modelo aprovado para uma lista (até 50 por vez), só pelo canal oficial.
 * confirmar=false devolve a PRÉVIA (nada é enviado); confirmar=true envia, um por um, e registra quem disparou.
 */
export async function POST(request: Request) {
  const auth = exigirRelacoesPublicas(request)
  if (!auth.ok) return negarAcesso(auth)
  const parsed = await parseBody(request, Corpo)
  if (!parsed.success) return parsed.response
  const { instanceName, modelo, confirmar } = parsed.data

  if (!ehCanalOficial(instanceName) || !instanciaPermitidaParaRole(auth.sessao.role, instanceName)) {
    return NextResponse.json({ ok: false, erro: "Disparos só pelo canal oficial." }, { status: 403 })
  }
  const { data: canal } = await (wsupabase as unknown as { from: (t: string) => any }).from("whatsapp_oficial_canais").select("waba_id, ativo").eq("phone_number_id", phoneNumberIdDoCanal(instanceName)).maybeSingle()
  if (!canal?.ativo || !canal.waba_id) return NextResponse.json({ ok: false, erro: "Canal inativo ou sem WABA ID cadastrado." }, { status: 422 })

  const lista = await listarModelos(canal.waba_id)
  if (!lista.ok) return NextResponse.json({ ok: false, erro: lista.erro }, { status: 502 })
  const m = lista.modelos.find((x) => x.nome === modelo.nome && x.idioma === modelo.idioma && x.status === "APPROVED")
  if (!m) return NextResponse.json({ ok: false, erro: "Modelo não encontrado ou ainda não aprovado pela Meta." }, { status: 422 })

  const ignorados: { telefone: string; motivo: string }[] = []
  const alvo: { telefone: string; variaveis: string[] }[] = []
  const vistos = new Set<string>()
  for (const d of parsed.data.destinatarios) {
    const tel = normalizarTelefoneBr(d.telefone)
    if (!tel) { ignorados.push({ telefone: d.telefone, motivo: "telefone inválido" }); continue }
    if (vistos.has(tel)) continue
    vistos.add(tel)
    if (isTelefoneBloqueado(tel)) { ignorados.push({ telefone: tel, motivo: "número interno bloqueado" }); continue }
    if (d.variaveis.length < m.variaveis || d.variaveis.slice(0, m.variaveis).some((v) => !v.trim())) { ignorados.push({ telefone: tel, motivo: "faltam valores das variáveis" }); continue }
    alvo.push({ telefone: tel, variaveis: d.variaveis.slice(0, m.variaveis) })
  }
  if (alvo.length === 0) return NextResponse.json({ ok: false, erro: "Nenhum destinatário válido.", ignorados }, { status: 422 })

  if (!confirmar) {
    return NextResponse.json({ ok: true, previa: { total: alvo.length, ignorados, exemplo: renderizarModelo(m.corpo, alvo[0].variaveis) } })
  }

  const resultados: { telefone: string; ok: boolean; erro?: string }[] = []
  let falhasSeguidas = 0
  for (const d of alvo) {
    // Falhas em sequência quase sempre são do canal (pagamento, token, qualidade): para antes de queimar a lista.
    if (falhasSeguidas >= 3) { resultados.push({ telefone: d.telefone, ok: false, erro: "não enviado: disparo interrompido após 3 falhas seguidas" }); continue }
    const r = await enviarModeloOficial(phoneNumberIdDoCanal(instanceName), d.telefone, m.nome, m.idioma, d.variaveis)
    if (r.ok) {
      falhasSeguidas = 0
      await registrarEnvioOficial({ instanceName, telefone: d.telefone, texto: renderizarModelo(m.corpo, d.variaveis), wamid: r.wamid })
      resultados.push({ telefone: d.telefone, ok: true })
    } else {
      falhasSeguidas += 1
      resultados.push({ telefone: d.telefone, ok: false, erro: r.erro })
    }
    await pausa(250)
  }
  const enviados = resultados.filter((r) => r.ok).length
  try {
    await db().from("automation_logs").insert({
      event_type: "disparo_relacoes_publicas",
      event_title: "Disparo de modelo (Relações Públicas)",
      event_description: `Usuário ${auth.sessao.id} disparou "${m.nome}" (${m.idioma}) pelo canal ${instanceName}: ${enviados} enviado(s), ${resultados.length - enviados} falha(s), ${ignorados.length} ignorado(s).`,
      actor_type: "usuario",
    })
  } catch { /* o registro é complementar */ }
  return NextResponse.json({ ok: true, enviados, falhas: resultados.length - enviados, ignorados, resultados })
}
