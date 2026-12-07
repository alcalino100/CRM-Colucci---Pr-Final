import { describe, it, expect, vi, beforeEach } from "vitest"

const pausar = vi.fn(async () => {})
const humana = vi.fn(async () => {})
vi.mock("@/lib/ai/inboxHandler", () => ({ pausarIaMensagemManual: pausar }))
vi.mock("@/lib/assistente/whatsapp", () => ({ handleAssistenteMensagemHumana: humana }))
vi.mock("@/lib/whatsapp/server", () => ({ wsupabase: {} }))
vi.mock("@/lib/whatsapp-webhook/lead-attribution", () => ({ encontrarLeadPorTelefone: vi.fn() }))

import { aplicarHandoffHumanoOficial } from "@/lib/whatsapp-oficial/envio"

describe("handoff humano no canal oficial", () => {
  beforeEach(() => vi.clearAllMocks())

  it("pausa a IA conversacional e silencia o Assistente quando uma pessoa responde", async () => {
    await aplicarHandoffHumanoOficial({ instanceName: "oficial:123", telefone: "5511999990000", texto: "Olá, sou da equipe" })
    expect(pausar).toHaveBeenCalledWith({ telefone: "5511999990000", instanceName: "oficial:123", textoOutbound: "Olá, sou da equipe" })
    expect(humana).toHaveBeenCalledWith({ telefone: "5511999990000", texto: "Olá, sou da equipe", instanceName: "oficial:123" })
  })

  it("uma falha na pausa não impede de avisar o Assistente", async () => {
    pausar.mockRejectedValueOnce(new Error("x"))
    await aplicarHandoffHumanoOficial({ instanceName: "oficial:123", telefone: "5511999990000", texto: "oi" })
    expect(humana).toHaveBeenCalled()
  })
})
