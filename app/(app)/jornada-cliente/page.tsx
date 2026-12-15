"use client"

import { useEffect, useMemo, useState } from "react"
import { Banknote, Bot, Link2, Percent, Search, Target, Timer, Users, Zap } from "lucide-react"
import { RequireGestor } from "@/components/RequireGestor"
import { PageHeading } from "@/components/ui/page-heading"
import { Badge, Card, CardContent, Select, Skeleton } from "@/components/ui/primitives"
import { TimelineCliente } from "@/components/jornada/TimelineCliente"
import { brl } from "@/lib/labels"
import { cn } from "@/lib/utils"
import { contarFunil, ETAPAS_FUNIL, CHAVES_FUNIL, type ChaveFunil, type LeadFluxo, type LinhaFunil } from "@/lib/jornada/funil"
import { diasEntre, fmtData, fmtMinutos, fmtTempo, MINUTOS_POR_RESPOSTA_IA } from "@/lib/jornada/montar"
import type { JornadaCliente } from "@/lib/jornada/tipos"

type Resposta = { ok: boolean; leads?: LeadFluxo[]; respostasIA?: number; historicoDisponivel?: boolean; erro?: string; error?: string }

const COR_ETAPA: Record<ChaveFunil, string> = {
  automacao: "bg-blue-500", ia: "bg-teal-500", followup: "bg-orange-500", aguardando: "bg-rose-500",
  visita: "bg-indigo-500", negociacao: "bg-cyan-600", fechado: "bg-emerald-600",
}
const LIMITE_LISTA = 150

export default function FunilPatriciaPage() {
  return (
    <RequireGestor>
      <Conteudo />
    </RequireGestor>
  )
}

function Conteudo() {
  const [leads, setLeads] = useState<LeadFluxo[] | null>(null)
  const [respostasIA, setRespostasIA] = useState(0)
  const [semHistorico, setSemHistorico] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState("")
  const [corretor, setCorretor] = useState("todos")
  const [origem, setOrigem] = useState("todas")
  const [periodo, setPeriodo] = useState("todos")
  const [situacao, setSituacao] = useState("todas")
  const [etapa, setEtapa] = useState<ChaveFunil | null>(null)
  const [selId, setSelId] = useState<string | null>(null)
  const [detalhe, setDetalhe] = useState<JornadaCliente | null>(null)
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false)
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetch("/api/jornada")
      .then(async (res) => ({ r: (await res.json().catch(() => ({ ok: false }))) as Resposta, status: res.status }))
      .then(({ r, status }) => {
        if (!vivo) return
        if (!r.ok) return setErro(`${r.erro ?? r.error ?? "Erro ao carregar o funil."} (código ${status})`)
        setLeads(r.leads ?? [])
        setRespostasIA(r.respostasIA ?? 0)
        setSemHistorico(r.historicoDisponivel === false)
      })
      .catch(() => vivo && setErro("Erro de conexão ao carregar o funil."))
    return () => { vivo = false }
  }, [])

  const corretores = useMemo(() => Array.from(new Set((leads ?? []).map((l) => l.corretorNome))).sort(), [leads])
  const origens = useMemo(() => Array.from(new Set((leads ?? []).map((l) => l.origem))).sort(), [leads])

  // Filtros que valem para o funil E para a lista (a etapa clicada só filtra a lista).
  const base = useMemo(() => {
    const q = busca.trim().toLowerCase()
    const agora = new Date().toISOString()
    return (leads ?? []).filter((l) => {
      if (corretor !== "todos" && l.corretorNome !== corretor) return false
      if (origem !== "todas" && l.origem !== origem) return false
      if (situacao !== "todas" && l.situacao !== situacao) return false
      if (periodo !== "todos" && diasEntre(l.entradaFluxoEm, agora) > Number(periodo)) return false
      return !q || `${l.nome} ${l.telefone} ${l.imovelRef}`.toLowerCase().includes(q)
    })
  }, [leads, busca, corretor, origem, situacao, periodo])

  const funil = useMemo(() => contarFunil(base), [base])
  const lista = useMemo(() => (etapa ? base.filter((l) => l.alcancou[etapa]) : base), [base, etapa])

  const kpis = useMemo(() => {
    const n = base.length
    const fechados = base.filter((l) => l.situacao === "fechado")
    const ciclo = fechados.map((l) => new Date(l.datas.fechado!).getTime() - new Date(l.entradaFluxoEm).getTime()).filter((t) => t >= 0)
    return {
      n,
      fechados: fechados.length,
      conv: n ? Math.round((fechados.length / n) * 1000) / 10 : 0,
      valor: fechados.reduce((s, l) => s + (l.valor ?? 0), 0),
      cicloMs: ciclo.length ? ciclo.reduce((s, t) => s + t, 0) / ciclo.length : null,
      visitas: base.filter((l) => l.alcancou.visita).length,
    }
  }, [base])

  const sel = lista.find((l) => l.leadId === selId) ?? lista[0] ?? null
  const selLeadId = sel?.leadId ?? null

  useEffect(() => {
    if (!selLeadId) { setDetalhe(null); return }
    let vivo = true
    setCarregandoDetalhe(true)
    setErroDetalhe(null)
    fetch(`/api/jornada?lead=${encodeURIComponent(selLeadId)}`)
      .then(async (res) => ({ r: await res.json().catch(() => ({ ok: false })), status: res.status }))
      .then(({ r, status }) => {
        if (!vivo) return
        if (!r.ok) { setDetalhe(null); return setErroDetalhe(`${r.erro ?? r.error ?? "Erro ao carregar a jornada."} (código ${status})`) }
        setDetalhe(r.jornada as JornadaCliente)
      })
      .catch(() => vivo && setErroDetalhe("Erro de conexão."))
      .finally(() => vivo && setCarregandoDetalhe(false))
    return () => { vivo = false }
  }, [selLeadId])

  if (erro) return <p className="py-16 text-center text-muted-foreground">{erro}</p>
  if (!leads) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-72 w-full" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeading
        title="Funil da Patricia"
        subtitle="Todos os leads que entraram na automação e o caminho até o fechamento: IA, follow-up, aguardando atendimento, visita e negociação."
      />

      {semHistorico && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          O histórico de etapas ainda não está ativo (migration 034 pendente). O funil usa só os dados já existentes e pode estar incompleto.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <Kpi icon={Users} label="Entraram no fluxo" value={String(kpis.n)} />
        <Kpi icon={Target} label="Chegaram à visita" value={String(kpis.visitas)} sub={kpis.n ? `${Math.round((kpis.visitas / kpis.n) * 100)}% do fluxo` : undefined} />
        <Kpi icon={Percent} label="Fecharam" value={String(kpis.fechados)} sub={`${kpis.conv.toLocaleString("pt-BR")}% de conversão`} accent />
        <Kpi icon={Banknote} label="Valor fechado" value={brl(kpis.valor)} accent />
        <Kpi icon={Timer} label="Entrada → fechamento" value={kpis.cicloMs != null ? fmtTempo(kpis.cicloMs) : "—"} sub="média de quem fechou" />
        <Kpi icon={Zap} label="Tempo economizado (IA)" value={fmtMinutos(respostasIA * MINUTOS_POR_RESPOSTA_IA)} sub={`${respostasIA} respostas × ${MINUTOS_POR_RESPOSTA_IA} min · estimativa`} />
        <Kpi icon={Bot} label="Passaram pela IA" value={String(funil[1]?.total ?? 0)} sub={kpis.n ? `${funil[1]?.pctDoInicio ?? 0}% do fluxo` : undefined} />
      </div>

      <Filtros
        busca={busca} setBusca={setBusca} corretor={corretor} setCorretor={setCorretor} corretores={corretores}
        origem={origem} setOrigem={setOrigem} origens={origens} periodo={periodo} setPeriodo={setPeriodo}
        situacao={situacao} setSituacao={setSituacao}
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">Funil</h2>
            <p className="text-xs text-muted-foreground">Clique em uma etapa para ver só os leads que chegaram até ela.</p>
          </div>
          {funil.map((f) => (
            <LinhaDoFunil key={f.chave} f={f} ativa={etapa === f.chave} onClick={() => setEtapa(etapa === f.chave ? null : f.chave)} total={funil[0]?.total || 1} />
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
            {lista.length} {lista.length === 1 ? "lead" : "leads"}{etapa ? ` · chegaram a “${ETAPAS_FUNIL.find((e) => e.chave === etapa)?.rotulo}”` : ""}
            {lista.length > LIMITE_LISTA && ` · mostrando os ${LIMITE_LISTA} mais recentes`}
          </div>
          <div className="max-h-[640px] overflow-auto">
            {lista.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">Nenhum lead encontrado com esses filtros.</p>
            ) : lista.slice(0, LIMITE_LISTA).map((l) => (
              <button key={l.leadId} onClick={() => setSelId(l.leadId)}
                className={cn("flex w-full flex-col gap-1.5 border-b border-border px-4 py-3 text-left transition hover:bg-muted/50", sel?.leadId === l.leadId && "bg-primary/5 shadow-[inset_3px_0_0_var(--color-primary)]")}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{l.nome}</span>
                  <SituacaoBadge l={l} />
                </span>
                <span className="truncate text-xs text-muted-foreground">{l.corretorNome} · {l.origem} · entrou em {fmtData(l.entradaFluxoEm)}</span>
                <span className="flex gap-1" aria-label="Etapas alcançadas">
                  {CHAVES_FUNIL.map((c) => <span key={c} title={ETAPAS_FUNIL.find((e) => e.chave === c)?.rotulo} className={cn("h-1.5 flex-1 rounded-full", l.alcancou[c] ? COR_ETAPA[c] : "bg-muted")} />)}
                </span>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-4 p-5">
            {!sel ? (
              <p className="py-16 text-center text-sm text-muted-foreground">Selecione um lead para ver a jornada.</p>
            ) : carregandoDetalhe && !detalhe ? (
              <Skeleton className="h-96 w-full" />
            ) : erroDetalhe ? (
              <p className="py-16 text-center text-sm text-muted-foreground">{erroDetalhe}</p>
            ) : detalhe ? (
              <Detalhe j={detalhe} />
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function SituacaoBadge({ l }: { l: LeadFluxo }) {
  const rotulo = ETAPAS_FUNIL.find((e) => e.chave === l.etapaAtual)?.rotulo ?? ""
  if (l.situacao === "fechado") return <Badge variant="green">Fechado</Badge>
  if (l.situacao === "perdido") return <Badge variant="red">Perdido</Badge>
  return <Badge variant="blue">{rotulo}</Badge>
}

function LinhaDoFunil({ f, ativa, onClick, total }: { f: LinhaFunil; ativa: boolean; onClick: () => void; total: number }) {
  return (
    <button onClick={onClick} className={cn("grid w-full grid-cols-1 items-center gap-1 rounded-lg px-2 py-1.5 text-left transition hover:bg-muted/50 sm:grid-cols-[190px_1fr_190px] sm:gap-3", ativa && "bg-primary/5 ring-1 ring-primary/30")}>
      <span className="text-sm font-medium">{f.rotulo}</span>
      <span className="h-7 overflow-hidden rounded-md bg-muted">
        <span className={cn("flex h-full items-center justify-end rounded-md px-2 text-xs font-semibold text-white transition-all", COR_ETAPA[f.chave])} style={{ width: `${Math.max(f.total ? (f.total / total) * 100 : 0, f.total ? 6 : 0)}%` }}>
          {f.total}
        </span>
      </span>
      <span className="text-xs text-muted-foreground">
        <b className="text-foreground">{f.pctDoInicio}%</b> do fluxo
        {f.chave !== "automacao" && <> · {f.pctDaAnterior}% da anterior</>}
        {f.mediaMs != null && f.chave !== "automacao" && <> · ≈ {fmtTempo(f.mediaMs)}</>}
      </span>
    </button>
  )
}

function Detalhe({ j }: { j: JornadaCliente }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">{j.nome}</h2>
          <p className="text-sm text-muted-foreground">{j.telefone} · {j.origem}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="slate">Corretor: {j.corretorNome}</Badge>
          {j.fechado ? <Badge variant="green">{brl(j.valor ?? undefined)}</Badge> : <Badge variant="blue">{j.situacao}</Badge>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Mini label="Chegada" valor={fmtData(j.entradaEm)} />
        <Mini label="1º atendimento" valor={j.primeiroAtendimentoMs != null ? `após ${fmtTempo(j.primeiroAtendimentoMs)}` : "sem registro"} />
        <Mini label={j.fechado ? "Até fechar" : "No CRM há"} valor={fmtTempo(j.tempoTotalMs)} />
        <Mini label="Respostas da IA" valor={j.respostasIA ? `${j.respostasIA} · ≈ ${fmtMinutos(j.minutosEconomizados)} poupados` : "—"} />
      </div>
      {j.unificouCadastros && (
        <p className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Link2 className="mt-0.5 size-3.5 shrink-0" />
          Este cliente tinha mais de um cadastro com o mesmo telefone. A jornada foi unificada a partir do cadastro mais antigo.
        </p>
      )}
      <p className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-sm leading-relaxed">{j.resumo}</p>
      <TimelineCliente etapas={j.etapas} />
    </>
  )
}

function Filtros(p: {
  busca: string; setBusca: (v: string) => void; corretor: string; setCorretor: (v: string) => void; corretores: string[]
  origem: string; setOrigem: (v: string) => void; origens: string[]; periodo: string; setPeriodo: (v: string) => void
  situacao: string; setSituacao: (v: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={p.busca} onChange={(e) => p.setBusca(e.target.value)} placeholder="Buscar lead, telefone ou ref..."
          className="w-72 rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary" />
      </div>
      <Select value={p.origem} onChange={(e) => p.setOrigem(e.target.value)} aria-label="Filtrar por origem" className="w-44">
        <option value="todas">Todas as origens</option>
        {p.origens.map((o) => <option key={o}>{o}</option>)}
      </Select>
      <Select value={p.corretor} onChange={(e) => p.setCorretor(e.target.value)} aria-label="Filtrar por corretor" className="w-48">
        <option value="todos">Todos os corretores</option>
        {p.corretores.map((c) => <option key={c}>{c}</option>)}
      </Select>
      <Select value={p.situacao} onChange={(e) => p.setSituacao(e.target.value)} aria-label="Situação" className="w-44">
        <option value="todas">Todas as situações</option>
        <option value="andamento">Em andamento</option>
        <option value="fechado">Fechados</option>
        <option value="perdido">Perdidos</option>
      </Select>
      <Select value={p.periodo} onChange={(e) => p.setPeriodo(e.target.value)} aria-label="Entrada no fluxo" className="w-52">
        <option value="todos">Entrou em qualquer época</option>
        <option value="7">Entrou nos últimos 7 dias</option>
        <option value="30">Entrou nos últimos 30 dias</option>
        <option value="90">Entrou nos últimos 90 dias</option>
      </Select>
    </div>
  )
}

function Kpi({ icon: Icon, label, value, sub, accent }: { icon: typeof Users; label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4 pt-5">
        <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl ring-1", accent ? "bg-accent/10 text-accent ring-accent/25" : "bg-primary/10 text-primary ring-primary/25")}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <p className="truncate font-display text-lg font-bold tabular-nums">{value}</p>
          {sub && <p className="text-[11px] leading-tight text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

function Mini({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-xl border border-border bg-muted/40 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold leading-snug">{valor}</p>
    </div>
  )
}
