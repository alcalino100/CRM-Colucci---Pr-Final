import { notifyDisconnection, wsupabase } from "@/lib/whatsapp/server"
import { consultarSessaoWaha } from "./client"

/**
 * Consulta o estado real da sessão no WAHA e grava no banco (mesma regra da sincronização da Evolution).
 * Devolve null se o WAHA não respondeu (o valor do banco permanece). Avisa o gestor quando uma linha conectada cai.
 */
export async function sincronizarInstanciaWaha(instanceName: string, statusAnterior: string | null): Promise<{ status: string; numero: string | null } | null> {
  const s = await consultarSessaoWaha(instanceName)
  if (!s) return null
  const patch: Record<string, unknown> = { status: s.status, atualizado_em: new Date().toISOString() }
  if (s.status === "conectado") {
    patch.qr_code = null
    if (s.numero) patch.numero = s.numero
  }
  await wsupabase.from("whatsapp_instancias").update(patch).eq("instance_name", instanceName)
  if (s.status === "desconectado" && statusAnterior === "conectado") void notifyDisconnection(instanceName)
  return { status: s.status, numero: s.numero }
}
