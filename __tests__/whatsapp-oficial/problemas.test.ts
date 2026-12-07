import { describe, expect, it } from "vitest"
import { traduzirProblemas } from "@/lib/whatsapp-oficial/status-texto"

const p = (descricao: string, entidade = "PHONE_NUMBER") => ({ entidade, codigo: 1, descricao, solucao: null })

describe("traduzirProblemas", () => {
  it("omite os avisos de chamadas SIP (não afetam mensagens)", () => {
    expect(traduzirProblemas([p("WhatsApp Business calling cannot use SIP because it is not enabled"), p("This app cannot use SIP for WhatsApp Business calling because ...")])).toEqual([])
  })
  it("traduz pagamento e junta repetidos de entidades diferentes", () => {
    const r = traduzirProblemas([p("There is an error with the payment method. This will block business initiated conversations."), p("There is an error with the payment method.", "WABA"), p("There is an error with the payment method.", "BUSINESS")])
    expect(r).toHaveLength(1)
    expect(r[0].titulo).toContain("pagamento")
    expect(r[0].gravidade).toBe("erro")
    expect(r[0].detalhe).toContain("PHONE_NUMBER")
    expect(r[0].detalhe).toContain("WABA")
    expect(r[0].detalhe).toContain("BUSINESS")
  })
  it("traduz número não vinculado (OTP)", () => {
    const r = traduzirProblemas([p("The phone number you are trying to send messages from is not linked to your WhatsApp account. Register and finish the OTP authentication process")])
    expect(r[0].titulo).toContain("não registrado")
  })
  it("mantém desconhecidos como atenção", () => {
    expect(traduzirProblemas([p("Algo novo")])[0].gravidade).toBe("atencao")
  })
})
