import { describe, expect, it } from "vitest"
import { homeDaRole, instanciaPermitidaParaRole, isGestorNivel, modulosRole, podeRelacoesPublicas } from "@/lib/roles"
import { rolesAtribuiveis } from "@/lib/auth/usuarios-regras"

describe("perfil Relações Públicas", () => {
  it("não é gestor, não tem Vendas nem Locação e entra no próprio setor", () => {
    expect(isGestorNivel("relacoes_publicas")).toBe(false)
    expect(modulosRole("relacoes_publicas")).toEqual([])
    expect(homeDaRole("relacoes_publicas")).toBe("/relacoes-publicas")
  })
  it("setor aceita o atendente e todo gestor; corretor comum não", () => {
    expect(podeRelacoesPublicas("relacoes_publicas")).toBe(true)
    expect(podeRelacoesPublicas("gestor")).toBe(true)
    expect(podeRelacoesPublicas("gestor_master")).toBe(true)
    expect(podeRelacoesPublicas("corretor_vendas")).toBe(false)
  })
  it("atendente só usa o canal oficial; os demais perfis não mudam", () => {
    expect(instanciaPermitidaParaRole("relacoes_publicas", "oficial:123")).toBe(true)
    expect(instanciaPermitidaParaRole("relacoes_publicas", "patricia-6c2875b4")).toBe(false)
    expect(instanciaPermitidaParaRole("relacoes_publicas", "")).toBe(false)
    expect(instanciaPermitidaParaRole("gestor", "patricia-6c2875b4")).toBe(true)
  })
  it("só Gestor e Master criam o atendente; gestor de módulo não", () => {
    expect(rolesAtribuiveis("gestor")).toContain("relacoes_publicas")
    expect(rolesAtribuiveis("gestor_master")).toContain("relacoes_publicas")
    expect(rolesAtribuiveis("gestor_locacao")).not.toContain("relacoes_publicas")
  })
})
