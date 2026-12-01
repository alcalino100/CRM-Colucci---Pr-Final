import { describe, it, expect } from "vitest"
import { extrairQr, extrairPairingCode, qrObsoleto, estadoDaEvolution } from "@/lib/whatsapp/qr"
import { diagnosticarWebhook, EVENTOS_WEBHOOK } from "@/lib/whatsapp/webhook-config"

describe("QR da Evolution", () => {
  it("extrai e normaliza o base64", () => {
    expect(extrairQr({ base64: "AAA" })).toBe("data:image/png;base64,AAA")
    expect(extrairQr({ qrcode: { base64: "data:image/png;base64,BBB" } })).toBe("data:image/png;base64,BBB")
    expect(extrairQr({ data: { qrcode: { base64: "CCC" } } })).toBe("data:image/png;base64,CCC")
    expect(extrairQr({ count: 0 })).toBeNull()
    expect(extrairQr(null)).toBeNull()
  })
  it("não confunde o texto cru 'code' com imagem", () => {
    expect(extrairQr({ code: "2@abc,def" })).toBeNull()
  })
  it("detecta QR vazio ou repetido", () => {
    expect(qrObsoleto(null, "x")).toBe(true)
    expect(qrObsoleto("a", "a")).toBe(true)
    expect(qrObsoleto("b", "a")).toBe(false)
    expect(qrObsoleto("b", null)).toBe(false)
  })
  it("lê pairing code e estado", () => {
    expect(extrairPairingCode({ pairingCode: "ABCD-1234" })).toBe("ABCD-1234")
    expect(extrairPairingCode({ pairingCode: "" })).toBeNull()
    expect(estadoDaEvolution({ instance: { state: "open" } })).toBe("open")
    expect(estadoDaEvolution({ state: "close" })).toBe("close")
  })
})

describe("webhook da instância", () => {
  const url = "https://x.app/api/whatsapp/webhook"
  it("exige os eventos de conexão e QR (instâncias criadas direto na Evolution são consertadas)", () => {
    const antigo = diagnosticarWebhook({ url, enabled: true, events: ["MESSAGES_UPSERT"] }, url)
    expect(antigo.ok).toBe(false)
    expect(antigo.motivos.join()).toContain("CONNECTION_UPDATE")
    expect(diagnosticarWebhook({ url, enabled: true, events: [...EVENTOS_WEBHOOK] }, url).ok).toBe(true)
  })
})
