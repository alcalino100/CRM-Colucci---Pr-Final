/** Setores acompanhados pela IA de qualidade. Ajustar aqui (e as metas em qualidade_config) conforme o questionário do proprietário. */
export const SETORES = ["recepcao", "financeiro", "relacoes_publicas", "destrato", "captacao", "vendas", "locacao"] as const
export type Setor = (typeof SETORES)[number]

export const ROTULO_SETOR: Record<Setor, string> = {
  recepcao: "Recepção",
  financeiro: "Financeiro",
  relacoes_publicas: "Relações Públicas",
  destrato: "Destrato",
  captacao: "Captação",
  vendas: "Vendas",
  locacao: "Locação",
}

export const META_NOTA_PADRAO = 80
export const MIN_AVALIACOES_ALERTA = 5
export const JANELA_MEDIA_DIAS = 7
export const RECLAMACOES_24H_ALERTA = 3
export const NOTA_RISCO = 40

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

const RE_DESTRATO = /\b(distrat\w*|rescis\w*|desfaz\w*\s+(o\s+)?(negocio|contrato|compra)|cancel\w*\s+(o\s+)?(contrato|compra|negocio)|desist\w*)\b/
const RE_RP = /\b(atendente|humano|reclam\w*|ouvidoria|gerente|pessoa de verdade)\b/

/** Setor do atendimento: palavras do cliente (destrato) > departamento gravado pelo assistente > pedido de humano > recepção. */
export function setorDoAtendimento(p: { departamento?: string | null; intencao?: string | null; textoCliente: string }): Setor {
  const t = norm(p.textoCliente)
  if (RE_DESTRATO.test(t)) return "destrato"
  switch (p.departamento) {
    case "financeiro": return "financeiro"
    case "locacao": return "locacao"
    case "vendas": return "vendas"
    case "captacao": return "captacao"
  }
  switch (p.intencao) {
    case "falar_com_humano": return "relacoes_publicas"
    case "segunda_via_boleto": case "informe_rendimentos": case "reajuste": case "financeiro_outros": return "financeiro"
    case "locacao": return "locacao"
    case "vendas": return "vendas"
    case "captacao": return "captacao"
  }
  if (RE_RP.test(t)) return "relacoes_publicas"
  return "recepcao"
}
