"use client"

// components/meta-ads/attribution-audit.tsx
// Diagnóstico de Atribuição e Gestão de Leads Órfãos do Tráfego Pago
// Permite vincular leads retroativamente a campanhas e auditar perda de dados de rastreio.

import { useMemo, useState } from "react"
import { AlertCircle, CheckCircle2, Link2, RefreshCw, Search, ShieldAlert, Sparkles, Filter } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, Badge, Input, Select } from "@/components/ui/primitives"
import { useLeads } from "@/lib/leads-store"
import type { Lead } from "@/lib/mock-data"
import { cn } from "@/lib/utils"
import { contarPorCorretor, emParalelo, filtrarOrfaos, FILTROS_PADRAO, ehOrigemTrafego, sugerirCampanha, type FiltrosOrfaos } from "@/lib/meta/atribuicao"
import { STATUS_LABEL } from "@/lib/labels"

interface Props {
  leadsOrfaos: Lead[]
  campanhas: Array<{ id: string; name: string }>
}

export default function AttributionAudit({ leadsOrfaos, campanhas }: Props) {
  const { updateLead, userName } = useLeads()
  const [filtros, setFiltros] = useState<FiltrosOrfaos>(FILTROS_PADRAO)
  const [campanhaSelecionada, setCampanhaSelecionada] = useState<Record<string, string>>({})
  const [salvandoId, setSalvandoId] = useState<string | null>(null)
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null)
  const [erroMsg, setErroMsg] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [campanhaEmMassa, setCampanhaEmMassa] = useState("")
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null)

  const trafego = useMemo(() => leadsOrfaos.filter(ehOrigemTrafego), [leadsOrfaos])
  const ocultos = leadsOrfaos.length - trafego.length
  const filtrados = useMemo(() => filtrarOrfaos(leadsOrfaos, filtros), [leadsOrfaos, filtros])
  const porCorretor = useMemo(() => contarPorCorretor(filtrarOrfaos(leadsOrfaos, { ...filtros, corretorId: "todos" }), userName), [leadsOrfaos, filtros, userName])
  const statusPresentes = useMemo(() => Array.from(new Set(leadsOrfaos.map((l) => l.status))), [leadsOrfaos])
  const sugestoes = useMemo(() => new Map(filtrados.map((l) => [l.id, sugerirCampanha(l, campanhas)] as const)), [filtrados, campanhas])
  const comSugestao = filtrados.filter((l) => sugestoes.get(l.id))
  const marcadosVisiveis = filtrados.filter((l) => marcados.has(l.id))
  const todosMarcados = filtrados.length > 0 && marcadosVisiveis.length === filtrados.length
  const ocupado = progresso !== null

  const set = (p: Partial<FiltrosOrfaos>) => { setFiltros((f) => ({ ...f, ...p })); setMarcados(new Set()) }
  const alternar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const marcarTodos = () => setMarcados(todosMarcados ? new Set() : new Set(filtrados.map((l) => l.id)))
  const nomeCamp = (id: string) => campanhas.find((c) => c.id === id)?.name || id

  async function atribuirUm(leadId: string, cid: string): Promise<boolean> {
    const res = await updateLead(leadId, { metaCampaignId: cid, origem: "Tráfego Pago" })
    return !!res.ok
  }

  async function handleAtribuir(leadId: string) {
    const cid = campanhaSelecionada[leadId]
    if (!cid) return
    setSalvandoId(leadId); setSucessoMsg(null); setErroMsg(null)
    try {
      if (await atribuirUm(leadId, cid)) {
        setSucessoMsg(`Lead atribuído à campanha "${nomeCamp(cid)}".`)
        setTimeout(() => setSucessoMsg(null), 4000)
      } else setErroMsg("Não foi possível vincular o lead.")
    } finally { setSalvandoId(null) }
  }

  /** Vincula vários leads de uma vez (4 em paralelo). `pares` = [leadId, campanhaId]. */
  async function atribuirEmMassa(pares: [string, string][], rotulo: string) {
    if (!pares.length || ocupado) return
    if (!window.confirm(`${rotulo}\n\nIsso altera ${pares.length} lead(s). Deseja continuar?`)) return
    setSucessoMsg(null); setErroMsg(null); setProgresso({ feitos: 0, total: pares.length })
    const r = await emParalelo(pares, 4, ([id, cid]) => atribuirUm(id, cid), (feitos) => setProgresso({ feitos, total: pares.length }))
    setProgresso(null); setMarcados(new Set())
    if (r.falhas === 0) setSucessoMsg(`${r.ok} lead(s) vinculado(s) com sucesso.`)
    else setErroMsg(`${r.ok} vinculado(s); ${r.falhas} falharam (tente novamente nos que sobraram).`)
  }

  const vincularMarcados = () => campanhaEmMassa && atribuirEmMassa(marcadosVisiveis.map((l) => [l.id, campanhaEmMassa]), `Vincular os ${marcadosVisiveis.length} selecionados à campanha "${nomeCamp(campanhaEmMassa)}".`)
  const vincularTodosFiltrados = () => campanhaEmMassa && atribuirEmMassa(filtrados.map((l) => [l.id, campanhaEmMassa]), `Vincular TODOS os ${filtrados.length} leads filtrados à campanha "${nomeCamp(campanhaEmMassa)}".`)
  const aplicarSugestoes = () => atribuirEmMassa(comSugestao.map((l) => [l.id, sugestoes.get(l.id)!.campanhaId] as [string, string]), `Aplicar as ${comSugestao.length} sugestões automáticas (pela UTM ou pela referência do imóvel no nome da campanha).`)

  return (
    <div className="flex flex-col gap-6">
      {/* Resumo do Status de Atribuição */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Leads Órfãos (Sem Campanha)</span>
            <span className={cn("flex size-8 items-center justify-center rounded-xl", leadsOrfaos.length > 0 ? "bg-amber-500/15 text-amber-600" : "bg-emerald-500/15 text-emerald-600")}>
              {leadsOrfaos.length > 0 ? <AlertCircle className="size-4.5" /> : <CheckCircle2 className="size-4.5" />}
            </span>
          </div>
          <p className={cn("mt-2 font-display text-3xl font-bold", leadsOrfaos.length > 0 ? "text-amber-600" : "text-emerald-600")}>
            {trafego.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {leadsOrfaos.length > 0 ? "Leads de tráfego pago sem identificador de anúncio" : "Todos os leads de tráfego estão 100% atribuídos"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Campanhas Disponíveis</span>
            <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Link2 className="size-4.5" />
            </span>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-foreground">
            {campanhas.length}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Prontas para vinculação e re-atribuição retroativa
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Integridade de Rastreio</span>
            <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
              <ShieldAlert className="size-4.5" />
            </span>
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-600">
            {leadsOrfaos.length === 0 ? "100%" : `${Math.max(0, 100 - leadsOrfaos.length * 2)}%`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Qualidade da captura de UTMs, FBC e parâmetros de anúncio
          </p>
        </div>
      </div>

      {sucessoMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{sucessoMsg}</span>
        </div>
      )}

      {erroMsg && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" /><span>{erroMsg}</span>
        </div>
      )}

      {/* Tabela de Leads Órfãos */}
      <Card className="rounded-2xl overflow-hidden border border-border shadow-sm">
        <CardHeader className="border-b border-border/50 bg-muted/15 px-5 py-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <AlertCircle className="size-5 text-amber-600" />
                  Leads de tráfego pago sem campanha
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {filtrados.length} de {trafego.length} lead(s) de tráfego pago. Vincule um a um ou em massa para normalizar CPL e ROAS.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                <Input placeholder="Buscar nome, telefone, ref ou UTM" value={filtros.busca} onChange={(e) => set({ busca: e.target.value })} className="h-8 pl-8 text-xs" />
              </div>
            </div>

            {/* Filtros */}
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="size-3.5 text-muted-foreground" aria-hidden />
              <Select value={filtros.corretorId} onChange={(e) => set({ corretorId: e.target.value })} className="h-8 w-auto text-xs" aria-label="Corretor">
                <option value="todos">Corretor: todos</option>
                {porCorretor.map((c) => <option key={c.id} value={c.id}>{c.nome} ({c.total})</option>)}
              </Select>
              <Select value={filtros.status} onChange={(e) => set({ status: e.target.value })} className="h-8 w-auto text-xs" aria-label="Status">
                <option value="todos">Status: todos</option>
                {statusPresentes.map((st) => <option key={st} value={st}>{(STATUS_LABEL as Record<string, string>)[st] ?? st}</option>)}
              </Select>
              <Select value={String(filtros.periodoDias)} onChange={(e) => set({ periodoDias: Number(e.target.value) })} className="h-8 w-auto text-xs" aria-label="Entrada no CRM">
                <option value="0">Entrada: qualquer data</option>
                <option value="7">Últimos 7 dias</option>
                <option value="30">Últimos 30 dias</option>
                <option value="90">Últimos 90 dias</option>
              </Select>
              <Select value={filtros.rastreio} onChange={(e) => set({ rastreio: e.target.value as FiltrosOrfaos["rastreio"] })} className="h-8 w-auto text-xs" aria-label="Rastreio">
                <option value="todos">Rastreio: todos</option>
                <option value="com_utm">Com UTM</option>
                <option value="com_ref">Com referência de imóvel</option>
                <option value="sem_rastreio">Sem nenhum rastreio</option>
              </Select>
              {ocultos > 0 && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" checked={filtros.incluirOutrasOrigens} onChange={(e) => set({ incluirOutrasOrigens: e.target.checked })} />
                  Mostrar também {ocultos} lead(s) de outras origens com rastreio
                </label>
              )}
              {JSON.stringify(filtros) !== JSON.stringify(FILTROS_PADRAO) && (
                <button type="button" onClick={() => set(FILTROS_PADRAO)} className="text-xs text-primary underline">Limpar filtros</button>
              )}
            </div>

            {/* Atalho por corretor */}
            {porCorretor.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Por corretor:</span>
                {porCorretor.map((c) => (
                  <button key={c.id} type="button" onClick={() => set({ corretorId: filtros.corretorId === c.id ? "todos" : c.id })} aria-pressed={filtros.corretorId === c.id}
                    className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", filtros.corretorId === c.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
                    {c.nome} <span className="opacity-70">{c.total}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Ações em massa */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
              <span className="text-xs font-medium">{marcadosVisiveis.length > 0 ? `${marcadosVisiveis.length} selecionado(s)` : "Vincular em massa"}</span>
              <select value={campanhaEmMassa} onChange={(e) => setCampanhaEmMassa(e.target.value)} aria-label="Campanha para vincular em massa"
                className="h-8 min-w-56 flex-1 rounded-lg border border-border bg-card px-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="">Escolha a campanha…</option>
                {campanhas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button type="button" onClick={vincularMarcados} disabled={!campanhaEmMassa || marcadosVisiveis.length === 0 || ocupado}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50">
                <Link2 className="size-3" />Vincular selecionados
              </button>
              <button type="button" onClick={vincularTodosFiltrados} disabled={!campanhaEmMassa || filtrados.length === 0 || ocupado}
                className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50">
                Vincular todos os filtrados ({filtrados.length})
              </button>
              {comSugestao.length > 0 && (
                <button type="button" onClick={aplicarSugestoes} disabled={ocupado}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50">
                  <Sparkles className="size-3" />Aplicar {comSugestao.length} sugestão(ões) automática(s)
                </button>
              )}
              {progresso && (
                <span role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
                  <RefreshCw className="size-3 animate-spin" />Vinculando {progresso.feitos} de {progresso.total}…
                </span>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/40 text-[11px] font-semibold text-muted-foreground border-b border-border">
                <tr>
                  <th className="w-10 py-3 pl-4 pr-1"><input type="checkbox" checked={todosMarcados} onChange={marcarTodos} aria-label="Selecionar todos os leads filtrados" /></th>
                  <th className="py-3 pr-3">Lead</th>
                  <th className="py-3 pr-3">Telefone</th>
                  <th className="py-3 pr-3">Entrada no CRM</th>
                  <th className="py-3 pr-3">Status Atual</th>
                  <th className="py-3 pr-3">Corretor</th>
                  <th className="py-3 pr-4 min-w-64">Atribuir a uma Campanha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filtrados.map((l) => {
                  const salvando = salvandoId === l.id
                  const cid = campanhaSelecionada[l.id] || ""

                  return (
                    <tr key={l.id} className={cn("hover:bg-muted/20 transition-colors", marcados.has(l.id) && "bg-primary/5")}>
                      <td className="w-10 py-3 pl-4 pr-1"><input type="checkbox" checked={marcados.has(l.id)} onChange={() => alternar(l.id)} aria-label={`Selecionar ${l.nome}`} /></td>
                      <td className="py-3 pr-3 font-semibold text-foreground">
                        {l.nome}
                        {l.imovelRef && <span className="block text-[10px] text-muted-foreground font-normal">Ref: {l.imovelRef}</span>}
                      </td>
                      <td className="py-3 pr-3 text-muted-foreground tabular-nums">{l.telefone || "—"}</td>
                      <td className="py-3 pr-3 text-muted-foreground">
                        {new Date(l.criadoEm).toLocaleDateString("pt-BR")}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant="slate" className="text-[10px] capitalize">
                          {l.status.replace("_", " ")}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 text-muted-foreground">
                        {l.corretorId ? userName(l.corretorId) : "Não atribuído"}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          {sugestoes.get(l.id) && !cid && (
                            <button type="button" title={sugestoes.get(l.id)!.motivo === "utm" ? "Sugerida pela UTM do lead" : "Sugerida pela referência do imóvel no nome da campanha"}
                              onClick={() => setCampanhaSelecionada({ ...campanhaSelecionada, [l.id]: sugestoes.get(l.id)!.campanhaId })}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-50 px-2 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100">
                              <Sparkles className="size-3" />Sugestão
                            </button>
                          )}
                          <select
                            className="h-8 flex-1 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            value={cid}
                            onChange={(e) =>
                              setCampanhaSelecionada({ ...campanhaSelecionada, [l.id]: e.target.value })
                            }
                          >
                            <option value="">Selecione a campanha...</option>
                            {campanhas.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleAtribuir(l.id)}
                            disabled={!cid || salvando}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                          >
                            {salvando ? <RefreshCw className="size-3 animate-spin" /> : <Link2 className="size-3" />}
                            Vincular
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {filtrados.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      {trafego.length === 0 && leadsOrfaos.length === 0
                        ? "Nenhum lead de tráfego pago pendente de campanha."
                        : "Nenhum lead encontrado com estes filtros."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
