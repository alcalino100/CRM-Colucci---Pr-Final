// Tipos da Jornada do Cliente (linha do tempo de quem comprou).

export type TipoEtapaJornada = "entrada" | "reativacao" | "automacao" | "ia" | "followup" | "aguardando" | "humano" | "visita" | "negociacao" | "fechamento"

export interface QualificacaoIA {
  interesse?: string
  valor?: string
  regiao?: string
  tipo?: string
  pagamento?: string
  prazo?: string
  positivos?: string[]
  negativos?: string[]
  resumo?: string
}

export interface EtapaJornada {
  tipo: TipoEtapaJornada
  /** ISO. Para visita, é o momento da visita (não do agendamento). */
  quando: string
  titulo: string
  descricao: string
  /** Pares rótulo/valor mostrados como chips. */
  detalhes: { rotulo: string; valor: string }[]
  /** Tempo desde a etapa anterior, já formatado ("12 min", "3 dias"). Vazio na primeira. */
  desdeAnterior?: string
}

export interface JornadaCliente {
  leadId: string
  nome: string
  telefone: string
  corretorId: string | null
  corretorNome: string
  campanha: string | null
  origem: string
  imovelRef: string
  valor: number | null
  /** Null enquanto o lead não fechou. */
  fechadoEm: string | null
  fechado: boolean
  /** Etapa atual do lead, por extenso (ex.: "Aguardando Atendimento"). */
  situacao: string
  entradaEm: string
  diasCiclo: number
  /** Chegada → fechamento em milissegundos (tempo exato). */
  tempoTotalMs: number
  /** Chegada → primeiro atendimento (IA ou humano) em ms; null se não houver registro. */
  primeiroAtendimentoMs: number | null
  /** Respostas que a IA enviou ao cliente. */
  respostasIA: number
  /** Estimativa de tempo de equipe poupado pela IA, em minutos. */
  minutosEconomizados: number
  /** true quando havia outro cadastro do mesmo telefone e a jornada foi unificada. */
  unificouCadastros: boolean
  /** Entrou no fluxo da Patricia (automação → IA → follow-up → aguardando atendimento). */
  noFluxo: boolean
  passouPelaIA: boolean
  etapas: EtapaJornada[]
  resumo: string
}

// Linhas cruas lidas do banco (só o que a montagem usa).
export interface LeadRow {
  id: string
  nome: string
  telefone: string
  origem: string | null
  status: string
  observacoes: string | null
  corretor_id: string | null
  gestor_responsavel: string | null
  meta_campaign_id: string | null
  utm_campaign: string | null
  referencia_imovel: string | null
  ref_fechamento: string | null
  valor_proposta: number | null
  criado_em: string
  fechado_em: string | null
  negociando_em: string | null
  atualizado_em: string
  reativado_em: string | null
  reativacoes_count: number | null
}
export interface VisitaRow { lead_id: string; data: string; horario: string | null; referencias: string | null; corretor_id: string | null }
export interface EventoRow { lead_id: string; tipo: string; status_anterior: string | null; status_novo: string | null; responsavel_id: string | null; ocorrido_em: string }
export interface LogRow { lead_id: string | null; event_type: string; event_title: string; created_at: string }
