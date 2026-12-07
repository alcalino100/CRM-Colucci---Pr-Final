"use client"
import { useEffect, useState } from "react"
import { ehCanalOficial } from "@/lib/whatsapp-oficial/config"

export type CanalOficial = { instanceName: string; nome: string }

/** Canais da API oficial disponíveis para o usuário (o servidor já filtra pelo perfil). */
export function useCanaisOficiais() {
  const [canais, setCanais] = useState<CanalOficial[]>([])
  const [carregando, setCarregando] = useState(true)
  useEffect(() => {
    fetch("/api/whatsapp/instancias?oficiais=1").then((r) => r.json())
      .then((j) => setCanais((j.data ?? []).filter((x: { instance_name: string }) => ehCanalOficial(x.instance_name)).map((x: { instance_name: string; corretorNome: string }) => ({ instanceName: x.instance_name, nome: String(x.corretorNome).replace(/ \(API oficial\)$/, "") }))))
      .catch(() => setCanais([]))
      .finally(() => setCarregando(false))
  }, [])
  return { canais, carregando }
}
