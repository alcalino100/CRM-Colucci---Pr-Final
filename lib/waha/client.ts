import { onlyDigits } from "@/lib/whatsapp/server"
import { sessaoWaha, wahaConfig } from "./config"
import { configSessaoWaha, numeroDeMe, qrDataUrl, statusCrmDeWaha } from "./sessao"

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

// ---------------------------------------------------------------------------
// Sessão: consulta, conexão (QR) e desconexão — usados pelas rotas de conexão do CRM
// ---------------------------------------------------------------------------
async function wahaFetch(path: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  const cfg = wahaConfig()
  return fetch(`${cfg.url}/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Api-Key": cfg.key, ...(init.headers as Record<string, string> | undefined) },
    signal: AbortSignal.timeout(ms),
  })
}

export interface SessaoWaha {
  existe: boolean
  statusWaha: string | null
  status: "conectado" | "conectando" | "desconectado"
  numero: string | null
}

/** Consulta a sessão. null = WAHA inacessível (quem chama mantém o valor do banco). */
export async function consultarSessaoWaha(instanceName: string): Promise<SessaoWaha | null> {
  if (!wahaConfig().ok) return null
  try {
    const r = await wahaFetch(`/sessions/${encodeURIComponent(sessaoWaha(instanceName))}`, {}, 6000)
    if (r.status === 404) return { existe: false, statusWaha: null, status: "desconectado", numero: null }
    if (!r.ok) return null
    const j: any = await r.json().catch(() => null)
    return { existe: true, statusWaha: j?.status ?? null, status: statusCrmDeWaha(j?.status), numero: numeroDeMe(j?.me) }
  } catch {
    return null
  }
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Garante a sessão (cria se não existe, reaplica a configuração se estava parada/falha), inicia e devolve o QR.
 * Nunca mexe numa sessão já conectada ou já aguardando leitura (um restart invalidaria o QR que alguém está lendo).
 */
export async function conectarSessaoWaha(instanceName: string): Promise<{ status: "conectado" | "conectando"; numero?: string | null; qrCode?: string | null; erro?: string }> {
  const cfg = wahaConfig()
  if (!cfg.ok) return { status: "conectando", erro: "WAHA não configurado (WAHA_API_URL / WAHA_API_KEY)." }
  const nome = sessaoWaha(instanceName)
  try {
    const atual = await consultarSessaoWaha(instanceName)
    if (!atual) return { status: "conectando", erro: "O servidor WAHA não respondeu. Confira se está online." }
    if (atual.status === "conectado") return { status: "conectado", numero: atual.numero }

    if (!atual.existe) {
      const c = await wahaFetch(`/sessions`, { method: "POST", body: JSON.stringify({ name: nome, config: configSessaoWaha() }) })
      if (!c.ok && c.status !== 422 && c.status !== 409) return { status: "conectando", erro: `Não foi possível criar a sessão no WAHA (HTTP ${c.status}).` }
    } else if (atual.statusWaha !== "STARTING" && atual.statusWaha !== "SCAN_QR_CODE") {
      // STOPPED/FAILED: reaplica a configuração (webhook, store) antes de iniciar.
      await wahaFetch(`/sessions/${encodeURIComponent(nome)}`, { method: "PUT", body: JSON.stringify({ name: nome, config: configSessaoWaha() }) }).catch(() => null)
    }
    if (!atual.existe || (atual.statusWaha !== "STARTING" && atual.statusWaha !== "SCAN_QR_CODE")) {
      await wahaFetch(`/sessions/${encodeURIComponent(nome)}/start`, { method: "POST" }).catch(() => null)
    }

    // Espera a sessão chegar em SCAN_QR_CODE (ou conectar sozinha).
    for (let i = 0; i < 10; i++) {
      await espera(1500)
      const s = await consultarSessaoWaha(instanceName)
      if (s?.status === "conectado") return { status: "conectado", numero: s.numero }
      if (s?.statusWaha === "SCAN_QR_CODE") break
    }
    const q = await wahaFetch(`/${encodeURIComponent(nome)}/auth/qr`, { headers: { Accept: "application/json" } })
    if (!q.ok) return { status: "conectando", erro: "O WAHA ainda não gerou o QR Code. Aguarde alguns segundos e tente de novo." }
    return { status: "conectando", qrCode: qrDataUrl(await q.json().catch(() => null)) }
  } catch (err) {
    return { status: "conectando", erro: `Falha ao falar com o WAHA (${(err as any)?.cause?.code || (err as any)?.name || "erro desconhecido"}).` }
  }
}

/** Desvincula o aparelho (logout) e para a sessão. Idempotente. */
export async function desconectarSessaoWaha(instanceName: string): Promise<{ ok: boolean; erro?: string }> {
  if (!wahaConfig().ok) return { ok: false, erro: "WAHA não configurado." }
  const nome = encodeURIComponent(sessaoWaha(instanceName))
  try {
    await wahaFetch(`/sessions/${nome}/logout`, { method: "POST" }, 8000).catch(() => null)
    await wahaFetch(`/sessions/${nome}/stop`, { method: "POST" }, 8000).catch(() => null)
    return { ok: true }
  } catch {
    return { ok: false, erro: "Não foi possível confirmar a desconexão no WAHA." }
  }
}
