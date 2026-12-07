import { describe, expect, it } from "vitest"
import { lerDestinatarios, normalizarTelefoneBr } from "@/lib/whatsapp-oficial/disparo"

describe("normalizarTelefoneBr", () => {
  it("aceita com e sem 55 e com máscara", () => {
    expect(normalizarTelefoneBr("(18) 99664-7087")).toBe("5518996647087")
    expect(normalizarTelefoneBr("+55 18 99664-7087")).toBe("5518996647087")
    expect(normalizarTelefoneBr("1832231234")).toBe("551832231234")
  })
  it("recusa números fora do padrão", () => {
    expect(normalizarTelefoneBr("12345")).toBeNull()
    expect(normalizarTelefoneBr("44123456789012")).toBeNull()
  })
})

describe("lerDestinatarios", () => {
  it("lê telefone e variáveis, ignora vazias e conta repetidos", () => {
    const r = lerDestinatarios("18996647087;Maria\n\n(18) 99664-7087;Outra\n18991111111;João", 1)
    expect(r.validos).toEqual([{ telefone: "5518996647087", variaveis: ["Maria"] }, { telefone: "5518991111111", variaveis: ["João"] }])
    expect(r.repetidos).toBe(1)
    expect(r.invalidos).toHaveLength(0)
  })
  it("aponta a linha com telefone inválido ou variável faltando", () => {
    const r = lerDestinatarios("123;Ana\n18996647087", 1)
    expect(r.validos).toHaveLength(0)
    expect(r.invalidos.map((l) => l.linha)).toEqual([1, 2])
  })
  it("modelo sem variáveis aceita só o telefone", () => {
    expect(lerDestinatarios("18996647087", 0).validos).toHaveLength(1)
  })
})
