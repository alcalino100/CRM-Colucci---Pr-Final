/** Regras puras do disparo de modelos (templates) em lote — seguras para o navegador e para o servidor. */
export const LIMITE_DISPARO = 50

export type DestinatarioDisparo = { telefone: string; variaveis: string[] }
export type LinhaInvalida = { linha: number; texto: string; motivo: string }

/** Telefone BR em dígitos, com 55: aceita 10/11 dígitos (DDD+número) ou 12/13 já com 55. */
export function normalizarTelefoneBr(bruto: string): string | null {
  const d = bruto.replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d
  return null
}

/**
 * Uma pessoa por linha: `telefone` ou `telefone;valor1;valor2…` (valores na ordem das variáveis {{1}}, {{2}}…).
 * Linhas vazias são ignoradas; repetidos contam uma vez só.
 */
export function lerDestinatarios(texto: string, totalVariaveis: number): { validos: DestinatarioDisparo[]; invalidos: LinhaInvalida[]; repetidos: number } {
  const validos: DestinatarioDisparo[] = []
  const invalidos: LinhaInvalida[] = []
  const vistos = new Set<string>()
  let repetidos = 0
  texto.split(/\r?\n/).forEach((linha, i) => {
    const t = linha.trim()
    if (!t) return
    const [tel, ...resto] = t.split(";").map((p) => p.trim())
    const telefone = normalizarTelefoneBr(tel)
    if (!telefone) return void invalidos.push({ linha: i + 1, texto: t, motivo: "telefone inválido (use DDD + número)" })
    const variaveis = resto.slice(0, totalVariaveis)
    if (variaveis.length < totalVariaveis || variaveis.some((v) => !v)) return void invalidos.push({ linha: i + 1, texto: t, motivo: `faltam valores: este modelo usa ${totalVariaveis} variável(is)` })
    if (vistos.has(telefone)) return void (repetidos += 1)
    vistos.add(telefone)
    validos.push({ telefone, variaveis })
  })
  return { validos, invalidos, repetidos }
}
