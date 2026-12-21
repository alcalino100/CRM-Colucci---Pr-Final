"use client"

import { useCallback, useEffect, useState } from "react"
import { AlertTriangle, CheckCircle2, Loader2, Play } from "lucide-react"
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives"
import { ROTULO_SETOR, type Setor } from "@/lib/qualidade/setores"

type ResumoSetor = { setor: Setor; rotulo: string; avaliacoes: number; media: number | null; meta: number; reclamacoes: number; riscos: number; abaixoDaMeta: boolean }
type Alerta = { id: number; setor: Setor; tipo: string; severidade: "baixa" | "media" | "alta"; mensagem: string; criado_em: string }
type Recente = { id: number; setor: Setor; nota: number; sentimento: string; reclamacao: boolean; risco: boolean; resumo: string; problemas: string[]; origem: string; avaliado_em: string }
type Painel = { config: { ativo: boolean; metaNota: number; usarIa: boolean }; setores: ResumoSetor[]; alertas: Alerta[]; recentes: Recente[] }

const cor = (nota: number | null, meta: number) => (nota === null ? "text-muted-foreground" : nota >= meta ? "text-emerald-600" : nota >= meta - 15 ? "text-amber-600" : "text-red-600")
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

export function QualidadePainel() {
  const [d, setD] = useState<Painel | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/qualidade/indicadores", { cache: "no-store" })
      const j = await r.json()
      if (!j.ok) throw new Error(r.status === 401 ? "Sua sessão precisa ser renovada: saia do CRM e entre novamente." : j.error || "Falha ao carregar")
      setD(j as Painel)
      setErro(null)
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar")
    }
  }, [])
  useEffect(() => { carregar() }, [carregar])

  async function chamar(url: string, init: RequestInit, ok?: (j: any) => string) {
    setOcupado(true); setMsg(null)
    try {
      const r = await fetch(url, { ...init, headers: { "content-type": "application/json" } })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error || "Não foi possível concluir.")
      if (ok) setMsg(ok(j))
      await carregar()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível concluir.")
    } finally {
      setOcupado(false)
    }
  }

  if (erro) return <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{erro}</p>
  if (!d) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando…</p>

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="text-sm font-semibold">Análise automática {d.config.ativo ? "ligada" : "desligada"}</p>
            <p className="text-xs text-muted-foreground">Lê os atendimentos parados há mais de 2 horas e dá nota por setor. Meta geral: {d.config.metaNota}.</p>
          </div>
          <div className="flex gap-2">
            <button disabled={ocupado} onClick={() => chamar("/api/qualidade/indicadores", { method: "PUT", body: JSON.stringify({ ativo: !d.config.ativo }) })} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50">
              {d.config.ativo ? "Desligar" : "Ligar"}
            </button>
            <button disabled={ocupado || !d.config.ativo} onClick={() => chamar("/api/qualidade/avaliar", { method: "POST", body: "{}" }, (j) => `${j.avaliados} atendimento(s) avaliados, ${j.alertasNovos} alerta(s) novo(s).`)} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50">
              {ocupado ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Avaliar agora
            </button>
          </div>
          {msg && <p className="w-full text-xs text-muted-foreground">{msg}</p>}
        </CardContent>
      </Card>

      {d.alertas.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-4 text-amber-600" /> Alertas abertos</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {d.alertas.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm">{a.mensagem}</p>
                  <p className="text-xs text-muted-foreground">{quando(a.criado_em)} · gravidade {a.severidade}</p>
                </div>
                <button disabled={ocupado} onClick={() => chamar("/api/qualidade/alertas", { method: "POST", body: JSON.stringify({ id: a.id }) })} className="flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"><CheckCircle2 className="size-3.5" /> Resolver</button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {d.setores.map((s) => (
          <Card key={s.setor}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{s.rotulo}</p>
              <p className={`font-display text-3xl font-bold tabular-nums ${cor(s.media, s.meta)}`}>{s.media ?? "—"}</p>
              <p className="text-xs text-muted-foreground">meta {s.meta} · {s.avaliacoes} avaliações (7 dias)</p>
              <p className="text-xs text-muted-foreground">{s.reclamacoes} reclamações · {s.riscos} em risco</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Últimas avaliações</CardTitle></CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {d.recentes.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nenhuma avaliação ainda. Ligue a análise e clique em “Avaliar agora”.</p>}
          {d.recentes.map((r) => (
            <div key={r.id} className="flex items-start gap-3 py-2.5">
              <span className={`w-10 shrink-0 text-center font-display text-xl font-bold tabular-nums ${cor(r.nota, 80)}`}>{r.nota}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm"><span className="font-medium">{ROTULO_SETOR[r.setor] ?? r.setor}</span> {r.reclamacao && <Badge variant="destructive">reclamação</Badge>} {r.risco && <Badge variant="destructive">risco</Badge>}</p>
                {r.resumo && <p className="text-sm text-muted-foreground">{r.resumo}</p>}
                {r.problemas.length > 0 && <p className="text-xs text-muted-foreground">{r.problemas.join(" · ")}</p>}
                <p className="text-xs text-muted-foreground">{quando(r.avaliado_em)} · {r.origem === "ia" ? "análise por IA" : "só regras"}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
