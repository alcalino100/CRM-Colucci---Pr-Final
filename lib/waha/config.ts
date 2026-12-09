/**
 * WAHA (WhatsApp HTTP API) — segundo provedor de WhatsApp, ao lado da Evolution.
 * Instâncias WAHA são identificadas pelo prefixo "waha:" no instance_name (mesmo padrão do canal "oficial:").
 * Sem a instância cadastrada com esse prefixo, nada neste módulo é acionado.
 */
export const PREFIXO_WAHA = "waha:"

export const ehInstanciaWaha = (instanceName: string | null | undefined): boolean =>
  !!instanceName && instanceName.startsWith(PREFIXO_WAHA)

export const sessaoWaha = (instanceName: string): string => instanceName.slice(PREFIXO_WAHA.length)

export const instanciaDaSessaoWaha = (sessao: string): string => `${PREFIXO_WAHA}${sessao}`

export function wahaConfig() {
  const url = (process.env.WAHA_API_URL ?? "").trim().replace(/\/+$/, "")
  const key = (process.env.WAHA_API_KEY ?? "").trim()
  return { url, key, ok: Boolean(url && key) }
}

export const segredoWebhookWaha = (): string => (process.env.WAHA_WEBHOOK_SECRET ?? "").trim()
