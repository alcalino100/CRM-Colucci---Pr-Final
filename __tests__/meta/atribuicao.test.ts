import { describe, it, expect } from "vitest"
import { filtrarOrfaos, sugerirCampanha, contarPorCorretor, emParalelo, FILTROS_PADRAO } from "@/lib/meta/atribuicao"
import type { Lead } from "@/lib/mock-data"

const NOW = new Date("2026-11-30T12:00:00Z").getTime()
const mk = (o: Partial<Lead>): Lead => ({ id: "x", nome: "Fulano", telefone: "(18) 99999-0000", origem: "Tráfego Pago", status: "novo", corretorId: "c1", criadoEm: "2026-11-29T10:00:00Z", ...o } as Lead)

describe("filtrarOrfaos", () => {
  const leads = [
    mk({ id: "1", nome: "Ana", corretorId: "c1" }),
    mk({ id: "2", nome: "Bruno", corretorId: "c2", utmCampaign: "camp-a" }),
    mk({ id: "3", nome: "Carla", origem: "Indicação", utmCampaign: "x" }),
    mk({ id: "4", nome: "Davi", corretorId: undefined, criadoEm: "2026-08-01T00:00:00Z", imovelRef: "AP123" }),
  ]
  it("esconde outras origens por padrão", () => {
    expect(filtrarOrfaos(leads, FILTROS_PADRAO, NOW).map((l) => l.id)).toEqual(["1", "2", "4"])
  })
  it("inclui outras origens quando pedido", () => {
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, incluirOutrasOrigens: true }, NOW)).toHaveLength(4)
  })
  it("filtra por corretor e 'sem'", () => {
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, corretorId: "c2" }, NOW).map((l) => l.id)).toEqual(["2"])
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, corretorId: "sem" }, NOW).map((l) => l.id)).toEqual(["4"])
  })
  it("filtra por período, rastreio e busca", () => {
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, periodoDias: 30 }, NOW).map((l) => l.id)).toEqual(["1", "2"])
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, rastreio: "com_ref" }, NOW).map((l) => l.id)).toEqual(["4"])
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, rastreio: "sem_rastreio" }, NOW).map((l) => l.id)).toEqual(["1"])
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, busca: "bruno" }, NOW)).toHaveLength(1)
    expect(filtrarOrfaos(leads, { ...FILTROS_PADRAO, busca: "99999" }, NOW)).toHaveLength(3)
  })
})

describe("sugerirCampanha", () => {
  const camps = [{ id: "111", name: "Casas Centro" }, { id: "222", name: "Apto AP123 Lançamento" }]
  it("por UTM igual ao id ou nome", () => {
    expect(sugerirCampanha({ utmCampaign: "111" }, camps)).toEqual({ campanhaId: "111", motivo: "utm" })
    expect(sugerirCampanha({ utmCampaign: "casas centro" }, camps)?.campanhaId).toBe("111")
  })
  it("por referência do imóvel quando única", () => {
    expect(sugerirCampanha({ imovelRef: "ap123" }, camps)).toEqual({ campanhaId: "222", motivo: "ref" })
    expect(sugerirCampanha({ imovelRef: "ap" }, camps)).toBeNull()
    expect(sugerirCampanha({}, camps)).toBeNull()
  })
})

describe("contarPorCorretor", () => {
  it("agrupa e ordena", () => {
    const r = contarPorCorretor([mk({ corretorId: "a" }), mk({ corretorId: "b" }), mk({ corretorId: "b" }), mk({ corretorId: undefined })], (id) => id.toUpperCase())
    expect(r[0]).toEqual({ id: "b", nome: "B", total: 2 })
    expect(r.find((x) => x.id === "sem")?.nome).toBe("Sem corretor")
  })
})

describe("emParalelo", () => {
  it("respeita o limite e conta falhas", async () => {
    let ativos = 0, pico = 0
    const r = await emParalelo([1, 2, 3, 4, 5, 6], 2, async (n) => { ativos++; pico = Math.max(pico, ativos); await new Promise((r) => setTimeout(r, 5)); ativos--; if (n === 3) throw new Error("x"); return n !== 5 })
    expect(pico).toBeLessThanOrEqual(2)
    expect(r).toEqual({ ok: 4, falhas: 2 })
  })
})
