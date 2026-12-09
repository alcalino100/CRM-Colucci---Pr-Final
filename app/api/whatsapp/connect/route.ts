import { NextResponse } from "next/server"
import { evolutionConfig, wsupabase } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"
import { definirWebhook } from "@/lib/whatsapp/webhook-config"
import { exigirSessao, negarAcesso } from "@/lib/auth/sessao"
import { conectarSessaoWaha } from "@/lib/waha/client"
import { ehInstanciaWaha } from "@/lib/waha/config"
import { estadoDaEvolution, extrairPairingCode, extrairQr, qrObsoleto } from "@/lib/whatsapp/qr"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// fetch com timeout para não travar quando o servidor Evolution está inacessível
async function fetchWithTimeout(url: string, init: RequestInit, ms = 12000) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ac.signal })
  } finally {
    clearTimeout(timer)
  }
}

// Configura o webhook da Evolution para a instância (mensagens + conexão) usando o endereço CANÔNICO
// de produção (e não o domínio de onde o clique veio). Em caso de falha retorna o motivo para um aviso.
async function configureWebhook(_cfg: { url: string; key: string }, instanceName: string, _request: Request): Promise<string | null> {
  return definirWebhook(instanceName)
}

export async function POST(request: Request) {
  const auth = exigirSessao(request)
  if (!auth.ok) return negarAcesso(auth)

  let body: { instanceName?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 })
  }
  const instanceName = body.instanceName
  if (!instanceName) return NextResponse.json({ error: "Instância não informada." }, { status: 400 })

  // Provedor WAHA: cria/inicia a sessão e devolve o QR pelo mesmo contrato da Evolution.
  if (ehInstanciaWaha(instanceName)) {
    const r = await conectarSessaoWaha(instanceName)
    const agora = new Date().toISOString()
    if (r.status === "conectado") {
      await wsupabase.from("whatsapp_instancias").update({ qr_code: null, status: "conectado", ...(r.numero ? { numero: r.numero } : {}), atualizado_em: agora }).eq("instance_name", instanceName)
      return NextResponse.json({ status: "conectado", qrCode: null })
    }
    if (!r.qrCode) return NextResponse.json({ error: r.erro ?? "O WAHA não gerou o QR Code. Aguarde alguns segundos e tente de novo." }, { status: 502 })
    await wsupabase.from("whatsapp_instancias").update({ qr_code: r.qrCode, status: "conectando", atualizado_em: agora }).eq("instance_name", instanceName)
    return NextResponse.json({ qrCode: r.qrCode, status: "conectando" })
  }

  const cfg = evolutionConfig()
  if (!cfg.ok) return NextResponse.json({ error: "Integração WhatsApp não configurada." }, { status: 500 })

  try {
    // 1) Cria a instância (ignora caso já exista)
    const createRes = await fetchWithTimeout(`${cfg.url}/instance/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify({ instanceName, qrcode: true, integration: "WHATSAPP-BAILEYS" }),
    })
    if (!createRes.ok && createRes.status !== 403) {
      const txt = (await createRes.text()).toLowerCase()
      if (!txt.includes("already") && !txt.includes("exists") && !txt.includes("in use")) {
        return NextResponse.json({ error: "Não foi possível criar a instância na Evolution." }, { status: 502 })
      }
    }

    // 2) Configura o webhook da instância (mensagens + conexão) apontando para o app
    const webhookAviso = await configureWebhook(cfg, instanceName, request)

    // 3) Se já está conectada, não há QR a gerar (evita derrubar uma sessão saudável)
    const estadoRes = await fetchWithTimeout(`${cfg.url}/instance/connectionState/${encodeURIComponent(instanceName)}`, { headers: { apikey: cfg.key } }, 6000).catch(() => null)
    const estado = estadoRes?.ok ? estadoDaEvolution(await estadoRes.json().catch(() => null)) : null
    if (estado === "open") {
      await wsupabase.from("whatsapp_instancias").update({ qr_code: null, status: "conectado", atualizado_em: new Date().toISOString() }).eq("instance_name", instanceName)
      return NextResponse.json({ status: "conectado", qrCode: null })
    }

    // 4) Solicita um QR NOVO. A Evolution devolve o QR em cache enquanto a sessão está "connecting":
    //    se vier vazio ou igual ao último, reinicia a sessão e, em último caso, faz logout para forçar um novo pareamento.
    const { data: linha } = await wsupabase.from("whatsapp_instancias").select("qr_code").eq("instance_name", instanceName).maybeSingle()
    const pedirQr = async () => {
      const r = await fetchWithTimeout(`${cfg.url}/instance/connect/${encodeURIComponent(instanceName)}`, { headers: { apikey: cfg.key } })
      const j = await r.json().catch(() => null)
      return { qr: extrairQr(j), pairingCode: extrairPairingCode(j) }
    }
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
    let { qr: qrCode, pairingCode } = await pedirQr()
    if (qrObsoleto(qrCode, linha?.qr_code)) {
      await fetchWithTimeout(`${cfg.url}/instance/restart/${encodeURIComponent(instanceName)}`, { method: "POST", headers: { apikey: cfg.key } }, 8000).catch(() => null)
      await espera(2500)
      ;({ qr: qrCode, pairingCode } = await pedirQr())
    }
    if (qrObsoleto(qrCode, linha?.qr_code)) {
      await fetchWithTimeout(`${cfg.url}/instance/logout/${encodeURIComponent(instanceName)}`, { method: "DELETE", headers: { apikey: cfg.key } }, 8000).catch(() => null)
      await espera(2500)
      ;({ qr: qrCode, pairingCode } = await pedirQr())
    }

    await wsupabase
      .from("whatsapp_instancias")
      .update({ qr_code: qrCode, status: "conectando", atualizado_em: new Date().toISOString() })
      .eq("instance_name", instanceName)

    if (!qrCode) return NextResponse.json({ error: "A Evolution não gerou um QR Code novo. Aguarde alguns segundos e tente de novo." }, { status: 502 })
    return NextResponse.json({ qrCode, pairingCode, status: "conectando", ...(webhookAviso ? { aviso: webhookAviso } : {}) })
  } catch (err) {
    // Loga a causa real no servidor (sem expor URL/chave ao client)
    const cause = (err as any)?.cause?.code || (err as any)?.name || ""
    logger.error("Erro ao conectar WhatsApp na Evolution", { error: err instanceof Error ? err.message : String(err), cause })
    const host = safeHost(cfg.url)
    // Mensagens específicas por causa para o usuário saber o que corrigir no servidor
    const diagnosticos: Record<string, string> = {
      ETIMEDOUT: `Tempo esgotado ao conectar em ${host}. O firewall do servidor provavelmente está bloqueando os IPs da Vercel. Libere a porta para acesso externo ou use uma allowlist.`,
      ECONNRESET: `A conexão com ${host} foi encerrada pelo servidor. Verifique o firewall/proxy do VPS e se o serviço aceita conexões externas na porta usada.`,
      ECONNREFUSED: `Conexão recusada por ${host}. O serviço da Evolution API não está ouvindo nessa porta ou está parado.`,
      ENOTFOUND: `Endereço ${host} não encontrado (DNS). Confira a variável EVOLUTION_API_URL.`,
      AbortError: `O servidor ${host} não respondeu a tempo. Confira se está online e acessível pela internet.`,
      EPROTO: `Erro de protocolo com ${host}. Verifique se a URL usa http/https corretamente.`,
    }
    const error =
      diagnosticos[cause] ??
      `Falha ao conectar com a Evolution API (${cause || "erro desconhecido"}) em ${host}.`
    return NextResponse.json({ error, code: cause || "UNKNOWN" }, { status: 502 })
  }
}

// Extrai apenas host:porta da URL para exibir no diagnóstico sem vazar caminhos/chaves
function safeHost(url: string): string {
  try {
    const u = new URL(url)
    return u.port ? `${u.hostname}:${u.port}` : u.hostname
  } catch {
    return "o servidor configurado"
  }
}
