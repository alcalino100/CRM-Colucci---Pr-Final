// Gravação das notificações do WhatsApp (alerta de queda, linha parada, recuperação automática).
//
// A tabela `notificacoes` exige `usuario_id` (NOT NULL). Estes alertas eram gravados só com `para_role`/`para_usuario_id`,
// o banco recusava e o erro era engolido: nenhum aviso de "WhatsApp caiu/parou" chegou ao painel e a trava de 6h da
// auto-recuperação nunca valeu. Aqui todo registro recebe um `usuario_id` válido.

import { logger } from "@/lib/logger"
import { wsupabase } from "@/lib/whatsapp/server"

type Notificacao = Record<string, unknown>

/** Garante usuario_id em cada notificação: o dele, o do destinatário direto ou o de reserva (um gestor). */
export function comUsuarioId(notifs: Notificacao[], reservaId: string | null): Notificacao[] {
  return notifs.map((n) => {
    const id = (typeof n.usuario_id === "string" && n.usuario_id) || (typeof n.para_usuario_id === "string" && n.para_usuario_id) || reservaId
    return id ? { ...n, usuario_id: id } : n
  })
}

let gestorReserva: { id: string | null; em: number } | null = null

async function idGestorReserva(): Promise<string | null> {
  if (gestorReserva && Date.now() - gestorReserva.em < 10 * 60_000) return gestorReserva.id
  const { data } = await wsupabase
    .from("usuarios")
    .select("id")
    .in("role", ["gestor_master", "gestor"])
    .eq("status", "ativo")
    .order("role", { ascending: false })
    .limit(1)
  const id = (data?.[0]?.id as string | undefined) ?? null
  gestorReserva = { id, em: Date.now() }
  return id
}

/** Grava as notificações e devolve a mensagem de erro (ou null). Nunca lança. */
export async function gravarNotificacoes(notifs: Notificacao[]): Promise<string | null> {
  if (notifs.length === 0) return null
  try {
    const reserva = notifs.some((n) => !n.usuario_id && !n.para_usuario_id) ? await idGestorReserva() : null
    const { error } = await wsupabase.from("notificacoes").insert(comUsuarioId(notifs, reserva))
    if (error) {
      logger.warn("Notificação do WhatsApp não gravada", { error: error.message })
      return error.message
    }
    return null
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    logger.warn("Notificação do WhatsApp não gravada", { error: msg })
    return msg
  }
}
