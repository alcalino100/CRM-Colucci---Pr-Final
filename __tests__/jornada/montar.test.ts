import { describe, it, expect } from "vitest"
import { extrairQualificacao, montarJornada, diasEntre } from "@/lib/jornada/montar"
import type { LeadRow } from "@/lib/jornada/tipos"

const lead: LeadRow = {
  id: "l1", nome: "Marcos Almeida", telefone: "11988771020", origem: "Tráfego Pago", status: "fechado",
  observacoes: "[QUALIFICAÇÃO IA — 19/10/2026] Lead pronto\nImóvel de interesse: 2 dorm. Mooca\nValor: R$ 700-800 mil | Região: Mooca | Tipo: Apartamento\nPagamento: Financiamento | Prazo: 60 dias\nPontos negativos/pendências: Quer vaga dupla; Pede desconto\nResumo: Quer 2 dorm. na Mooca",
  corretor_id: "u1", gestor_responsavel: null, meta_campaign_id: "c1", utm_campaign: null,
  referencia_imovel: "AP-2041", ref_fechamento: "AP-2041", valor_proposta: 782000,
  criado_em: "2026-10-02T12:00:00Z", fechado_em: "2026-12-09T20:00:00Z", atualizado_em: "2026-12-09T20:00:00Z",
  reativado_em: "2026-10-19T13:00:00Z", reativacoes_count: 1,
}
const ctx = {
  nomeUsuario: (id: string | null | undefined) => (id === "u1" ? "Rafael" : id === "p" ? "Patricia" : "Sem responsável"),
  nomeCampanha: (id: string | null | undefined) => (id === "c1" ? "Mooca Lançamento" : null),
}

describe("extrairQualificacao", () => {
  it("lê o bloco mais recente e estrutura os campos", () => {
    const r = extrairQualificacao(lead.observacoes)!
    expect(r.data).toBe("19/10/2026")
    expect(r.q.interesse).toBe("2 dorm. Mooca")
    expect(r.q.valor).toBe("R$ 700-800 mil")
    expect(r.q.prazo).toBe("60 dias")
    expect(r.q.negativos).toEqual(["Quer vaga dupla", "Pede desconto"])
    expect(r.q.resumo).toBe("Quer 2 dorm. na Mooca")
  })
  it("ignora traços e devolve null sem bloco", () => {
    expect(extrairQualificacao("[QUALIFICAÇÃO IA — 01/01/2026] x\nValor: — | Região: — | Tipo: —")!.q.valor).toBeUndefined()
    expect(extrairQualificacao("só observação")).toBeNull()
    expect(extrairQualificacao(null)).toBeNull()
  })
})

describe("montarJornada", () => {
  it("monta a jornada completa em ordem cronológica", () => {
    const j = montarJornada(
      lead,
      [{ lead_id: "l1", data: "2026-10-29", horario: "15:00:00", referencias: "AP-2041", corretor_id: "u1" }],
      [{ lead_id: "l1", tipo: "etapa", status_anterior: "atendimento_ia", status_novo: "atendimento_humano", responsavel_id: "p", ocorrido_em: "2026-10-19T13:41:00Z" }],
      [{ lead_id: "l1", event_type: "ia_handoff_humano", event_title: "x", created_at: "2026-10-19T13:40:00Z" }],
      ctx,
    )
    expect(j.etapas.map((e) => e.tipo)).toEqual(["entrada", "reativacao", "ia", "humano", "visita", "fechamento"])
    expect(j.passouPelaIA).toBe(true)
    expect(j.diasCiclo).toBe(68)
    expect(j.etapas[0].titulo).toBe("Entrou na campanha")
    expect(j.etapas[3].titulo).toBe("Patricia assumiu a conversa")
    expect(j.resumo).toContain("Mooca Lançamento")
    expect(j.resumo).toContain("AP-2041")
    expect(j.resumo).toContain("R$")
  })
  it("lead sem IA, sem campanha e sem visita gera jornada enxuta", () => {
    const j = montarJornada({ ...lead, observacoes: "", meta_campaign_id: null, reativado_em: null, reativacoes_count: 0, valor_proposta: null }, [], [], [], ctx)
    expect(j.etapas.map((e) => e.tipo)).toEqual(["entrada", "fechamento"])
    expect(j.passouPelaIA).toBe(false)
    expect(j.etapas[0].titulo).toBe("Entrou como lead")
    expect(j.resumo).toContain("fechamento")
  })
})

describe("diasEntre", () => {
  it("nunca é negativo", () => expect(diasEntre("2026-02-01", "2026-01-01")).toBe(0))
})
