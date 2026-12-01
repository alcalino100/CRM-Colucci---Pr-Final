// Regras puras do QR Code da Evolution (extração e detecção de QR repetido), testáveis sem rede.

type Json = Record<string, any> | null | undefined

/** Extrai o QR (data URL) de formatos variados da Evolution (v1/v2/webhook qrcode.updated). */
export function extrairQr(payload: Json): string | null {
  if (!payload) return null
  const raw = payload.base64 ?? payload.qrcode?.base64 ?? payload.data?.qrcode?.base64 ?? payload.data?.base64 ?? null
  if (!raw || typeof raw !== "string") return null
  return raw.startsWith("data:image") ? raw : `data:image/png;base64,${raw}`
}

/** Código de pareamento (digitar no WhatsApp em vez de ler o QR), quando a Evolution devolve. */
export function extrairPairingCode(payload: Json): string | null {
  const c = payload?.pairingCode ?? payload?.qrcode?.pairingCode ?? payload?.data?.qrcode?.pairingCode ?? null
  return typeof c === "string" && c.trim() ? c : null
}

/** O QR devolvido é inutilizável: vazio ou idêntico ao anterior (QR velho/expirado reaproveitado). */
export function qrObsoleto(novo: string | null, anterior: string | null | undefined): boolean {
  if (!novo) return true
  return Boolean(anterior) && novo === anterior
}

/** Estado "open" já é conexão ativa: não gera QR. */
export function estadoDaEvolution(json: Json): string | null {
  const s = json?.instance?.state ?? json?.state
  return typeof s === "string" ? s : null
}
