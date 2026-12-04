// Resgate de mensagens perdidas.
//
// Quando uma instância fica "conectada" mas muda (webhook perdido, sessão travada), as mensagens do
// período NÃO chegam ao CRM e os leads de anúncio somem. Este módulo busca na própria Evolution o que
// foi recebido no intervalo e reprocessa pelo MESMO caminho do webhook (idempotente por mensagem_id,
// então rodar de novo não duplica). No resgate a IA NÃO responde (semIA): são conversas antigas.

import { evolutionConfig, wsupabase } from "@/lib/whatsapp/server"
import { handleMessageUpsert } from "@/lib/whatsapp-webhook/inbound-handler"
import { logger } from "@/lib/logger"

export const RESGATE_MAX_PAGINAS = 20
export const RESGATE_TAMANHO_PAGINA = 100
export const RESGATE_MAX_DIAS = 7

export interface ResultadoResgate {
  instanceName: string
  desde: string
  paginasLidas: number
  encontradas: number
  processadas: number
  /** Quantas dessas ainda não estavam no CRM (as que de fato foram recuperadas). */
  novas: number
  ignoradas: number
  erros: number
  truncado: boolean
  /** Hora da mensagem mais recente que a Evolution tem (ajuda a saber se o aparelho parou de entregar). */
  ultimaNaEvolution: string | null
  erro?: string
}

/** Extrai a lista de mensagens de formatos variados de resposta da Evolution (v2.x). */
export function extrairRegistros(json: unknown): { registros: Record<string, unknown>[]; totalPaginas: number } {
  const j = json as any
  const bloco = j?.messages ?? j
  const lista: unknown = Array.isArray(bloco) ? bloco : bloco?.records ?? bloco?.messages ?? []
  const registros = Array.isArray(lista) ? (lista as Record<string, unknown>[]) : []
  const totalPaginas = Number(bloco?.pages ?? j?.pages ?? 1) || 1
  return { registros, totalPaginas }
}

/** Mensagem recebida de contato individual (ignora enviadas por nós, grupos e transmissões). */
export function deveReprocessar(registro: Record<string, unknown>): boolean {
  const key = (registro?.key ?? {}) as Record<string, unknown>
  if (key.fromMe === true) return false
  const jid = String(key.remoteJid ?? registro?.remoteJid ?? "")
  if (!jid || jid.includes("@g.us") || jid.includes("broadcast") || jid.includes("status@")) return false
  return true
}

export function limitarDesde(desde: Date, agora = new Date()): Date {
  const minimo = new Date(agora.getTime() - RESGATE_MAX_DIAS * 86400_000)
  return desde < minimo ? minimo : desde
}

export type ResultadoPagina = { registros: Record<string, unknown>[]; totalPaginas: number } | { falha: string }

/** Timestamp da mensagem em segundos (a Evolution às vezes devolve em ms, texto ou objeto {low}). */
export function timestampSeg(registro: Record<string, unknown>): number {
  const raw = registro?.messageTimestamp as unknown
  let n = typeof raw === "object" && raw !== null ? Number((raw as { low?: number }).low ?? 0) : Number(raw ?? 0)
  if (!Number.isFinite(n)) n = 0
  return n > 1e12 ? Math.floor(n / 1000) : n
}

/**
 * Busca uma página SEM filtro de data (os filtros de messageTimestamp variam entre versões da Evolution e,
 * quando em formato errado, devolvem 0 resultados em silêncio — foi o que fez o resgate "não achar nada").
 * O corte por data é feito aqui, no cliente. Em caso de falha devolve o motivo (status + trecho da resposta).
 */
async function buscarPagina(instanceName: string, pagina: number): Promise<ResultadoPagina> {
  const cfg = evolutionConfig()
  if (!cfg.ok) return { falha: "Evolution não configurada" }
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), 25000)
  try {
    const res = await fetch(`${cfg.url}/chat/findMessages/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify({ where: { key: { fromMe: false } }, page: pagina, offset: RESGATE_TAMANHO_PAGINA }),
      signal: ac.signal,
    })
    if (!res.ok) {
      const trecho = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160)
      return { falha: `Evolution respondeu ${res.status}${trecho ? `: ${trecho}` : ""}` }
    }
    return extrairRegistros(await res.json().catch(() => null))
  } catch (e) {
    return { falha: (e as { name?: string })?.name === "AbortError" ? "Evolution demorou demais para responder" : "Evolution inacessível" }
  } finally {
    clearTimeout(timer)
  }
}

export async function resgatarMensagens(instanceName: string, desde: Date): Promise<ResultadoResgate> {
  const inicio = limitarDesde(desde)
  const desdeSeg = Math.floor(inicio.getTime() / 1000)
  const resultado: ResultadoResgate = {
    instanceName,
    desde: inicio.toISOString(),
    paginasLidas: 0,
    encontradas: 0,
    processadas: 0,
    novas: 0,
    ignoradas: 0,
    erros: 0,
    truncado: false,
    ultimaNaEvolution: null,
  }
  if (!evolutionConfig().ok) return { ...resultado, erro: "Evolution não configurada" }

  const primeira = await buscarPagina(instanceName, 1)
  if ("falha" in primeira) return { ...resultado, erro: primeira.falha }
  const totalPaginas = Math.min(primeira.totalPaginas, 500)

  // Descobre a ordem (a Evolution devolve da mais nova p/ a mais antiga, mas versões diferem).
  const ts1 = primeira.registros.map(timestampSeg).filter(Boolean)
  const crescente = ts1.length > 1 && ts1[0] < ts1[ts1.length - 1]
  const ordem: number[] = crescente
    ? Array.from({ length: totalPaginas }, (_, i) => totalPaginas - i)
    : Array.from({ length: totalPaginas }, (_, i) => i + 1)

  let lidas = 0
  for (const pagina of ordem) {
    if (lidas >= RESGATE_MAX_PAGINAS) { resultado.truncado = true; break }
    const lote = pagina === 1 ? primeira : await buscarPagina(instanceName, pagina)
    if ("falha" in lote) return { ...resultado, erro: `busca interrompida na página ${pagina}: ${lote.falha}` }
    lidas++
    resultado.paginasLidas = lidas

    const tss = lote.registros.map(timestampSeg)
    const maisNova = tss.length ? Math.max(...tss) : 0
    if (maisNova && (!resultado.ultimaNaEvolution || maisNova > Date.parse(resultado.ultimaNaEvolution) / 1000)) {
      resultado.ultimaNaEvolution = new Date(maisNova * 1000).toISOString()
    }
    const recentes = lote.registros.filter((r) => timestampSeg(r) >= desdeSeg)
    // Mais antigas primeiro: o lead nasce na primeira mensagem do contato.
    const ordenados = [...recentes].sort((a, b) => timestampSeg(a) - timestampSeg(b))

    const ids = ordenados.map((r) => (((r.key ?? {}) as Record<string, unknown>).id as string | undefined)).filter((x): x is string => !!x)
    const { data: jaTem } = ids.length ? await wsupabase.from("whatsapp_mensagens").select("mensagem_id").in("mensagem_id", ids) : { data: [] }
    const existentes = new Set((jaTem ?? []).map((m) => m.mensagem_id as string))

    for (const registro of ordenados) {
      resultado.encontradas++
      if (!deveReprocessar(registro)) {
        resultado.ignoradas++
        continue
      }
      const id = ((registro.key ?? {}) as Record<string, unknown>).id as string | undefined
      const eraNova = !id || !existentes.has(id)
      try {
        await handleMessageUpsert({ event: "messages.upsert", instance: instanceName, data: registro }, { semIA: true })
        resultado.processadas++
        if (eraNova) resultado.novas++
      } catch (error) {
        resultado.erros++
        logger.error("Resgate: falha ao reprocessar mensagem", { instanceName, error: error instanceof Error ? error.message : String(error) })
      }
    }
    // Em qualquer ordem, se esta página já tem mensagem anterior ao corte, as páginas seguintes são ainda mais antigas.
    if (tss.length && Math.min(...tss.filter(Boolean)) < desdeSeg) break
  }
  return resultado
}
