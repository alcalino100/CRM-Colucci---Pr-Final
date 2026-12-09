import { NextResponse } from "next/server"
import { logger } from "@/lib/logger"
import { segredoWebhookWaha } from "@/lib/waha/config"
import { assinaturaWahaValida, converterEventoWaha } from "@/lib/waha/converter"
import { guardarMidiaWaha, midiaDoEventoWaha } from "@/lib/waha/midia"
import { handleConnectionUpdate } from "@/lib/whatsapp-webhook/connection-handler"
import { handleMessageUpsert } from "@/lib/whatsapp-webhook/inbound-handler"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Webhook do WAHA (provedor alternativo à Evolution). Autenticação: HMAC-SHA512 do corpo bruto no
 * cabeçalho X-Webhook-Hmac, com o segredo WAHA_WEBHOOK_SECRET. Sem segredo configurado, recusa tudo.
 * O evento é convertido para o formato da Evolution e entra no mesmo pipeline (LID, anúncio, lead, Inbox, IA).
 */
export async function POST(request: Request) {
  const bruto = await request.text()
  const segredo = segredoWebhookWaha()
  if (!segredo) {
    logger.warn("[waha] webhook recusado: WAHA_WEBHOOK_SECRET não configurado no servidor")
    return NextResponse.json({ erro: "não configurado" }, { status: 401 })
  }
  if (!assinaturaWahaValida(bruto, request.headers.get("x-webhook-hmac"), segredo)) {
    logger.warn("[waha] webhook recusado: assinatura ausente ou inválida")
    return NextResponse.json({ erro: "assinatura inválida" }, { status: 401 })
  }

  let evento: unknown
  try { evento = JSON.parse(bruto) } catch { return NextResponse.json({ ok: true }) }

  try {
    const convertido = converterEventoWaha(evento as Record<string, unknown>)
    // Mídia: o link do arquivo só vem no webhook; guarda para o pipeline baixar (imagem, áudio p/ transcrição, documento).
    const midia = midiaDoEventoWaha(evento)
    if (midia) guardarMidiaWaha(midia)
    if (convertido) {
      if (convertido.event === "connection.update") await handleConnectionUpdate(convertido)
      else await handleMessageUpsert(convertido)
    }
  } catch (e) {
    // Sempre 200: o WAHA reentrega em erro e duplicaria; a idempotência por mensagem_id cobre o resto.
    logger.error("[waha] falha ao processar evento", { error: e instanceof Error ? e.message : String(e) })
  }
  return NextResponse.json({ ok: true })
}
