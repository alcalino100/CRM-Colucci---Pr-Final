import { db } from "./inbox-common"

/** Teto de segurança para o número público: nenhum contato (ou robô) gera respostas ilimitadas. */
export const LIMITE_RESPOSTAS_POR_HORA = 20
export const LIMITE_RESPOSTAS_POR_DIA = 60

export function avaliarLimiteContato(respostasUltimaHora: number, respostasUltimas24h: number): { bloqueado: boolean; motivo?: string } {
  if (respostasUltimaHora >= LIMITE_RESPOSTAS_POR_HORA) return { bloqueado: true, motivo: `${respostasUltimaHora} respostas da IA na última hora (limite ${LIMITE_RESPOSTAS_POR_HORA})` }
  if (respostasUltimas24h >= LIMITE_RESPOSTAS_POR_DIA) return { bloqueado: true, motivo: `${respostasUltimas24h} respostas da IA nas últimas 24h (limite ${LIMITE_RESPOSTAS_POR_DIA})` }
  return { bloqueado: false }
}

/** Quantas respostas da IA esta conversa já recebeu na última hora e nas últimas 24h. */
export async function contarRespostasDaIa(convId: string): Promise<{ hora: number; dia: number }> {
  const agora = Date.now()
  const { data } = await db()
    .from("messages_ia")
    .select("created_at")
    .eq("conversation_id", convId)
    .eq("role", "ai")
    .gte("created_at", new Date(agora - 24 * 3_600_000).toISOString())
    .limit(500)
  const linhas = (data ?? []) as { created_at: string }[]
  const hora = linhas.filter((l) => agora - new Date(l.created_at).getTime() < 3_600_000).length
  return { hora, dia: linhas.length }
}

/** Teto mensal de gasto com IA em USD (env IA_TETO_MENSAL_USD). 0/vazio = sem teto. */
export const tetoMensalUsd = (): number => {
  const n = Number(process.env.IA_TETO_MENSAL_USD ?? 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

let cacheGasto: { em: number; usd: number } | null = null

/** Gasto estimado do mês corrente (soma de conversation_analytics), memorizado por 5 min. */
export async function gastoDoMesUsd(): Promise<number> {
  if (cacheGasto && Date.now() - cacheGasto.em < 300_000) return cacheGasto.usd
  const ini = new Date()
  ini.setUTCDate(1)
  ini.setUTCHours(0, 0, 0, 0)
  try {
    const { data } = await db().from("conversation_analytics").select("api_cost_usd").gte("created_at", ini.toISOString()).limit(20000)
    const usd = ((data ?? []) as { api_cost_usd: number | null }[]).reduce((s, r) => s + Number(r.api_cost_usd ?? 0), 0)
    cacheGasto = { em: Date.now(), usd }
    return usd
  } catch {
    return cacheGasto?.usd ?? 0
  }
}

/** true quando há teto configurado e o gasto do mês já o alcançou: a IA passa a usar o modelo menor. */
export async function tetoMensalAtingido(): Promise<boolean> {
  const teto = tetoMensalUsd()
  if (!teto) return false
  return (await gastoDoMesUsd()) >= teto
}

export const MODELO_ECONOMICO_CLAUDE = "claude-haiku-5-5"
