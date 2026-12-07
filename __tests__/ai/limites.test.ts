import { describe, it, expect, afterEach } from "vitest"
import { avaliarLimiteContato, tetoMensalUsd, LIMITE_RESPOSTAS_POR_HORA, LIMITE_RESPOSTAS_POR_DIA } from "@/lib/ai/limites"

describe("limites do número público", () => {
  afterEach(() => { delete process.env.IA_TETO_MENSAL_USD })

  it("libera uso normal", () => {
    expect(avaliarLimiteContato(3, 10).bloqueado).toBe(false)
  })
  it("bloqueia pelo limite por hora", () => {
    const r = avaliarLimiteContato(LIMITE_RESPOSTAS_POR_HORA, LIMITE_RESPOSTAS_POR_HORA)
    expect(r.bloqueado).toBe(true)
    expect(r.motivo).toMatch(/última hora/)
  })
  it("bloqueia pelo limite diário", () => {
    expect(avaliarLimiteContato(1, LIMITE_RESPOSTAS_POR_DIA).bloqueado).toBe(true)
  })
  it("teto mensal só vale quando configurado e positivo", () => {
    expect(tetoMensalUsd()).toBe(0)
    process.env.IA_TETO_MENSAL_USD = "120"
    expect(tetoMensalUsd()).toBe(120)
    process.env.IA_TETO_MENSAL_USD = "abc"
    expect(tetoMensalUsd()).toBe(0)
  })
})

import { chamarClaude, custoClaudeUsd } from "@/lib/ai/claude"

describe("cache de prompt e custo do Claude", () => {
  it("manda a parte estável em cache e a variável DEPOIS, sem cache", async () => {
    let corpo: any
    const fetchImpl = (async (_u: string, init: any) => {
      corpo = JSON.parse(init.body)
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ content: [{ type: "text", text: "oi" }], usage: { input_tokens: 10, output_tokens: 5 }, stop_reason: "end_turn" }) }
    }) as any
    await chamarClaude({ apiKey: "k", model: "claude-sonnet-5-5", system: "ESTAVEL", systemVariavel: "HORA 10:32", messages: [{ role: "user", content: "oi" }], fetchImpl })
    expect(corpo.system).toEqual([
      { type: "text", text: "ESTAVEL", cache_control: { type: "ephemeral" } },
      { type: "text", text: "HORA 10:32" },
    ])
  })
  it("custo considera saída e desconto de leitura de cache", () => {
    const sem = custoClaudeUsd("claude-sonnet-5-5", { entrada: 1000, saida: 200, cacheLeitura: 0, cacheEscrita: 0 })
    const com = custoClaudeUsd("claude-sonnet-5-5", { entrada: 0, saida: 200, cacheLeitura: 1000, cacheEscrita: 0 })
    expect(com).toBeLessThan(sem)
    expect(custoClaudeUsd("claude-haiku-5-5", { entrada: 1000, saida: 200, cacheLeitura: 0, cacheEscrita: 0 })).toBeLessThan(sem)
  })
})
