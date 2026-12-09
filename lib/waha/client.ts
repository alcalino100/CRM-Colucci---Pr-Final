import { onlyDigits } from "@/lib/whatsapp/server"
import { sessaoWaha, wahaConfig } from "./config"

/** chatId do WAHA: grupos e JIDs completos passam direto; telefone vira "<dígitos>@c.us". */
export function chatIdWaha(numero: string): string {
  return numero.includes("@") ? numero : `${onlyDigits(numero)}@c.us`
}

export async function enviarTextoWaha(
  instanceName: string,
  numero: string,
  texto: string,
): Promise<{ ok: boolean; erro?: string; keyId?: string }> {
  const cfg = wahaConfig()
  if (!cfg.ok) return { ok: false, erro: "WAHA não configurado (WAHA_API_URL / WAHA_API_KEY)." }
  try {
    const res = await fetch(`${cfg.url}/api/sendText`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": cfg.key },
      body: JSON.stringify({ session: sessaoWaha(instanceName), chatId: chatIdWaha(numero), text: texto }),
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) {
      const txt = (await res.text().catch(() => "")).slice(0, 200)
      return { ok: false, erro: `HTTP ${res.status} ${txt}` }
    }
    const j: any = await res.json().catch(() => null)
    // _data.key.id é o id Baileys, o mesmo que volta no eco (fromMe) — usado para não duplicar no Inbox.
    const keyId: string | undefined = j?._data?.key?.id ?? (typeof j?.id === "string" ? j.id.split("_").pop() : undefined)
    return { ok: true, keyId }
  } catch (err) {
    return { ok: false, erro: (err as any)?.cause?.code || (err as any)?.name || "UNKNOWN" }
  }
}

/** "Digitando..." (best-effort, nunca derruba). */
export async function presencaWaha(instanceName: string, numero: string, presence: "composing" | "recording" | "paused"): Promise<void> {
  try {
    const cfg = wahaConfig()
    if (!cfg.ok) return
    const rota = presence === "paused" ? "stopTyping" : "startTyping"
    await fetch(`${cfg.url}/api/${rota}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": cfg.key },
      body: JSON.stringify({ session: sessaoWaha(instanceName), chatId: chatIdWaha(numero) }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => null)
  } catch { /* silencioso de propósito */ }
}
