import "server-only"
import { db } from "@/lib/ai/inbox-common"
import { criarChamadaIa, resolverCredencialClaude } from "@/lib/assistente/ia-claude"
import type { ChamadaIa } from "@/lib/assistente/ia"
import { detectarAlertas, resumirSetores, type AvaliacaoLinha } from "./alertas"
import { analisarComIa } from "./analise-ia"
import { avaliarPorRegras, combinar, type Msg } from "./regras"
import { META_NOTA_PADRAO, setorDoAtendimento } from "./setores"

export const MAX_POR_EXECUCAO = 40
export const PARADO_HA_HORAS = 2
const sdb = () => db() as any

export type Config = { ativo: boolean; metaNota: number; metasSetor: Record<string, number>; usarIa: boolean }

export async function lerConfig(): Promise<Config> {
  const { data } = await sdb().from("qualidade_config").select("*").eq("id", "main").maybeSingle()
  return { ativo: data?.ativo === true, metaNota: Number(data?.meta_nota ?? META_NOTA_PADRAO), metasSetor: (data?.metas_setor ?? {}) as Record<string, number>, usarIa: data?.usar_ia !== false }
}

export async function salvarConfig(p: Partial<Config>): Promise<Config> {
  const linha: Record<string, unknown> = { id: "main", atualizado_em: new Date().toISOString() }
  if (p.ativo !== undefined) linha.ativo = p.ativo
  if (p.metaNota !== undefined) linha.meta_nota = p.metaNota
  if (p.metasSetor !== undefined) linha.metas_setor = p.metasSetor
  if (p.usarIa !== undefined) linha.usar_ia = p.usarIa
  const { error } = await sdb().from("qualidade_config").upsert(linha, { onConflict: "id" })
  if (error) throw error
  return lerConfig()
}

export type ResultadoExecucao = { avaliados: number; comIa: number; alertasNovos: number; ignorado?: string }

/** Avalia atendimentos parados há 2 h+ ainda sem avaliação (até 40 por vez) e atualiza os alertas. */
export async function executarAvaliacao(agora = new Date(), iaInjetada?: ChamadaIa | null): Promise<ResultadoExecucao> {
  const cfg = await lerConfig()
  if (!cfg.ativo) return { avaliados: 0, comIa: 0, alertasNovos: 0, ignorado: "motor desligado" }

  let ia: ChamadaIa | null = iaInjetada ?? null
  if (iaInjetada === undefined && cfg.usarIa) {
    const cred = await resolverCredencialClaude().catch(() => null)
    ia = cred ? criarChamadaIa(cred) : null
  }

  const corte = new Date(agora.getTime() - PARADO_HA_HORAS * 3600_000).toISOString()
  const desde = new Date(agora.getTime() - 14 * 86400_000).toISOString()
  const { data: convs } = await sdb().from("assistente_conversas").select("id,status,departamento,intencao_atual").lt("ultima_msg_em", corte).gte("ultima_msg_em", desde).order("ultima_msg_em", { ascending: false }).limit(300)
  const ids: string[] = (convs ?? []).map((c: any) => c.id)
  let pendentes: any[] = convs ?? []
  if (ids.length) {
    const { data: feitos } = await sdb().from("qualidade_avaliacoes").select("conversa_id").in("conversa_id", ids)
    const ja = new Set((feitos ?? []).map((f: any) => f.conversa_id))
    pendentes = pendentes.filter((c) => !ja.has(c.id))
  }
  pendentes = pendentes.slice(0, MAX_POR_EXECUCAO)

  let comIa = 0
  let avaliados = 0
  for (const c of pendentes) {
    const { data: ms } = await sdb().from("assistente_mensagens").select("papel,conteudo,criado_em").eq("conversa_id", c.id).order("criado_em", { ascending: true }).limit(60)
    const msgs: Msg[] = (ms ?? []).map((m: any) => ({ papel: m.papel, conteudo: m.conteudo, criadoEm: m.criado_em }))
    if (!msgs.some((m) => m.papel === "cliente")) continue
    const setor = setorDoAtendimento({ departamento: c.departamento, intencao: c.intencao_atual, textoCliente: msgs.filter((m) => m.papel === "cliente").map((m) => m.conteudo).join(" ") })
    const regra = avaliarPorRegras(msgs, c.status, agora)
    const leitura = ia ? await analisarComIa(setor, msgs, ia) : null
    if (leitura) comIa++
    const av = combinar(regra, leitura)
    const { error } = await sdb().from("qualidade_avaliacoes").upsert({ conversa_id: c.id, setor, nota: av.nota, sentimento: av.sentimento, reclamacao: av.reclamacao, risco: av.risco, resumo: av.resumo, problemas: av.problemas, origem: av.origem, tokens: av.tokens, avaliado_em: agora.toISOString() }, { onConflict: "conversa_id" })
    if (!error) avaliados++
  }

  const alertasNovos = await atualizarAlertas(agora, cfg)
  return { avaliados, comIa, alertasNovos }
}

async function linhasRecentes(agora: Date): Promise<AvaliacaoLinha[]> {
  const desde = new Date(agora.getTime() - 7 * 86400_000).toISOString()
  const { data } = await sdb().from("qualidade_avaliacoes").select("setor,nota,reclamacao,risco,avaliado_em").gte("avaliado_em", desde).limit(5000)
  return (data ?? []) as AvaliacaoLinha[]
}

export async function atualizarAlertas(agora: Date, cfg: Config): Promise<number> {
  const novos = detectarAlertas(await linhasRecentes(agora), agora, cfg.metaNota, cfg.metasSetor)
  let criados = 0
  for (const a of novos) {
    // índice único parcial (setor+tipo abertos) impede repetir; erro de duplicidade é o caminho normal
    const { error } = await sdb().from("qualidade_alertas").insert({ setor: a.setor, tipo: a.tipo, severidade: a.severidade, mensagem: a.mensagem, dados: a.dados })
    if (!error) criados++
  }
  return criados
}

export async function painel(agora = new Date()) {
  const cfg = await lerConfig()
  const [linhas, alertas, recentes] = await Promise.all([
    linhasRecentes(agora),
    sdb().from("qualidade_alertas").select("*").is("resolvido_em", null).order("criado_em", { ascending: false }).limit(50),
    sdb().from("qualidade_avaliacoes").select("id,conversa_id,setor,nota,sentimento,reclamacao,risco,resumo,problemas,origem,avaliado_em").order("avaliado_em", { ascending: false }).limit(30),
  ])
  return { config: cfg, setores: resumirSetores(linhas, agora, cfg.metaNota, cfg.metasSetor), alertas: alertas.data ?? [], recentes: recentes.data ?? [] }
}

export async function resolverAlerta(id: number): Promise<boolean> {
  const { error } = await sdb().from("qualidade_alertas").update({ resolvido_em: new Date().toISOString() }).eq("id", id).is("resolvido_em", null)
  return !error
}

/** Números reais do CRM (últimos 30 dias) que o agente usa para embasar o rascunho. Nada pessoal: só contagens. */
export async function contextoParaQuestionario(agora = new Date()): Promise<Record<string, string | number>> {
  const desde = new Date(agora.getTime() - 30 * 86400_000).toISOString()
  const { data } = await sdb().from("assistente_conversas").select("status,departamento,intencao_atual").gte("criado_em", desde).limit(5000)
  const conv: any[] = data ?? []
  const ctx: Record<string, string | number> = {
    "Atendimentos do Assistente Virtual (30 dias)": conv.length,
    "Transferidos para a equipe": conv.filter((c) => c.status === "transferida").length,
    "Resolvidos pela IA": conv.filter((c) => c.status === "resolvida_ia").length,
    "Decisão do dono": "responder rápido; resposta humana em até 1 hora, depois avisar o Ricardinho repetidamente; tom formal em cobrança e reclamação; atendimento 24 horas pela IA",
  }
  const porSetor: Record<string, number> = {}
  for (const c of conv) { const k = c.departamento || c.intencao_atual; if (k) porSetor[k] = (porSetor[k] ?? 0) + 1 }
  const top = Object.entries(porSetor).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(", ")
  if (top) ctx["Assuntos mais frequentes (30 dias)"] = top
  const { data: av } = await sdb().from("qualidade_avaliacoes").select("setor,reclamacao").gte("avaliado_em", desde).limit(5000)
  if (av?.length) ctx["Atendimentos avaliados / com reclamação"] = `${av.length} / ${av.filter((a: any) => a.reclamacao).length}`
  return ctx
}
