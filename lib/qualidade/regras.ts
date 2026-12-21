import { NOTA_RISCO } from "./setores"

export type Msg = { papel: "cliente" | "assistente" | "sistema"; conteudo: string; criadoEm: string }
export type Sentimento = "positivo" | "neutro" | "negativo"
export type Avaliacao = {
  nota: number
  sentimento: Sentimento
  reclamacao: boolean
  risco: boolean
  resumo: string
  problemas: string[]
  origem: "regra" | "ia"
  tokens: number
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const RE_RECLAMACAO = /\b(reclam\w*|absurdo|vergonha|pessimo|horrivel|descaso|palhacada|demora\w*|ninguem (responde|atende)|sem resposta|procon|processo|justica|advogad\w*|cancelar|insatisf\w*|enganad\w*|golpe)\b/
const RE_AMEACA = /\b(procon|processo|justica|advogad\w*|golpe|reclame aqui)\b/
const RE_ELOGIO = /\b(obrigad\w*|muito bom|excelente|otimo|perfeito|agradec\w*|top|show)\b/

export const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** Avaliação sem IA (sem custo): serve sozinha ou como base/descontos da nota da IA. */
export function avaliarPorRegras(msgs: Msg[], status: string, agora: Date): Avaliacao {
  const cliente = msgs.filter((m) => m.papel === "cliente")
  const texto = norm(cliente.map((m) => m.conteudo).join(" \n "))
  const reclamacao = RE_RECLAMACAO.test(texto)
  const ameaca = RE_AMEACA.test(texto)
  const elogio = RE_ELOGIO.test(texto)
  const problemas: string[] = []
  let nota = 85

  if (reclamacao) { nota -= 25; problemas.push("Cliente reclamou ou demonstrou insatisfação") }
  if (ameaca) { nota -= 20; problemas.push("Cliente citou Procon, processo ou golpe") }
  const ultima = msgs.filter((m) => m.papel !== "sistema").at(-1)
  const encerramento = !!ultima && (RE_ELOGIO.test(norm(ultima.conteudo)) || ultima.conteudo.trim().length <= 12) // "obrigado", "ok", "valeu" não pedem resposta
  if (ultima?.papel === "cliente" && !encerramento && agora.getTime() - new Date(ultima.criadoEm).getTime() > 2 * 3600_000) {
    nota -= 20; problemas.push("Última mensagem do cliente ficou sem resposta")
  }
  if (status === "transferida") { nota -= 5; problemas.push("Atendimento transferido para a equipe") }
  if (cliente.length >= 8) { nota -= 10; problemas.push("Muito vai-e-vem: o cliente precisou insistir") }
  if (elogio && !reclamacao) nota += 5
  nota = clamp(nota)

  const sentimento: Sentimento = reclamacao ? "negativo" : elogio ? "positivo" : "neutro"
  return { nota, sentimento, reclamacao, risco: reclamacao && nota < NOTA_RISCO, resumo: "", problemas, origem: "regra", tokens: 0 }
}

/** Junta a leitura da IA com as regras: a IA manda na nota, mas reclamação/abandono detectados por regra nunca somem. */
export function combinar(regra: Avaliacao, ia: { nota: number; sentimento: Sentimento; resumo: string; problemas: string[]; risco: boolean; reclamacao: boolean; tokens: number } | null): Avaliacao {
  if (!ia) return regra
  const reclamacao = regra.reclamacao || ia.reclamacao
  // a IA manda na nota, mas os descontos objetivos das regras (reclamação, abandono) não podem ser ignorados
  const nota = clamp(Math.min(ia.nota, regra.nota + 20))
  const problemas = Array.from(new Set([...regra.problemas, ...ia.problemas])).slice(0, 6)
  return {
    nota,
    sentimento: reclamacao && ia.sentimento === "positivo" ? "neutro" : ia.sentimento,
    reclamacao,
    risco: ia.risco || (reclamacao && nota < NOTA_RISCO),
    resumo: ia.resumo.slice(0, 400),
    problemas,
    origem: "ia",
    tokens: ia.tokens,
  }
}
