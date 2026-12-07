import { describe, it, expect } from "vitest"
import { precisaResumir, selecionarParaResumir, promptDeResumo, RECENTES_COM_RESUMO, MINIMO_PARA_RESUMIR } from "@/lib/ai/memoria"

const msgs = (n: number) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? "ai" : "user", content: `m${i}`, created_at: new Date(2026, 11, 7, 10, i).toISOString() }))

describe("memória da conversa", () => {
  it("não resume conversa curta", () => {
    expect(precisaResumir(msgs(RECENTES_COM_RESUMO + MINIMO_PARA_RESUMIR - 1), null)).toBe(false)
  })
  it("resume quando há mensagens antigas suficientes e mantém as recentes de fora", () => {
    const todas = msgs(RECENTES_COM_RESUMO + MINIMO_PARA_RESUMIR)
    expect(precisaResumir(todas, null)).toBe(true)
    const sel = selecionarParaResumir(todas, null)
    expect(sel).toHaveLength(MINIMO_PARA_RESUMIR)
    expect(sel.at(-1)!.content).toBe(`m${MINIMO_PARA_RESUMIR - 1}`)
  })
  it("não repete o que o resumo anterior já cobre", () => {
    const todas = msgs(40)
    const ate = todas[19].created_at!
    const sel = selecionarParaResumir(todas, ate)
    expect(sel.every((m) => m.created_at! > ate)).toBe(true)
    expect(sel).toHaveLength(40 - RECENTES_COM_RESUMO - 20)
  })
  it("o prompt manda não inventar e inclui o resumo anterior", () => {
    const p = promptDeResumo("Cliente quer alugar em Sorocaba", msgs(3))
    expect(p).toMatch(/não invente/i)
    expect(p).toContain("Cliente quer alugar em Sorocaba")
  })
})
