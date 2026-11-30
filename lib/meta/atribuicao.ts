/** Regras puras da tela de atribuição de campanhas (filtros, sugestão e agrupamento): sem I/O, testáveis. */
import type { Lead } from "@/lib/mock-data"

export type FiltrosOrfaos = {
  busca: string
  corretorId: string      // "todos" | id | "sem"
  status: string          // "todos" | status
  periodoDias: number     // 0 = todos
  rastreio: "todos" | "com_utm" | "com_ref" | "sem_rastreio"
  incluirOutrasOrigens: boolean
}

export const FILTROS_PADRAO: FiltrosOrfaos = { busca: "", corretorId: "todos", status: "todos", periodoDias: 0, rastreio: "todos", incluirOutrasOrigens: false }

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()
const soDigitos = (s: string) => s.replace(/\D/g, "")

export const ehOrigemTrafego = (l: Pick<Lead, "origem">) => l.origem === "Tráfego Pago"

/** Aplica todos os filtros. Por padrão só aparece lead cuja origem é "Tráfego Pago" (os demais, com UTM mas outra origem, ficam ocultos). */
export function filtrarOrfaos(leads: Lead[], f: FiltrosOrfaos, agoraMs = Date.now()): Lead[] {
  const q = norm(f.busca)
  const dig = soDigitos(f.busca)
  return leads.filter((l) => {
    if (!f.incluirOutrasOrigens && !ehOrigemTrafego(l)) return false
    if (q) {
      const achou = norm(l.nome).includes(q) || (dig.length >= 3 && soDigitos(l.telefone ?? "").includes(dig)) || norm(l.imovelRef).includes(q) || norm(l.utmCampaign).includes(q)
      if (!achou) return false
    }
    if (f.corretorId === "sem" && l.corretorId) return false
    if (f.corretorId !== "todos" && f.corretorId !== "sem" && l.corretorId !== f.corretorId) return false
    if (f.status !== "todos" && l.status !== f.status) return false
    if (f.periodoDias > 0) {
      const t = new Date(l.criadoEm).getTime()
      if (!Number.isFinite(t) || agoraMs - t > f.periodoDias * 864e5) return false
    }
    if (f.rastreio === "com_utm" && !norm(l.utmCampaign)) return false
    if (f.rastreio === "com_ref" && !norm(l.imovelRef)) return false
    if (f.rastreio === "sem_rastreio" && (norm(l.utmCampaign) || norm(l.imovelRef))) return false
    return true
  })
}

export type Sugestao = { campanhaId: string; motivo: "utm" | "ref" }

/** Sugere a campanha pelo que o lead já traz: UTM igual ao id/nome da campanha, ou a referência do imóvel citada no nome da campanha. */
export function sugerirCampanha(l: Partial<Pick<Lead, "utmCampaign" | "imovelRef">>, campanhas: { id: string; name: string }[]): Sugestao | null {
  const utm = norm(l.utmCampaign)
  if (utm) {
    const c = campanhas.find((x) => norm(x.id) === utm || norm(x.name) === utm)
    if (c) return { campanhaId: c.id, motivo: "utm" }
  }
  const ref = norm(l.imovelRef)
  if (ref.length >= 3) {
    const achadas = campanhas.filter((x) => norm(x.name).includes(ref))
    if (achadas.length === 1) return { campanhaId: achadas[0].id, motivo: "ref" }
  }
  return null
}

/** Contagem de leads por corretor, do maior para o menor (leads sem corretor entram como "sem"). */
export function contarPorCorretor(leads: Lead[], nome: (id: string) => string): { id: string; nome: string; total: number }[] {
  const mapa = new Map<string, number>()
  for (const l of leads) mapa.set(l.corretorId || "sem", (mapa.get(l.corretorId || "sem") ?? 0) + 1)
  return Array.from(mapa, ([id, total]) => ({ id, nome: id === "sem" ? "Sem corretor" : nome(id), total })).sort((a, b) => b.total - a.total)
}

/** Executa tarefas com no máximo `limite` em paralelo (não derruba o banco numa atribuição em massa). */
export async function emParalelo<T>(itens: T[], limite: number, fn: (i: T) => Promise<boolean>, aoProgredir?: (feitos: number) => void): Promise<{ ok: number; falhas: number }> {
  let idx = 0, ok = 0, falhas = 0, feitos = 0
  const trabalhador = async () => {
    while (idx < itens.length) {
      const atual = itens[idx++]
      try { if (await fn(atual)) ok++; else falhas++ } catch { falhas++ }
      aoProgredir?.(++feitos)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador))
  return { ok, falhas }
}
