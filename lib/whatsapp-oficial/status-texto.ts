/** Textos de ajuda sobre o estado do número na Meta (puros: usados no servidor e na tela). */
export type Gravidade = "ok" | "atencao" | "erro"

export function explicarNomeExibicao(status: string | null | undefined, novo?: string | null, statusNovo?: string | null): { gravidade: Gravidade; titulo: string; ajuda: string } {
  const s = (status ?? "").toUpperCase()
  const sn = (statusNovo ?? "").toUpperCase()
  if (novo && sn === "PENDING_REVIEW") return { gravidade: "atencao", titulo: `Novo nome "${novo}" em análise`, ajuda: "A Meta está analisando o nome enviado. Costuma levar de algumas horas a 2 dias úteis. Enquanto isso o envio pode ser recusado (erro 131037)." }
  if (novo && sn === "DECLINED") return { gravidade: "erro", titulo: `Novo nome "${novo}" recusado`, ajuda: "Envie outro nome que corresponda à empresa (ex.: Colucci Imóveis), sem frases, telefone, só maiúsculas ou termos genéricos." }
  switch (s) {
    case "APPROVED": return { gravidade: "ok", titulo: "Nome de exibição aprovado", ajuda: "O número já pode enviar mensagens." }
    case "AVAILABLE_WITHOUT_REVIEW": return { gravidade: "ok", titulo: "Nome disponível (sem revisão)", ajuda: "O número já pode enviar mensagens." }
    case "PENDING_REVIEW": return { gravidade: "atencao", titulo: "Nome de exibição em análise", ajuda: "Aguarde a aprovação da Meta (horas a 2 dias úteis). Até lá o envio é recusado com o erro 131037." }
    case "DECLINED": return { gravidade: "erro", titulo: "Nome de exibição recusado", ajuda: "No WhatsApp Manager › Números de telefone, edite o nome para corresponder à empresa e envie de novo." }
    case "EXPIRED": return { gravidade: "erro", titulo: "Nome de exibição expirado", ajuda: "Reenvie o nome para análise no WhatsApp Manager." }
    case "NONE": case "": return { gravidade: "erro", titulo: "Sem nome de exibição aprovado", ajuda: "No WhatsApp Manager › Números de telefone, cadastre o nome de exibição (ex.: Colucci Imóveis) e aguarde a aprovação. Pode exigir a verificação da empresa." }
    default: return { gravidade: "atencao", titulo: `Nome de exibição: ${status}`, ajuda: "Estado não mapeado; confira no WhatsApp Manager." }
  }
}

export function explicarStatusNumero(status: string | null | undefined): { gravidade: Gravidade; titulo: string } {
  switch ((status ?? "").toUpperCase()) {
    case "CONNECTED": return { gravidade: "ok", titulo: "Número conectado" }
    case "PENDING": return { gravidade: "atencao", titulo: "Número pendente de registro" }
    case "FLAGGED": return { gravidade: "atencao", titulo: "Número sinalizado (qualidade baixa)" }
    case "RESTRICTED": return { gravidade: "erro", titulo: "Número restrito (limite atingido)" }
    case "BANNED": return { gravidade: "erro", titulo: "Número banido" }
    case "DISCONNECTED": case "UNVERIFIED": case "MIGRATED": return { gravidade: "erro", titulo: `Número ${String(status).toLowerCase()}` }
    default: return { gravidade: "atencao", titulo: status ? `Status: ${status}` : "Status desconhecido" }
  }
}

export const LIMITE_LEGIVEL: Record<string, string> = { TIER_50: "50 conversas/24h", TIER_250: "250 conversas/24h", TIER_1K: "1.000 conversas/24h", TIER_10K: "10.000 conversas/24h", TIER_100K: "100.000 conversas/24h", TIER_UNLIMITED: "ilimitado" }

export type ProblemaBruto = { entidade: string; codigo: number | null; descricao: string; solucao: string | null }
export type ProblemaTraduzido = { titulo: string; ajuda: string; gravidade: "erro" | "atencao"; /** Onde a Meta aponta o problema (entidades, código e texto original). */ detalhe?: string }

/**
 * Traduz os problemas de "saúde de envio" que a Meta devolve em inglês. Alguns não têm relação com mensagens
 * (ex.: o recurso de chamadas por SIP) e são omitidos para não confundir. Problemas iguais em entidades diferentes viram um só.
 */
export function traduzirProblemas(lista: ProblemaBruto[]): ProblemaTraduzido[] {
  const out: ProblemaTraduzido[] = []
  const vistos = new Map<string, { entidades: Set<string>; codigos: Set<number>; original: string; item: ProblemaTraduzido }>()
  let atual: ProblemaBruto | null = null
  const add = (p: ProblemaTraduzido) => {
    const bruto = atual
    const ja = vistos.get(p.titulo)
    if (ja) {
      if (bruto?.entidade) ja.entidades.add(bruto.entidade)
      if (bruto?.codigo != null) ja.codigos.add(bruto.codigo)
    } else {
      vistos.set(p.titulo, { entidades: new Set(bruto?.entidade ? [bruto.entidade] : []), codigos: new Set(bruto?.codigo != null ? [bruto.codigo] : []), original: bruto?.descricao ?? "", item: p })
      out.push(p)
    }
    const v = vistos.get(p.titulo)!
    const partes = [v.entidades.size ? `onde: ${[...v.entidades].join(", ")}` : "", v.codigos.size ? `código ${[...v.codigos].join(", ")}` : "", v.original ? `Meta: "${v.original}"` : ""].filter(Boolean)
    v.item.detalhe = partes.join(" · ") || undefined
  }
  for (const p of lista) {
    atual = p
    const d = p.descricao.toLowerCase()
    if (d.includes("sip") || d.includes("calling")) continue // chamadas de voz: não afeta o envio de mensagens
    if (d.includes("payment method")) {
      add({ titulo: "Problema na forma de pagamento da conta", gravidade: "erro", ajuda: "A Meta bloqueia o envio de mensagens iniciadas pela empresa enquanto a forma de pagamento estiver com erro. Em Configurações do negócio › Cobrança e pagamentos (ou WhatsApp Manager › Cobrança), troque ou valide o cartão e confirme que está vinculado à conta do WhatsApp Business." })
    } else if (d.includes("not linked to your whatsapp account") || d.includes("otp")) {
      add({ titulo: "Número ainda não registrado na conta", gravidade: "erro", ajuda: "Conclua a verificação por código: WhatsApp Manager › Números de telefone › o número › verificar/registrar, e digite o código recebido por SMS ou ligação de voz." })
    } else if (d.includes("display name")) {
      add({ titulo: "Nome de exibição ainda não aprovado", gravidade: "atencao", ajuda: "Aguarde a análise da Meta (horas a 2 dias úteis)." })
    } else {
      add({ titulo: p.descricao, gravidade: "atencao", ajuda: p.solucao ?? "Veja o detalhe em WhatsApp Manager." })
    }
  }
  return out
}
