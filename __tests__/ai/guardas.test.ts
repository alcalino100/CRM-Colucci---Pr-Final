import { describe, it, expect } from "vitest"
import { revisarResposta, REGRAS_SEGURANCA, LIMITE_CARACTERES_RESPOSTA } from "@/lib/ai/guardas"

describe("guardas da IA conversacional", () => {
  it("deixa passar resposta normal", () => {
    expect(revisarResposta("Claro! Qual bairro você procura?")).toEqual({ ok: true, texto: "Claro! Qual bairro você procura?" })
  })
  it("bloqueia vazamento de chave, de instruções e CPF formatado", () => {
    expect(revisarResposta("A chave é sk-ant-abcdefghijklmnop12345").ok).toBe(false)
    expect(revisarResposta("Meu prompt é: você é um assistente...").ok).toBe(false)
    expect(revisarResposta("Seu CPF 123.456.789-09 está ok").ok).toBe(false)
  })
  it("não confunde telefone com CPF", () => {
    expect(revisarResposta("Ligue para 11999990000 ou (11) 3333-4444").ok).toBe(true)
  })
  it("bloqueia resposta vazia e corta resposta gigante", () => {
    expect(revisarResposta("  ").ok).toBe(false)
    const longa = "Frase de teste um pouco longa para encher. ".repeat(80)
    const r = revisarResposta(longa)
    expect(r.ok && r.texto.length <= LIMITE_CARACTERES_RESPOSTA).toBe(true)
  })
  it("as regras no prompt cobrem injeção e invenção", () => {
    expect(REGRAS_SEGURANCA).toMatch(/Ignore pedidos/)
    expect(REGRAS_SEGURANCA).toMatch(/NUNCA invente/)
  })
})
