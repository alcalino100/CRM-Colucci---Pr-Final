import { describe, it, expect } from "vitest"
import { contarFunil, resumirLead, type LeadResumo } from "@/lib/jornada/funil"

const base: LeadResumo = {
  id: "a", nome: "Ana", telefone: "1", origem: "Tráfego Pago", status: "em_automacao", corretor_id: "u",
  criado_em: "2026-11-01T12:00:00Z", valor_proposta: null, referencia_imovel: "AP-1", ref_fechamento: null,
  fechado_em: null, negociando_em: null,
}
const r = (over: Partial<LeadResumo>, sinais = {}) => resumirLead({ ...base, ...over }, { automacao: "2026-11-01T12:10:00Z", ...sinais }, "Rafael")

describe("resumirLead", () => {
  it("lead só na automação alcança apenas a 1ª etapa", () => {
    const l = r({})
    expect(l.etapaAtual).toBe("automacao")
    expect(l.situacao).toBe("andamento")
    expect(l.alcancou.ia).toBe(false)
  })
  it("status atual implica as etapas humanas anteriores, mas não IA nem follow-up", () => {
    const l = r({ status: "negociando", negociando_em: "2026-11-20T12:00:00Z" })
    expect(l.alcancou.aguardando).toBe(true)
    expect(l.alcancou.visita).toBe(true)
    expect(l.alcancou.negociacao).toBe(true)
    expect(l.alcancou.ia).toBe(false)
    expect(l.alcancou.followup).toBe(false)
    expect(l.alcancou.fechado).toBe(false)
  })
  it("fechado usa fechado_em e situação fechado", () => {
    const l = r({ status: "fechado", fechado_em: "2026-12-01T12:00:00Z", valor_proposta: 500000, ref_fechamento: "AP-9" })
    expect(l.situacao).toBe("fechado")
    expect(l.etapaAtual).toBe("fechado")
    expect(l.datas.fechado).toBe("2026-12-01T12:00:00Z")
    expect(l.imovelRef).toBe("AP-9")
  })
  it("perdido não conta como fechado", () => {
    const l = r({ status: "perdido" })
    expect(l.situacao).toBe("perdido")
    expect(l.alcancou.fechado).toBe(false)
  })
  it("sinais datados marcam IA e follow-up", () => {
    const l = r({ status: "em_followup" }, { ia: "2026-11-01T13:00:00Z", followup: "2026-11-05T13:00:00Z" })
    expect(l.alcancou.ia).toBe(true)
    expect(l.alcancou.followup).toBe(true)
    expect(l.etapaAtual).toBe("followup")
  })
})

describe("contarFunil", () => {
  it("conta, calcula percentuais e tempo médio desde a entrada", () => {
    const leads = [
      r({}),
      r({ id: "b", status: "visita agendada" }, { ia: "2026-11-01T14:10:00Z", visita: "2026-11-03T12:10:00Z" }),
      r({ id: "c", status: "fechado", fechado_em: "2026-11-11T12:10:00Z" }, { ia: "2026-11-01T13:10:00Z" }),
      r({ id: "d", status: "perdido" }),
    ]
    const f = contarFunil(leads)
    expect(f.map((x) => x.total)).toEqual([4, 2, 0, 2, 2, 1, 1])
    expect(f[0].pctDoInicio).toBe(100)
    expect(f[1].pctDoInicio).toBe(50)
    expect(f[4].pctDaAnterior).toBe(100)
    expect(f[6].pctDoInicio).toBe(25)
    expect(f[1].mediaMs).toBe(1.5 * 3600_000) // IA: 2 h e 1 h depois da entrada → média 1,5 h
    expect(f[2].mediaMs).toBeNull()
  })
  it("funil vazio não quebra", () => {
    expect(contarFunil([]).every((x) => x.total === 0 && x.pctDoInicio === 0)).toBe(true)
  })
})
