import { wahaConfig } from "./config"

/** Mídia anunciada no webhook (payload.media): guardada por alguns minutos até o pipeline pedir o download. */
interface MidiaWaha { url: string; mimetype: string | null; ate: number }
const cache = new Map<string, MidiaWaha>()
const TTL_MS = 10 * 60_000
const MAX_BYTES = 8 * 1024 * 1024

/** O link vem com o host interno do WAHA (ex.: http://localhost:3000/...). Reaproveita só o caminho no endereço público. */
export function urlArquivoWaha(base: string, urlOriginal: string): string | null {
  try {
    const u = new URL(urlOriginal)
    if (!u.pathname.startsWith("/api/files/")) return null
    return `${base.replace(/\/+$/, "")}${u.pathname}`
  } catch {
    return null
  }
}

/** Extrai id (Baileys) e dados da mídia de um evento message.any. */
export function midiaDoEventoWaha(evento: any): { id: string; url: string; mimetype: string | null } | null {
  const p = evento?.payload
  const url = p?.media?.url
  if (!p?.hasMedia || typeof url !== "string" || !url) return null
  const id = p?._data?.key?.id ?? (typeof p?.id === "string" ? p.id.split("_").pop() : null)
  if (!id) return null
  return { id: String(id), url, mimetype: typeof p.media.mimetype === "string" ? p.media.mimetype : null }
}

export function guardarMidiaWaha(m: { id: string; url: string; mimetype: string | null }): void {
  const agora = Date.now()
  for (const [k, v] of cache) if (v.ate < agora) cache.delete(k)
  cache.set(m.id, { url: m.url, mimetype: m.mimetype, ate: agora + TTL_MS })
}

/** Baixa o arquivo no WAHA (precisa da chave) e devolve em base64, igual ao retorno da Evolution. */
export async function baixarMidiaWahaBase64(mensagemId: string): Promise<{ base64: string; mimeType: string | null } | null> {
  const cfg = wahaConfig()
  const m = cache.get(mensagemId)
  if (!cfg.ok || !m) return null
  const url = urlArquivoWaha(cfg.url, m.url)
  if (!url) return null
  try {
    const r = await fetch(url, { headers: { "X-Api-Key": cfg.key }, signal: AbortSignal.timeout(20000) })
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length === 0 || buf.length > MAX_BYTES) return null
    return { base64: buf.toString("base64"), mimeType: m.mimetype ?? r.headers.get("content-type") }
  } catch {
    return null
  }
}
