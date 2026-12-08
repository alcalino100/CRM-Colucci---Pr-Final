import { evolutionConfig, onlyDigits } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"

const cache = new Map<string, string>()

function numeroDe(jid: unknown): string {
  const s = String(jid ?? "")
  if (!s.includes("@s.whatsapp.net")) return ""
  const d = onlyDigits(s.split("@")[0])
  return d.length >= 10 && d.length <= 13 ? d : ""
}

/** Procura o número real em qualquer campo de um registro da Evolution (contato ou mensagem). */
export function numeroRealDoRegistro(r: unknown): string {
  if (!r || typeof r !== "object") return ""
  const o = r as Record<string, unknown>
  const key = (o.key ?? {}) as Record<string, unknown>
  for (const v of [key.remoteJidAlt, key.senderPn, key.participantAlt, key.participantPn, o.remoteJidAlt, o.senderPn, o.phoneNumber, o.pn, o.sender, o.remoteJid, o.id]) {
    const n = numeroDe(v)
    if (n) return n
  }
  return ""
}

async function post(instanceName: string, rota: string, body: unknown): Promise<unknown> {
  const cfg = evolutionConfig()
  if (!cfg.ok) return null
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 6000)
  try {
    const res = await fetch(`${cfg.url}/${rota}/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify(body),
      signal: ac.signal,
    })
    return res.ok ? await res.json().catch(() => null) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function listaDe(json: unknown): unknown[] {
  if (Array.isArray(json)) return json
  const o = json as { messages?: { records?: unknown[] }; records?: unknown[] } | null
  return o?.messages?.records ?? o?.records ?? []
}

/**
 * Contato novo chega como "<id>@lid" sem o telefone. Pergunta à Evolution (cadastro de contatos e,
 * se preciso, as mensagens desse chat) qual é o número real. Devolve "" se não conseguir.
 */
export async function resolverLid(instanceName: string, remoteJid: string): Promise<string> {
  const chave = `${instanceName}|${remoteJid}`
  const guardado = cache.get(chave)
  if (guardado) return guardado

  let numero = ""
  for (const r of listaDe(await post(instanceName, "chat/findContacts", { where: { remoteJid } }))) {
    numero = numeroRealDoRegistro(r)
    if (numero) break
  }
  if (!numero) {
    for (const r of listaDe(await post(instanceName, "chat/findMessages", { where: { key: { remoteJid } }, page: 1, offset: 10 }))) {
      numero = numeroRealDoRegistro(r)
      if (numero) break
    }
  }
  if (numero) {
    if (cache.size > 2000) cache.clear()
    cache.set(chave, numero)
  } else {
    logger.warn("LID sem número real na Evolution", { instanceName, remoteJid })
  }
  return numero
}
