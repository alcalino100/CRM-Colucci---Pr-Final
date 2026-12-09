import { describe, expect, it } from "vitest"
import { configSessaoWaha, numeroDeMe, qrDataUrl, statusCrmDeWaha } from "@/lib/waha/sessao"

describe("sessão WAHA", () => {
  it("mapeia o status do WAHA para o status do CRM", () => {
    expect(statusCrmDeWaha("WORKING")).toBe("conectado")
    expect(statusCrmDeWaha("SCAN_QR_CODE")).toBe("conectando")
    expect(statusCrmDeWaha("STARTING")).toBe("conectando")
    expect(statusCrmDeWaha("STOPPED")).toBe("desconectado")
    expect(statusCrmDeWaha("FAILED")).toBe("desconectado")
    expect(statusCrmDeWaha(null)).toBe("desconectado")
  })

  it("extrai o número de me.id", () => {
    expect(numeroDeMe({ id: "5518982002006@c.us" })).toBe("5518982002006")
    expect(numeroDeMe(null)).toBeNull()
    expect(numeroDeMe({})).toBeNull()
  })

  it("monta o data URL do QR", () => {
    expect(qrDataUrl({ mimetype: "image/png", data: "AAA" })).toBe("data:image/png;base64,AAA")
    expect(qrDataUrl({ data: "AAA" })).toBe("data:image/png;base64,AAA")
    expect(qrDataUrl({ data: "data:image/png;base64,BBB" })).toBe("data:image/png;base64,BBB")
    expect(qrDataUrl({})).toBeNull()
    expect(qrDataUrl(null)).toBeNull()
  })

  it("configuração da sessão: webhook assinado no endereço canônico, só os eventos necessários", () => {
    const c = configSessaoWaha({ VERCEL_PROJECT_PRODUCTION_URL: "crm.exemplo.app", WAHA_WEBHOOK_SECRET: "seg" } as unknown as NodeJS.ProcessEnv)
    expect(c.webhooks[0].url).toBe("https://crm.exemplo.app/api/whatsapp/waha/webhook")
    expect(c.webhooks[0].events).toEqual(["message.any", "session.status"])
    expect(c.noweb.store).toEqual({ enabled: true, fullSync: false })
  })
})
