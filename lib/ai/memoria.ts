import { db } from "./inbox-common"

/** Quantas mensagens recentes seguem inteiras no prompt quando já existe resumo. */
export const RECENTES_COM_RESUMO = 12
/** Só resume quando há pelo menos isto de mensagens ANTIGAS ainda não cobertas. */
export const MINIMO_PARA_RESUMIR = 10
export const MAX_CHARS_RESUMO = 1800

export type Msg = { role: string; content: string; created_at?: string }
export type Memoria = { resumo: string; ate_em: string | null }

/** Quais mensagens entram no resumo: as mais antigas que as RECENTES_COM_RESUMO e ainda não cobertas. */
export function selecionarParaResumir(todas: Msg[], ateEm: string | null): Msg[] {
  const antigas = todas.slice(0, Math.max(0, todas.length - RECENTES_COM_RESUMO))
  return ateEm ? antigas.filter((m) => !m.created_at || m.created_at > ateEm) : antigas
}

export function precisaResumir(todas: Msg[], mem: Memoria | null): boolean {
  return selecionarParaResumir(todas, mem?.ate_em ?? null).length >= MINIMO_PARA_RESUMIR
}

export function promptDeResumo(anterior: string, novas: Msg[]): string {
  const dialogo = novas.map((m) => `${m.role === "user" ? "Cliente" : "Atendente"}: ${m.content}`).join("\n").slice(0, 8000)
  return [
    "Atualize o resumo desta conversa de atendimento imobiliário (WhatsApp), em português, no máximo 12 linhas curtas.",
    "Registre só FATOS ditos pelo cliente: nome, o que deseja (comprar/alugar/2ª via/dúvida), bairro, valores, prazos, documentos pedidos, pendências e combinados. Não invente nada.",
    anterior ? `RESUMO ANTERIOR:\n${anterior}` : "",
    `NOVAS MENSAGENS:\n${dialogo}`,
    "Responda apenas com o resumo atualizado.",
  ].filter(Boolean).join("\n\n")
}

export async function lerMemoria(convId: string): Promise<Memoria | null> {
  try {
    const { data } = await db().from("conversa_memoria").select("resumo,ate_em").eq("conversation_id", convId).maybeSingle()
    return data && (data as Memoria).resumo ? (data as Memoria) : null
  } catch {
    return null
  }
}

/** Atualiza o resumo (best-effort, modelo menor). Chamado depois da resposta, nunca atrasa o cliente. */
export async function atualizarMemoria(convId: string, aiId: string): Promise<void> {
  try {
    const { data } = await db().from("messages_ia").select("role,content,created_at").eq("conversation_id", convId).order("created_at", { ascending: true }).limit(300)
    const todas = (data ?? []) as Msg[]
    const mem = await lerMemoria(convId)
    if (!precisaResumir(todas, mem)) return
    const novas = selecionarParaResumir(todas, mem?.ate_em ?? null)
    const { resolverCredencialClaude } = await import("@/lib/assistente/ia-claude")
    const cred = await resolverCredencialClaude(aiId)
    if (!cred) return
    const { chamarClaudeComFallback, CLAUDE_MODELO_RAPIDO } = await import("./claude")
    const r = await chamarClaudeComFallback({
      apiKey: cred.apiKey,
      modelos: [CLAUDE_MODELO_RAPIDO],
      system: "Você resume conversas de atendimento com fidelidade e sem inventar.",
      messages: [{ role: "user", content: promptDeResumo(mem?.resumo ?? "", novas) }],
      maxTokens: 500,
      temperature: 0.2,
      maxRetries: 1,
      timeoutMs: 20_000,
    })
    const resumo = r.texto.trim().slice(0, MAX_CHARS_RESUMO)
    if (!resumo) return
    const ultima = novas[novas.length - 1]?.created_at ?? new Date().toISOString()
    await db().from("conversa_memoria").upsert({ conversation_id: convId, resumo, ate_em: ultima, msgs_resumidas: (todas.length - RECENTES_COM_RESUMO), atualizado_em: new Date().toISOString() })
  } catch {
    /* memória é otimização: falhar não pode afetar o atendimento */
  }
}
