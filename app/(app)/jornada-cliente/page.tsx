"use client"

import { useEffect, useMemo, useState } from "react"
import { Banknote, Timer, Bot, Users, Zap, Link2, Search } from "lucide-react"
import { RequireGestor } from "@/components/RequireGestor"
import { PageHeading } from "@/components/ui/page-heading"
import { Card, CardContent, Badge, Select, Skeleton } from "@/components/ui/primitives"
import { TimelineCliente } from "@/components/jornada/TimelineCliente"
import { brl } from "@/lib/labels"
import { cn } from "@/lib/utils"
import { fmtData, diasEntre, fmtTempo, fmtMinutos, MINUTOS_POR_RESPOSTA_IA } from "@/lib/jornada/montar"
import type { JornadaCliente } from "@/lib/jornada/tipos"

type Resposta = { ok: boolean; jornadas?: JornadaCliente[]; totalNoFluxo?: number; eventosDisponiveis?: boolean; erro?: string; error?: string }

export default function JornadaClientePage() {
  return (
    <RequireGestor>
      <Conteudo />
    </RequireGestor>
  )
}

function Conteudo() {
  const [dados, setDados] = useState<JornadaCliente[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [semEventos, setSemEventos] = useState(false)
  const [busca, setBusca] = useState("")
  const [corretor, setCorretor] = useState("todos")
  const [origem, setOrigem] = useState("todas")
  const [soFluxo, setSoFluxo] = useState(true)
  const [periodo, setPeriodo] = useState("todos")
  const [selId, setSelId] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    fetch("/api/jornada")
      .then(async (res) => {
        const r = (await res.json().catch(() => ({ ok: false }))) as Resposta
        return { r, status: res.status }
      })
      .then(({ r, status }) => {
        if (!vivo) return
        if (!r.ok) return setErro(`${r.erro ?? r.error ?? "Erro ao carregar a jornada."} (código ${status})`)
        setDados(r.jornadas ?? [])
        setSemEventos(r.eventosDisponiveis === false)
      })
      .catch(() => vivo && setErro("Erro de conexão ao carregar a jornada."))
    return () => { vivo = false }
  }, [])

  const corretores = useMemo(() => Array.from(new Set((dados ?? []).map((j) => j.corretorNome))).sort(), [dados])

  const origens = useMemo(() => Array.from(new Set((dados ?? []).map((j) => j.origem))).sort(), [dados])

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase()
    const agora = new Date().toISOString()
    return (dados ?? []).filter((j) => {
      if (soFluxo && !j.noFluxo) return false
      if (corretor !== "todos" && j.corretorNome !== corretor) return false
      if (origem !== "todas" && j.origem !== origem) return false
      if (periodo !== "todos" && diasEntre(j.fechadoEm, agora) > Number(periodo)) return false
      return !q || `${j.nome} ${j.telefone} ${j.imovelRef} ${j.campanha ?? ""}`.toLowerCase().includes(q)
    })
  }, [dados, busca, corretor, origem, periodo, soFluxo])

  const totalFluxo = (dados ?? []).filter((j) => j.noFluxo).length
  const totalFora = (dados ?? []).length - totalFluxo

  const sel = lista.find((j) => j.leadId === selId) ?? lista[0] ?? null

  const kpis = useMemo(() => {
    const n = lista.length
    const total = lista.reduce((s, j) => s + (j.valor ?? 0), 0)
    const ciclo = n ? Math.round(lista.reduce((s, j) => s + j.diasCiclo, 0) / n) : 0
    const ia = lista.filter((j) => j.passouPelaIA).length
    const tempos = lista.map((j) => j.tempoTotalMs).sort((a, b) => a - b)
    const mediaMs = n ? tempos.reduce((s, t) => s + t, 0) / n : 0
    const rapido = tempos[0] ?? 0
    const economia = lista.reduce((s, j) => s + j.minutosEconomizados, 0)
    const resp = lista.reduce((s, j) => s + j.respostasIA, 0)
    return { n, total, ciclo, mediaMs, rapido, economia, resp, iaPct: n ? Math.round((ia / n) * 100) : 0, ia }
  }, [lista])

  if (erro) return <p className="py-16 text-center text-muted-foreground">{erro}</p>
  if (!dados) {
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeading title="Jornada do Cliente" subtitle="Clientes que compraram depois de passar pelo fluxo da Patricia: automação, atendimento da IA, follow-up, aguardando atendimento, visita, negociação e fechamento." />

      {semEventos && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          O histórico de etapas ainda não está ativo (migration 034 pendente). A jornada abaixo usa só os dados já existentes e pode estar incompleta.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi icon={Users} label="Clientes que compraram" value={String(kpis.n)} />
        <Kpi icon={Banknote} label="Valor vendido" value={brl(kpis.total)} accent />
        <Kpi icon={Timer} label="Da chegada ao fechamento" value={kpis.n ? fmtTempo(kpis.mediaMs) : "—"} sub={kpis.n ? `média · mais rápido ${fmtTempo(kpis.rapido)}` : undefined} />
        <Kpi icon={Zap} label="Tempo economizado com a IA" value={fmtMinutos(kpis.economia)} sub={`${kpis.resp} respostas × ${MINUTOS_POR_RESPOSTA_IA} min (estimativa)`} accent />
        <Kpi icon={Bot} label="Passaram pela IA" value={`${kpis.iaPct}%`} sub={`${kpis.ia} de ${kpis.n} clientes`} />
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
        <label className="flex cursor-pointer items-center gap-2 font-medium">
          <input type="checkbox" checked={soFluxo} onChange={(e) => setSoFluxo(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          Somente clientes do fluxo da Patricia
        </label>
        <span className="text-muted-foreground">
          {totalFluxo} {totalFluxo === 1 ? "cliente passou" : "clientes passaram"} pelo fluxo · {totalFora} fechamento{totalFora === 1 ? "" : "s"} fora do fluxo (cadastro direto/manual)
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente, telefone, ref ou campanha..."
            className="w-80 rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-primary" />
        </div>
        <Select value={origem} onChange={(e) => setOrigem(e.target.value)} aria-label="Filtrar por origem" className="w-48">
          <option value="todas">Todas as origens</option>
          {origens.map((o) => <option key={o}>{o}</option>)}
        </Select>
        <Select value={corretor} onChange={(e) => setCorretor(e.target.value)} aria-label="Filtrar por corretor" className="w-52">
          <option value="todos">Todos os corretores</option>
          {corretores.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <Select value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Período do fechamento" className="w-48">
          <option value="todos">Todo o período</option>
          <option value="30">Fechou nos últimos 30 dias</option>
          <option value="90">Fechou nos últimos 90 dias</option>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
        <Card className="overflow-hidden">
          <div className="max-h-[640px] overflow-auto">
            {lista.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">{soFluxo ? "Nenhum cliente do fluxo encontrado com esses filtros." : "Nenhum cliente encontrado."}</p>
            ) : lista.map((j) => (
              <button key={j.leadId} onClick={() => setSelId(j.leadId)}
                className={cn("flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left transition hover:bg-muted/50", sel?.leadId === j.leadId && "bg-primary/5 shadow-[inset_3px_0_0_var(--color-primary)]")}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{j.nome.charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{j.nome}</span>
                  <span className="block truncate text-xs text-muted-foreground">{j.corretorNome} · {j.imovelRef}</span>
                </span>
                <span className="text-right text-xs">
                  <span className="block font-semibold text-emerald-700">{brl(j.valor ?? undefined)}</span>
                  <span className="text-muted-foreground">{fmtData(j.fechadoEm)}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>

        {sel && (
          <Card>
            <CardContent className="flex flex-col gap-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-semibold">{sel.nome}</h2>
                  <p className="text-sm text-muted-foreground">{sel.telefone} · {sel.origem}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="slate">Corretor: {sel.corretorNome}</Badge>
                  <Badge variant="green">{brl(sel.valor ?? undefined)}</Badge>
                  <Badge variant="blue">{fmtTempo(sel.tempoTotalMs)} até fechar</Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Mini label="Chegada" valor={fmtData(sel.entradaEm)} />
                <Mini label="1º atendimento" valor={sel.primeiroAtendimentoMs != null ? `após ${fmtTempo(sel.primeiroAtendimentoMs)}` : "sem registro"} />
                <Mini label="Respostas da IA" valor={sel.respostasIA ? `${sel.respostasIA} · ≈ ${fmtMinutos(sel.minutosEconomizados)} poupados` : "—"} />
                <Mini label="Origem" valor={sel.origem} />
              </div>
              {sel.unificouCadastros && (
                <p className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                  <Link2 className="mt-0.5 size-3.5 shrink-0" />
                  Este cliente tinha mais de um cadastro com o mesmo telefone. A jornada foi unificada a partir do cadastro mais antigo.
                </p>
              )}
              <p className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-sm leading-relaxed">{sel.resumo}</p>
              <TimelineCliente etapas={sel.etapas} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

function Kpi({ icon: Icon, label, value, sub, accent }: { icon: typeof Users; label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-4 pt-5">
        <div className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl ring-1", accent ? "bg-accent/10 text-accent ring-accent/25" : "bg-primary/10 text-primary ring-primary/25")}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{label}</p>
          <p className="truncate font-display text-xl font-bold tabular-nums">{value}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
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
