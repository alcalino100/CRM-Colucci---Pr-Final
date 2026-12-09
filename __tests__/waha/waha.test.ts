import { createHmac } from "node:crypto"
import { describe, expect, it } from "vitest"
import { assinaturaWahaValida, converterEventoWaha, estadoDeConexaoWaha } from "@/lib/waha/converter"
import { chatIdWaha } from "@/lib/waha/client"
import { ehInstanciaWaha, sessaoWaha } from "@/lib/waha/config"
import { ehLidNaoResolvido, extrairTelefoneContato } from "@/lib/whatsapp-webhook/contact-filters"

const eventoReal = {
  event: "message.any",
  session: "teste",
  payload: {
    id: "false_85805494210581@lid_3A97CA7E6F680D735C57",
    fromMe: false,
    body: "teste 1",
    _data: {
      key: { remoteJid: "85805494210581@lid", remoteJidAlt: "5518996647087@s.whatsapp.net", fromMe: false, id: "3A97CA7E6F680D735C57", addressingMode: "lid" },
      pushName: "Gui",
      messageTimestamp: 1796845319,
      message: { conversation: "teste 1" },
    },
  },
}

describe("WAHA", () => {
  it("identifica instância e sessão pelo prefixo", () => {
    expect(ehInstanciaWaha("waha:teste")).toBe(true)
    expect(ehInstanciaWaha("Patricia")).toBe(false)
    expect(sessaoWaha("waha:teste")).toBe("teste")
  })

  it("converte mensagem para o formato da Evolution, preservando o número real do LID", () => {
    const r: any = converterEventoWaha(eventoReal)
    expect(r.event).toBe("messages.upsert")
    expect(r.instance).toBe("waha:teste")
    expect(r.data.key.id).toBe("3A97CA7E6F680D735C57")
    expect(extrairTelefoneContato(r.data).telefone).toBe("5518996647087")
    expect(ehLidNaoResolvido(r.data)).toBe(false)
  })

  it("ignora 'message' (duplicaria message.any) e eventos desconhecidos", () => {
    expect(converterEventoWaha({ ...eventoReal, event: "message" })).toBeNull()
    expect(converterEventoWaha({ event: "engine.event", session: "teste" })).toBeNull()
    expect(converterEventoWaha({ event: "message.any" })).toBeNull()
    expect(converterEventoWaha(null)).toBeNull()
  })

  it("fallback sem _data monta a mensagem a partir do corpo normalizado", () => {
    const r: any = converterEventoWaha({ event: "message.any", session: "teste", payload: { id: "true_5518999@c.us_ABC", fromMe: true, to: "5518999@c.us", body: "oi", timestamp: 1 } })
    expect(r.data.key).toEqual({ remoteJid: "5518999@s.whatsapp.net", fromMe: true, id: "ABC" })
    expect(r.data.message.conversation).toBe("oi")
  })

  it("session.status vira connection.update", () => {
    expect(converterEventoWaha({ event: "session.status", session: "teste", payload: { status: "WORKING" } })).toEqual({ event: "connection.update", instance: "waha:teste", data: { state: "open" } })
    expect(estadoDeConexaoWaha("SCAN_QR_CODE")).toBe("connecting")
    expect(estadoDeConexaoWaha("FAILED")).toBe("close")
    expect(estadoDeConexaoWaha(undefined)).toBe("close")
  })

  it("valida a assinatura HMAC-SHA512 e recusa adulteração, ausência e segredo vazio", () => {
    const corpo = JSON.stringify(eventoReal)
    const ass = createHmac("sha512", "segredo").update(corpo).digest("hex")
    expect(assinaturaWahaValida(corpo, ass, "segredo")).toBe(true)
    expect(assinaturaWahaValida(corpo + " ", ass, "segredo")).toBe(false)
    expect(assinaturaWahaValida(corpo, ass, "outro")).toBe(false)
    expect(assinaturaWahaValida(corpo, null, "segredo")).toBe(false)
    expect(assinaturaWahaValida(corpo, ass, "")).toBe(false)
  })

  it("chatId: telefone vira @c.us; grupo e JID passam direto", () => {
    expect(chatIdWaha("+55 (18) 99664-7087")).toBe("5518996647087@c.us")
    expect(chatIdWaha("1203630@g.us")).toBe("1203630@g.us")
  })
})

import { guardarMidiaWaha, midiaDoEventoWaha, urlArquivoWaha } from "@/lib/waha/midia"

describe("WAHA: mídia e mensagens de sistema", () => {
  it("troca o host interno do link do arquivo pelo endereço público", () => {
    expect(urlArquivoWaha("http://1.2.3.4:3000/", "http://localhost:3000/api/files/teste/ABC.jpeg")).toBe("http://1.2.3.4:3000/api/files/teste/ABC.jpeg")
    expect(urlArquivoWaha("http://1.2.3.4:3000", "http://localhost:3000/outra/rota")).toBeNull()
    expect(urlArquivoWaha("http://1.2.3.4:3000", "lixo")).toBeNull()
  })

  it("extrai id e link da mídia do evento; ignora evento sem mídia", () => {
    const ev = { payload: { hasMedia: true, media: { url: "http://localhost:3000/api/files/teste/2A63.jpeg", mimetype: "image/jpeg" }, _data: { key: { id: "2A63" } } } }
    expect(midiaDoEventoWaha(ev)).toEqual({ id: "2A63", url: "http://localhost:3000/api/files/teste/2A63.jpeg", mimetype: "image/jpeg" })
    expect(midiaDoEventoWaha({ payload: { hasMedia: false } })).toBeNull()
    expect(() => guardarMidiaWaha(midiaDoEventoWaha(ev)!)).not.toThrow()
  })

  it("não vira mensagem quando só há conteúdo de sistema", () => {
    const base = { event: "message.any", session: "teste", payload: { _data: { key: { remoteJid: "1@s.whatsapp.net", fromMe: true, id: "X" }, message: { protocolMessage: {}, messageContextInfo: {} } } } }
    expect(converterEventoWaha(base)).toBeNull()
    const comTexto = { ...base, payload: { _data: { ...base.payload._data, message: { conversation: "oi", messageContextInfo: {} } } } }
    expect(converterEventoWaha(comTexto)).not.toBeNull()
  })
})
