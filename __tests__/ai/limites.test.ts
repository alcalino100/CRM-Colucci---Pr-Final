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
