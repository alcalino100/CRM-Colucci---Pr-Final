import { describe, it, expect } from "vitest"
import { extrairQualificacao, montarJornada, diasEntre } from "@/lib/jornada/montar"
import type { LeadRow } from "@/lib/jornada/tipos"

const lead: LeadRow = {
  id: "l1", nome: "Marcos Almeida", telefone: "11988771020", origem: "Tráfego Pago", status: "fechado",
  observacoes: "[QUALIFICAÇÃO IA — 19/10/2026] Lead pronto\nImóvel de interesse: 2 dorm. Mooca\nValor: R$ 700-800 mil | Região: Mooca | Tipo: Apartamento\nPagamento: Financiamento | Prazo: 60 dias\nPontos negativos/pendências: Quer vaga dupla; Pede desconto\nResumo: Quer 2 dorm. na Mooca",
  corretor_id: "u1", gestor_responsavel: null, meta_campaign_id: "c1", utm_campaign: null,
  referencia_imovel: "AP-2041", ref_fechamento: "AP-2041", valor_proposta: 782000,
  criado_em: "2026-10-02T12:00:00Z", fechado_em: "2026-12-09T20:00:00Z", negociando_em: null, atualizado_em: "2026-12-09T20:00:00Z",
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
    expect(j.etapas.map((e) => e.tipo)).toEqual(["entrada", "reativacao", "ia", "aguardando", "visita", "fechamento"])
    expect(j.passouPelaIA).toBe(true)
    expect(j.diasCiclo).toBe(68)
    expect(j.etapas[0].titulo).toBe("Entrou na campanha")
    expect(j.etapas[3].titulo).toBe("Aguardando atendimento")
    expect(j.etapas[3].detalhes[0].valor).toBe("Patricia")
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

import { fmtTempo, fmtMinutos, unirLeads, MINUTOS_POR_RESPOSTA_IA } from "@/lib/jornada/montar"

describe("fmtTempo / fmtMinutos", () => {
  it("formata de segundos a dias", () => {
    expect(fmtTempo(20_000)).toBe("menos de 1 min")
    expect(fmtTempo(12 * 60_000)).toBe("12 min")
    expect(fmtTempo(200 * 60_000)).toBe("3 h 20 min")
    expect(fmtTempo(5 * 86_400_000)).toBe("5 dias")
    expect(fmtTempo(86_400_000)).toBe("1 dia")
    expect(fmtMinutos(0)).toBe("0 min")
    expect(fmtMinutos(90)).toBe("1 h 30 min")
  })
})

describe("unirLeads (cadastro duplicado do mesmo telefone)", () => {
  const antigo: LeadRow = { ...lead, id: "old", status: "negociando", criado_em: "2026-10-20T17:03:00Z", meta_campaign_id: "c1", observacoes: "[QUALIFICAÇÃO IA — 20/10/2026] x\nResumo: antigo", fechado_em: null, reativado_em: null, reativacoes_count: 0 }
  const novo: LeadRow = { ...lead, id: "new", criado_em: "2026-12-15T13:03:00Z", meta_campaign_id: null, observacoes: "", reativado_em: null, reativacoes_count: 0 }
  it("parte do cadastro mais antigo e mantém o fechamento do principal", () => {
    const u = unirLeads(novo, [antigo])
    expect(u.id).toBe("new")
    expect(u.criado_em).toBe("2026-10-20T17:03:00Z")
    expect(u.meta_campaign_id).toBe("c1")
    expect(u.observacoes).toContain("antigo")
  })
  it("sem outros, devolve o mesmo lead", () => expect(unirLeads(novo, [])).toBe(novo))
})

describe("tempo e economia da IA", () => {
  it("calcula tempo total, 1º atendimento, intervalos e economia", () => {
    const j = montarJornada(
      { ...lead, observacoes: "", reativado_em: null },
      [],
      [{ lead_id: "l1", tipo: "etapa", status_anterior: "novo", status_novo: "atendimento_humano", responsavel_id: "p", ocorrido_em: "2026-10-02T12:30:00Z" }],
      [],
      ctx,
      { unificouCadastros: true },
    )
    expect(j.primeiroAtendimentoMs).toBe(30 * 60_000)
    expect(j.minutosEconomizados).toBe(0)
    expect(j.unificouCadastros).toBe(true)
    expect(j.etapas[1].desdeAnterior).toBe("30 min")
    expect(j.passouPelaIA).toBe(false)
    const comIA = montarJornada({ ...lead, observacoes: "", reativado_em: null }, [], [], [], ctx, { respostasIA: 10 })
    expect(comIA.minutosEconomizados).toBe(10 * MINUTOS_POR_RESPOSTA_IA)
    expect(comIA.passouPelaIA).toBe(true)
  })
  it("pausa manual da IA conta como entrada do atendimento humano", () => {
    const j = montarJornada({ ...lead, observacoes: "", reativado_em: null }, [], [], [{ lead_id: "l1", event_type: "ia_pausada_mensagem_manual", event_title: "x", created_at: "2026-10-02T12:05:00Z" }], ctx)
    expect(j.etapas.some((e) => e.tipo === "humano")).toBe(true)
  })
})

import { entrouNoFluxo } from "@/lib/jornada/montar"

describe("fluxo da Patricia", () => {
  const base = { ...lead, observacoes: "", reativado_em: null }
  it("job de automação marca o cliente como do fluxo e cria a etapa", () => {
    const j = montarJornada(base, [], [], [], ctx, { primeiraAutomacaoEm: "2026-10-03T12:00:00Z" })
    expect(j.noFluxo).toBe(true)
    expect(j.etapas.some((e) => e.tipo === "automacao")).toBe(true)
  })
  it("mensagem manual isolada NÃO conta como fluxo", () => {
    const j = montarJornada(base, [], [], [{ lead_id: "l1", event_type: "ia_pausada_mensagem_manual", event_title: "x", created_at: "2026-10-02T12:05:00Z" }], ctx)
    expect(j.noFluxo).toBe(false)
  })
  it("monta a sequência automação → IA → follow-up → aguardando → humano → visita → negociação → fechamento", () => {
    const j = montarJornada(
      { ...base, negociando_em: "2026-11-20T12:00:00Z" },
      [{ lead_id: "l1", data: "2026-11-10", horario: "10:00:00", referencias: "AP-2041", corretor_id: "u1" }],
      [],
      [
        { lead_id: "l1", event_type: "lead_moved_automacao", event_title: "x", created_at: "2026-10-03T12:00:00Z" },
        { lead_id: "l1", event_type: "lead_moved_followup", event_title: "x", created_at: "2026-10-10T12:00:00Z" },
        { lead_id: "l1", event_type: "ia_handoff_humano", event_title: "x", created_at: "2026-10-12T12:00:00Z" },
        { lead_id: "l1", event_type: "ia_pausada_mensagem_manual", event_title: "x", created_at: "2026-10-12T13:00:00Z" },
      ],
      ctx,
      { conversaIAEm: "2026-10-04T12:00:00Z" },
    )
    expect(j.etapas.map((e) => e.tipo)).toEqual(["entrada", "automacao", "ia", "followup", "aguardando", "humano", "visita", "negociacao", "fechamento"])
    expect(j.noFluxo).toBe(true)
  })
  it("entrouNoFluxo exige algum sinal real", () => {
    expect(entrouNoFluxo({ automacaoEm: null, iaEm: null, followupEm: null, aguardandoEm: null, passouPelaIA: false })).toBe(false)
    expect(entrouNoFluxo({ automacaoEm: null, iaEm: null, followupEm: "x", aguardandoEm: null, passouPelaIA: false })).toBe(true)
  })
})

describe("lead que ainda não fechou", () => {
  it("não gera etapa de fechamento e o resumo traz a situação atual", () => {
    const j = montarJornada(
      { ...lead, status: "negociando", fechado_em: null, observacoes: "", reativado_em: null },
      [], [], [{ lead_id: "l1", event_type: "lead_moved_automacao", event_title: "x", created_at: "2026-10-03T12:00:00Z" }], ctx,
      { agora: "2026-10-12T12:00:00Z" },
    )
    expect(j.fechado).toBe(false)
    expect(j.fechadoEm).toBeNull()
    expect(j.etapas.some((e) => e.tipo === "fechamento")).toBe(false)
    expect(j.resumo).toContain("Situação atual: Negociando")
    expect(j.diasCiclo).toBe(10)
  })
})
