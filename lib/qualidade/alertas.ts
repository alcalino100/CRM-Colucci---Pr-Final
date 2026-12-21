import { JANELA_MEDIA_DIAS, META_NOTA_PADRAO, MIN_AVALIACOES_ALERTA, NOTA_RISCO, RECLAMACOES_24H_ALERTA, ROTULO_SETOR, SETORES, type Setor } from "./setores"

export type AvaliacaoLinha = { setor: string; nota: number; reclamacao: boolean; risco: boolean; avaliado_em: string }
export type NovoAlerta = { setor: Setor; tipo: "media_baixa" | "reclamacoes" | "risco_cliente"; severidade: "baixa" | "media" | "alta"; mensagem: string; dados: Record<string, unknown> }
export type ResumoSetor = { setor: Setor; rotulo: string; avaliacoes: number; media: number | null; meta: number; reclamacoes: number; riscos: number; abaixoDaMeta: boolean }

export const metaDoSetor = (setor: Setor, metaGeral: number, metas: Record<string, number> = {}) => {
  const m = Number(metas[setor])
  return Number.isFinite(m) && m >= 0 && m <= 100 ? m : metaGeral || META_NOTA_PADRAO
}

/** Resumo por setor na janela de 7 dias (média, reclamações, riscos). */
export function resumirSetores(linhas: AvaliacaoLinha[], agora: Date, metaGeral = META_NOTA_PADRAO, metas: Record<string, number> = {}): ResumoSetor[] {
  const desde = agora.getTime() - JANELA_MEDIA_DIAS * 86400_000
  return SETORES.map((setor) => {
    const l = linhas.filter((x) => x.setor === setor && new Date(x.avaliado_em).getTime() >= desde)
    const media = l.length ? Math.round(l.reduce((s, x) => s + x.nota, 0) / l.length) : null
    const meta = metaDoSetor(setor, metaGeral, metas)
    return { setor, rotulo: ROTULO_SETOR[setor], avaliacoes: l.length, media, meta, reclamacoes: l.filter((x) => x.reclamacao).length, riscos: l.filter((x) => x.risco).length, abaixoDaMeta: media !== null && l.length >= MIN_AVALIACOES_ALERTA && media < meta }
  })
}

/** Regras do plano de contenção: o que merece um alerta agora. */
export function detectarAlertas(linhas: AvaliacaoLinha[], agora: Date, metaGeral = META_NOTA_PADRAO, metas: Record<string, number> = {}): NovoAlerta[] {
  const out: NovoAlerta[] = []
  const desde24 = agora.getTime() - 86400_000
  for (const r of resumirSetores(linhas, agora, metaGeral, metas)) {
    if (r.abaixoDaMeta && r.media !== null) {
      out.push({ setor: r.setor, tipo: "media_baixa", severidade: r.media < r.meta - 15 ? "alta" : "media", mensagem: `${r.rotulo}: nota média ${r.media} nos últimos ${JANELA_MEDIA_DIAS} dias, abaixo da meta de ${r.meta}.`, dados: { media: r.media, meta: r.meta, avaliacoes: r.avaliacoes } })
    }
    const rec24 = linhas.filter((x) => x.setor === r.setor && x.reclamacao && new Date(x.avaliado_em).getTime() >= desde24).length
    if (rec24 >= RECLAMACOES_24H_ALERTA) {
      out.push({ setor: r.setor, tipo: "reclamacoes", severidade: "alta", mensagem: `${r.rotulo}: ${rec24} reclamações nas últimas 24 horas.`, dados: { reclamacoes24h: rec24 } })
    }
    const risco24 = linhas.filter((x) => x.setor === r.setor && x.risco && x.nota < NOTA_RISCO && new Date(x.avaliado_em).getTime() >= desde24).length
    if (risco24 > 0) {
      out.push({ setor: r.setor, tipo: "risco_cliente", severidade: "alta", mensagem: `${r.rotulo}: ${risco24} atendimento(s) com risco de perder o cliente nas últimas 24 horas.`, dados: { riscos24h: risco24 } })
    }
  }
  return out
}
