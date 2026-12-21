/**
 * Questionário de qualidade por setor + respostas-base propostas.
 * As respostas-base vêm das decisões do dono já documentadas (docs/assistente-requisitos.md: SLA de 1 h, tom formal em
 * cobrança/reclamação, Ricardinho como escalação, abrir chamado com confirmação do responsável) e de boas práticas.
 * São PROPOSTAS para o proprietário validar: tudo que não está documentado vai marcado "(a confirmar)".
 */
export type SecaoQuestionario = { id: string; titulo: string; perguntas: { pergunta: string; base: string }[] }

const q = (setor: string) => [
  `Como funciona o trabalho de ${setor}, do começo ao fim? Quais são as etapas e quando cada uma conta como concluída?`,
  `Quem deve avaliar o serviço de ${setor} e em que momento? O que seria um serviço muito bom, e o que dá errado hoje?`,
  `Qual meta você quer para ${setor}? E se alguém avaliar mal, o que deve acontecer, quem age e em quanto tempo?`,
]
const REGRA_NOTA_BAIXA = "Nota baixa ou reclamação: alerta ao responsável da área na hora, que tem 1 hora para dar o primeiro retorno ao cliente (decisão já definida); passou de 1 hora sem retorno, avisar o Ricardinho, repetidamente, até alguém assumir."

export const QUESTIONARIO: SecaoQuestionario[] = [
  { id: "geral", titulo: "Visão geral", perguntas: [
    { pergunta: "Para a Colucci, o que significa \"qualidade\" hoje? O que você quer descobrir ao abrir um painel na segunda-feira?",
      base: "Qualidade é o cliente ser respondido rápido, ter o problema resolvido sem precisar insistir e ficar satisfeito. Na segunda-feira, o painel deve mostrar: a nota de cada setor na semana, quais setores caíram, reclamações abertas, atendimentos que passaram de 1 hora sem retorno e quem está atrasado. (a confirmar com o proprietário)" },
    { pergunta: "Cada colaborador deve ver as próprias notas? Pode haver ranking entre as pessoas? Quem mais deve ver os resultados?",
      base: "Cada colaborador vê as próprias notas e as do seu setor. O ranking entre pessoas fica só para gestores e para o proprietário, para evitar competição que atrapalhe o time. Resultados completos: proprietário, Ricardinho e gestores de cada módulo. (a confirmar)" } ] },
  { id: "recepcao", titulo: "Recepção", perguntas: q("Recepção").map((p, i) => ({ pergunta: p, base: [
    "O contato chega por balcão, telefone ou WhatsApp. A recepção identifica o assunto, anota o contato e encaminha ao responsável da área (Financeiro, Administrativo, Manutenção, Locação ou Vendas). Conta como concluído quando o responsável assume e o cliente sabe quem vai atendê-lo. Número fora do cadastro é anotado e enviado ao Ricardinho, sem virar lead de vendas.",
    "O próprio cliente avalia logo depois do atendimento (nota de 1 a 5 e um comentário). Muito bom: cliente encaminhado em poucos minutos para a pessoa certa, sem repetir a história. O que dá errado: encaminhar para a área errada, demorar a passar o recado, cliente sem retorno. (casos reais a confirmar)",
    `Meta sugerida: encaminhar em até 5 minutos e nota média de 4,5 ou mais (equivale a 90 no painel). ${REGRA_NOTA_BAIXA} (a confirmar)`][i] })) },
  { id: "financeiro", titulo: "Financeiro", perguntas: q("Financeiro").map((p, i) => ({ pergunta: p, base: [
    "Entrega: segunda via de boleto, informe de rendimentos, reajuste, repasse ao proprietário, cobrança e comissão. Cada pedido gera protocolo; conta como concluído quando o documento ou o valor foi entregue e o cliente confirmou. Cobrança automática em régua (sugestão D+1, D+5, D+10), parando se o cliente pagar, negociar ou for escalado.",
    "Quem avalia: inquilino e proprietário, logo após o pedido ser resolvido; corretor e comprador quando envolver comissão ou entrada. Muito bom: resposta rápida, valor correto na primeira vez, tom respeitoso. Problemas: repasse atrasado, boleto errado, cobrança fora do tom. O tom é mais formal em cobrança e reclamação (decisão já definida).",
    `Meta sugerida: primeira resposta em até 1 hora no horário comercial; repasse e boletos sem atraso; nota média 80 ou mais. ${REGRA_NOTA_BAIXA} (prazos a confirmar com o Financeiro)`][i] })) },
  { id: "rp", titulo: "Relações Públicas", perguntas: q("Relações Públicas").map((p, i) => ({ pergunta: p, base: [
    "Cuida de reclamações, pós-venda, relacionamento e contatos que pedem atendente. Fluxo: contato chega pela IA ou pelo Inbox, abre protocolo, é encaminhado ao responsável da área, que tem 1 hora para responder; Relações Públicas acompanha até o cliente confirmar que foi resolvido. Não é do setor: cobrança e emissão de documentos (Financeiro).",
    "O cliente avalia ao fechar o protocolo. Muito bom: resposta rápida, problema resolvido sem reabrir. Hoje dá errado quando o protocolo fica parado e ninguém cobra o responsável: por isso o Ricardinho é avisado repetidamente até haver retorno.",
    `Meta sugerida: 100% dos protocolos com primeiro retorno em 1 hora; resolução em até 2 dias úteis (a confirmar); menos de 5% reabertos. ${REGRA_NOTA_BAIXA}`][i] })) },
  { id: "destrato", titulo: "Destrato", perguntas: q("Destrato").map((p, i) => ({ pergunta: p, base: [
    "Etapas: cliente pede o destrato; o setor ouve o motivo e tenta reverter (ajuste de prazo, condição ou troca de imóvel); se mantido, faz a análise do contrato, apresenta valores e prazos, formaliza e devolve o que for devido. Concluído quando o documento foi assinado e o acerto feito. Cada pedido avisa o Ricardinho na hora.",
    "Ouvir o cliente em dois momentos: no pedido (motivo e se aceitaria reverter) e depois de concluído (como foi o processo). Os motivos mais comuns ainda precisam ser levantados com os pedidos reais (a confirmar). Dá errado: demora no acerto e falta de clareza sobre valores.",
    `Meta sugerida: registrar o motivo em 100% dos pedidos; retorno ao cliente em 1 hora; acompanhar a taxa de reversão e o prazo até o acerto. ${REGRA_NOTA_BAIXA} Destrato é sensível: reclamação sempre vai ao proprietário. (a confirmar)`][i] })) },
  { id: "captacao", titulo: "Captação", perguntas: q("Captação").map((p, i) => ({ pergunta: p, base: [
    "Etapas: contato do proprietário, visita e avaliação do imóvel, coleta de documentos, vistoria e fotos, cadastro e anúncio no ar. Concluído quando o imóvel está anunciado e o proprietário foi avisado. Quem quer vender ou anunciar o próprio imóvel e escreve para a IA é encaminhado a este setor.",
    "O proprietário avalia quando o anúncio vai ao ar e de novo cerca de 30 dias depois (retorno e comunicação). Muito bom: avaliação realista, anúncio rápido, atualização sem precisar cobrar. Dá errado: demora entre a visita e o anúncio, fotos fracas e falta de notícias do imóvel.",
    `Meta sugerida: anúncio no ar em até 7 dias após a documentação (a confirmar); primeiro retorno ao proprietário em 1 hora; nota média 80 ou mais. ${REGRA_NOTA_BAIXA}`][i] })) },
  { id: "vendas", titulo: "Vendas", perguntas: q("Vendas").map((p, i) => ({ pergunta: p, base: [
    "Etapas: lead chega (anúncio, site, WhatsApp), primeiro contato, qualificação, visita, proposta, negociação, contrato e pós-venda. Concluído quando o contrato foi assinado e a documentação entregue. O proprietário definiu como meta responder rápido: o primeiro contato é o momento mais sensível.",
    "O comprador avalia logo após o contrato e de novo no pós-venda; o proprietário quando for o vendedor. Além da nota do corretor, medir: tempo da primeira resposta, retornos combinados cumpridos, documentação sem retrabalho. Dá errado: lead sem resposta e proposta sem retorno.",
    `Meta sugerida: primeira resposta ao lead em poucos minutos (a confirmar o número); nenhum lead sem retorno por mais de 1 dia; nota média 80 ou mais. ${REGRA_NOTA_BAIXA}`][i] })) },
  { id: "locacao", titulo: "Locação", perguntas: q("Locação").map((p, i) => ({ pergunta: p, base: [
    "Etapas: interesse, visita, cadastro e análise do inquilino, contrato, vistoria de entrada, entrega das chaves; depois, atendimento durante o contrato (manutenção abre chamado e o responsável confirma prazo), renovação e vistoria de saída. Concluído em cada etapa quando o inquilino e o proprietário confirmam.",
    "Inquilino e proprietário avaliam em quatro momentos: na entrada das chaves, após um chamado de manutenção, na renovação e na saída. Dá errado: análise demorada, vistoria sem retorno, manutenção sem prazo confirmado e boleto/reajuste sem explicação.",
    `Meta sugerida: análise em até 2 dias úteis (a confirmar); chamado de manutenção com prazo confirmado pelo responsável em até 1 hora; nota média 80 ou mais. ${REGRA_NOTA_BAIXA}`][i] })) },
  { id: "fechamento", titulo: "Fechamento", perguntas: [
    { pergunta: "Você vai nos mandar o fluxograma da empresa? Quando?", base: "Pendente: o proprietário ainda precisa enviar o fluxograma. Com ele, cada etapa vira um momento de avaliação. (a confirmar a data)" },
    { pergunta: "Algum setor ou pessoa que você quer medir primeiro, ou algo que não perguntamos e é importante?", base: "Sugestão: começar por Relações Públicas, Financeiro e Destrato (maior risco de perder o cliente) e por quem recebe leads (Vendas), já que a meta definida é responder rápido. Ainda não perguntado: horário comercial exato, usado para contar o prazo de 1 hora. (a confirmar)" } ] },
]

/** Texto no mesmo formato do botão "Copiar respostas" do formulário. */
export function montarTexto(secoes: { titulo: string; respostas: { pergunta: string; resposta: string }[] }[], quem: string, quando: string): string {
  const l = [`QUESTIONÁRIO DE QUALIDADE POR SETOR - Colucci Imóveis`, `Respondido por: ${quem} em ${quando}`]
  for (const s of secoes) {
    l.push("", `=== ${s.titulo.toUpperCase()} ===`)
    s.respostas.forEach((r, i) => l.push("", `${i + 1}. ${r.pergunta}`, r.resposta.trim() || "(sem resposta)"))
  }
  return l.join("\n")
}
