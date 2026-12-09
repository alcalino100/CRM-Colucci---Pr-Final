import { NextResponse } from "next/server"
import { evolutionConfig, mapConnectionState, notifyDisconnection, onlyDigits, wsupabase } from "@/lib/whatsapp/server"
import { sincronizarInstanciaWaha } from "@/lib/waha/sincronizar"
import { ehInstanciaWaha } from "@/lib/waha/config"
import { exigirSessao, negarAcesso } from "@/lib/auth/sessao"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function fetchWithTimeout(url: string, init: RequestInit, ms = 8000) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: ac.signal })
  } finally {
    clearTimeout(timer)
  }
}

// Consulta ativa: pergunta o estado à Evolution e persiste no banco.
// Assim o status atualiza mesmo sem o webhook estar configurado.
export async function GET(request: Request) {
  const auth = exigirSessao(request)
  if (!auth.ok) return negarAcesso(auth)

  const instanceName = new URL(request.url).searchParams.get("instanceName")
  if (!instanceName) return NextResponse.json({ error: "Instância não informada." }, { status: 400 })

  // Valor atual no banco (fallback caso a Evolution esteja inacessível)
  const { data: row } = await wsupabase
    .from("whatsapp_instancias")
    .select("status, numero, qr_code")
    .eq("instance_name", instanceName)
    .maybeSingle()
  let status: string = row?.status ?? "desconectado"
  let numero: string | null = row?.numero ?? null

  // Provedor WAHA: o estado real vem do WAHA (a Evolution não conhece essa instância).
  if (ehInstanciaWaha(instanceName)) {
    const s = await sincronizarInstanciaWaha(instanceName, row?.status ?? null)
    if (s) { status = s.status; numero = s.numero ?? numero }
    const { data: atualW } = await wsupabase.from("whatsapp_instancias").select("qr_code").eq("instance_name", instanceName).maybeSingle()
    return NextResponse.json({ status, numero, qrCode: status === "conectado" ? null : (atualW?.qr_code ?? row?.qr_code ?? null) })
  }

  const cfg = evolutionConfig()
  if (cfg.ok) {
    try {
      const res = await fetchWithTimeout(`${cfg.url}/instance/connectionState/${encodeURIComponent(instanceName)}`, {
        headers: { apikey: cfg.key },
      })
      if (res.ok) {
        const json = await res.json().catch(() => null)
        const state = json?.instance?.state ?? json?.state
        if (state) status = mapConnectionState(state)

        // Auto-healing: Se constava como conectado no banco mas a Evolution reportou close (queda temporária de socket),
        // tenta restart para reatar a sessão antes de alertar desconexão.
        if (status === "desconectado" && row?.status === "conectado") {
          try {
            await fetchWithTimeout(`${cfg.url}/instance/restart/${encodeURIComponent(instanceName)}`, {
              method: "POST",
              headers: { apikey: cfg.key },
            }, 6000)
            await new Promise((r) => setTimeout(r, 2000))
            const checkRes = await fetchWithTimeout(`${cfg.url}/instance/connectionState/${encodeURIComponent(instanceName)}`, {
              headers: { apikey: cfg.key },
            }, 4000)
            if (checkRes.ok) {
              const checkJson = await checkRes.json().catch(() => null)
              const checkState = checkJson?.instance?.state ?? checkJson?.state
              if (checkState) status = mapConnectionState(checkState)
            }
          } catch {
            /* se falhar, mantém desconectado */
          }
        }

        // Busca o número apenas quando conectado e ainda não conhecido
        if (status === "conectado" && !numero) {
          try {
            const fi = await fetchWithTimeout(
              `${cfg.url}/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
              { headers: { apikey: cfg.key } },
            )
            const arr = await fi.json().catch(() => null)
            const inst = Array.isArray(arr) ? arr[0] : arr
            const owner = inst?.instance?.owner ?? inst?.owner ?? inst?.instance?.ownerJid ?? inst?.ownerJid
            if (owner) numero = onlyDigits(String(owner).split("@")[0])
          } catch {
            /* número é opcional */
          }
        }

        // Persiste para sustentar o status entre sessões
        const { data: anterior } = await wsupabase.from("whatsapp_instancias").select("status").eq("instance_name", instanceName).maybeSingle()
        const patch: Record<string, unknown> = { status, atualizado_em: new Date().toISOString() }
        if (status === "conectado") {
          patch.qr_code = null
          if (numero) patch.numero = numero
        }
        await wsupabase.from("whatsapp_instancias").update(patch).eq("instance_name", instanceName)
        // Instância que estava conectada e caiu: alerta o gestor (WhatsApp + painel)
        // e o dono da instância (painel). Só dispara quando o status muda.
        if (status === "desconectado" && anterior?.status === "conectado") {
          void notifyDisconnection(instanceName)
        }
      }
    } catch {
      /* mantém o valor do banco */
    }
  }

  const { data: atual } = await wsupabase.from("whatsapp_instancias").select("qr_code").eq("instance_name", instanceName).maybeSingle()
  return NextResponse.json({ status, numero, qrCode: status === "conectado" ? null : (atual?.qr_code ?? row?.qr_code ?? null) })
}
