import { createHmac, timingSafeEqual } from "node:crypto"
import { instanciaDaSessaoWaha } from "./config"

type Obj = Record<string, any>

/** Valida a assinatura HMAC (SHA-512, hex) que o WAHA envia em X-Webhook-Hmac sobre o corpo bruto. */
export function assinaturaWahaValida(corpoBruto: string, assinatura: string | null, segredo: string): boolean {
  if (!segredo || !assinatura) return false
  const esperado = createHmac("sha512", segredo).update(corpoBruto).digest("hex")
  const a = Buffer.from(esperado)
  const b = Buffer.from(assinatura.trim().toLowerCase())
  return a.length === b.length && timingSafeEqual(a, b)
}

const MENSAGENS_DE_SISTEMA = new Set(["messageContextInfo", "senderKeyDistributionMessage", "protocolMessage"])

const paraJidBaileys = (jid: string): string => jid.replace(/@c\.us$/, "@s.whatsapp.net")

/** Estado da sessão WAHA → estado de conexão que o CRM já entende (open/connecting/close). */
export function estadoDeConexaoWaha(status: string | undefined): "open" | "connecting" | "close" {
  const s = (status ?? "").toUpperCase()
  if (s === "WORKING") return "open"
  if (s === "STARTING" || s === "SCAN_QR_CODE") return "connecting"
  return "close"
}

/**
 * Converte um evento do WAHA para o formato de webhook da Evolution (messages.upsert / connection.update),
 * para reaproveitar todo o pipeline existente (LID, anúncio, lead, Inbox, IA). Devolve null se o evento não interessa.
 * No engine NOWEB, payload._data é a própria mensagem Baileys (key, message, pushName, messageTimestamp).
 */
export function converterEventoWaha(evento: Obj | null | undefined): Obj | null {
  if (!evento || typeof evento !== "object") return null
  const sessao = typeof evento.session === "string" ? evento.session : ""
  if (!sessao) return null
  const instance = instanciaDaSessaoWaha(sessao)
  const tipo = String(evento.event ?? "").toLowerCase()

  if (tipo === "session.status") {
    const status = evento.payload?.status
    return { event: "connection.update", instance, data: { state: estadoDeConexaoWaha(status) } }
  }

  // Só "message.any" é assinado (traz recebidas E enviadas); "message" repetiria as recebidas.
  if (tipo !== "message.any") return null
  const p: Obj | undefined = evento.payload
  if (!p || typeof p !== "object") return null

  const bruto: Obj | undefined = p._data && typeof p._data === "object" ? p._data : undefined
  if (bruto?.key && bruto?.message) {
    // Mensagens só de sistema (sincronização ao reconectar, chaves de grupo) viravam balões vazios no Inbox.
    const uteis = Object.keys(bruto.message).filter((k) => !MENSAGENS_DE_SISTEMA.has(k))
    if (uteis.length === 0) return null
    return { event: "messages.upsert", instance, data: bruto }
  }

  // Fallback (outros engines ou payload sem _data): monta o mínimo a partir do corpo normalizado do WAHA.
  const jid = typeof p.fromMe === "boolean" && p.fromMe ? p.to : p.from
  if (typeof jid !== "string" || !p.id) return null
  const idCurto = String(p.id).split("_").pop() ?? String(p.id)
  return {
    event: "messages.upsert",
    instance,
    data: {
      key: { remoteJid: paraJidBaileys(jid), fromMe: p.fromMe === true, id: idCurto },
      message: { conversation: typeof p.body === "string" ? p.body : "" },
      pushName: p._data?.pushName ?? undefined,
      messageTimestamp: p.timestamp,
    },
  }
}
