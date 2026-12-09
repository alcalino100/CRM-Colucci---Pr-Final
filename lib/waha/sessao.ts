import { origemCanonica } from "@/lib/whatsapp/webhook-config"
import { segredoWebhookWaha } from "./config"

/** Configuração padrão de uma sessão WAHA do CRM: webhook assinado (HMAC) + store simples (permite o "Resgatar"). */
export function configSessaoWaha(env: NodeJS.ProcessEnv = process.env) {
  return {
    noweb: { markOnline: true, store: { enabled: true, fullSync: false } },
    webhooks: [
      {
        url: `${origemCanonica(env)}/api/whatsapp/waha/webhook`,
        events: ["message.any", "session.status"],
        hmac: { key: segredoWebhookWaha() },
        retries: { policy: "constant", delaySeconds: 2, attempts: 3 },
      },
    ],
  }
}

/** Estado da sessão WAHA → status do CRM (mesmos valores da coluna whatsapp_instancias.status). */
export function statusCrmDeWaha(status: string | null | undefined): "conectado" | "conectando" | "desconectado" {
  const s = (status ?? "").toUpperCase()
  if (s === "WORKING") return "conectado"
  if (s === "STARTING" || s === "SCAN_QR_CODE") return "conectando"
  return "desconectado"
}

/** "5518982002006@c.us" → "5518982002006". */
export function numeroDeMe(me: { id?: unknown } | null | undefined): string | null {
  const id = typeof me?.id === "string" ? me.id : ""
  const digitos = id.split("@")[0].replace(/\D/g, "")
  return digitos || null
}

/** Resposta do QR em JSON ({mimetype, data}) → data URL para o <img>. */
export function qrDataUrl(j: { mimetype?: unknown; data?: unknown } | null | undefined): string | null {
  if (!j || typeof j.data !== "string" || !j.data) return null
  const mime = typeof j.mimetype === "string" && j.mimetype ? j.mimetype : "image/png"
  return j.data.startsWith("data:") ? j.data : `data:${mime};base64,${j.data}`
}
